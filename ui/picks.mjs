import {exampleFees,scanProfile,scanContext} from './value.mjs';
const pct=n=>n.toFixed(2)+'%';
const order=(a,b)=>Number(a.level==='中等')-Number(b.level==='中等')||
 b.signal.draw-a.signal.draw||a.signal.vol-b.signal.vol||a.f.code.localeCompare(b.f.code);

export function makePicks({$,post,html,colored,nameCell,saved,filtered,market,fund,follow}){
 let mode,expanded,job,debounce;
 const scope=$('pickScope'),h=$('pickH'),buy=$('pickBuy'),sell=$('pickSell');
 const list=$('pickList'),status=$('pickStatus'),stats=$('pickStats');
 const buttons=['pickPause','pickNext','pickAll','pickExpand'];
 function clear(message){
  clearTimeout(debounce);job=null;
  for(const key of buttons)$(key).hidden=true;
  $('pickNumber').textContent='—';
  list.replaceChildren();status.textContent=message;stats.textContent='';
  $('pickIssues').textContent='';$('pickNote').textContent='';
 }
 function navigate(view){
  const active=['home','saved','buy'].includes(view);
  $('picks').hidden=!active;
  if(!active||mode==='saved'||view==='saved')clear('');
  if(view==='saved')scope.value='saved';
  else if(mode==='saved'||!mode)scope.value='all';
  mode=view;expanded=view==='buy';
  scope.disabled=view==='saved';
 }
 function paint(j,force=false){
  if(j!==job)return;
  const n=j.hits.length,done=j.index,total=j.codes.length,left=total-done;
  const size=expanded?n:Math.min(3,n);
  $('pickNumber').textContent=n+' 只';
  status.textContent=j.message||(j.busy?'正在跨页核对…':left?'本批完成，尚有 '+left+' 只待核对':'已完成本次范围核对');
  stats.textContent='已核对 '+done+' / '+total+' · 买入 '+n+' · 未通过 '+(done-n-j.missing-j.errors)+
   ' · 资料不足 '+j.missing+' · 异常 '+j.errors;
  $('pickIssues').textContent=j.issues.join('　');
  $('pickPause').hidden=!j.busy;
  $('pickNext').hidden=$('pickAll').hidden=j.busy||!left;
  $('pickExpand').hidden=n<=3;
  $('pickExpand').textContent=expanded?'收起名单':'查看全部 '+n+' 只';
  if(!force&&j.painted===size&&size>0)return;
  j.painted=size;
  if(!n){
   list.innerHTML='<div class="empty">'+(j.busy?'正在用公开净值核对买入条件…':left?'已查部分还没有通过的基金，可继续筛选。':
     !total?html(j.message):j.errors||j.missing?'已核实的基金中没有买入信号，部分数据无法判断。':'没有基金通过本次买入条件。')+'</div>';
   return;
  }
  const scroll=list.firstChild?.scrollTop||0,leftPos=list.firstChild?.scrollLeft||0;
  const lines=j.hits.slice(0,size).map(({f,signal:s,check:c,level})=>
    '<tr><td class="left">'+nameCell(f)+'</td><td>'+colored(s.r20)+'</td><td>'+colored(s.r60)+'</td>'+
    '<td>'+pct(s.draw)+'</td><td><span class="label '+(level==='中等'?'aged':'')+'">'+html(level)+'</span></td>'+
    '<td>'+pct(c.positive)+'</td><td>'+colored(c.ev)+'</td>'+
    '<td><a href="https://fundf10.eastmoney.com/jjfl_'+f.code+'.html" target="_blank" rel="noopener">费率 ↗</a>'+
    '<button data-follow-pick="'+f.code+'">跟踪与策略</button></td></tr>').join('');
  list.innerHTML='<div class="scroll"><table><thead><tr><th class="left">基金名称 / 代码</th><th>近 20 期</th><th>近 60 期</th>'+
   '<th>当前回撤</th><th>10 期回撤风险</th><th>同档盈利频率</th><th>同档费后均值</th><th>操作</th></tr></thead><tbody>'+lines+'</tbody></table></div>';
  list.firstChild.scrollTop=scroll;list.firstChild.scrollLeft=leftPos;
 }
 async function run(j,all=false){
  if(j!==job||j.busy)return;
  j.busy=true;j.stop=false;j.message='';
  const target=j.hits.length+10,end=all?j.codes.length:Math.min(j.codes.length,j.index+60);
  let failures=0;
  paint(j);
  while(j===job&&!j.stop&&j.index<end&&(all||j.hits.length<target||j.index<j.cached)){
   const code=j.codes[j.index],f=fund(code);
   try{
    const profile=scanProfile(f,j.options);
    const r=await post('entry',{code,profile,fetched:j.fetched});
    if(j!==job)return;
    failures=0;
    if(r.unavailable)j.missing++;
    else if(r.decision.action==='买入'){
     j.hits.push({...r,f,scan:scanContext(profile,r)});j.hits.sort(order);j.painted=-1;
    }
   }catch(e){
    if(j!==job)return;
    if(/快照|记录已变化|日期过旧|请刷新页面/.test(e.message)){
     clear(e.message);return;
    }
    if(j.issues.length<5)j.issues.push(code+' '+e.message);
    failures++;j.errors++;
   }
   j.index++;
   if(failures>=4){j.message='连续 4 次获取失败，已暂停。请检查网络或更新净值。';break;}
   if(j.index%5===0||j.painted===-1)paint(j);
  }
  if(j.stop&&j.index<j.codes.length)j.message='已暂停，保留本次结果';
  j.busy=false;paint(j,true);
 }
 async function start(j){
  const {options,fetched,allowed}=j;
  try{
   const p=await post('pool',{...options,fetched});
   if(j!==job)return;
   const include=code=>!allowed||allowed.has(code);
   j.codes=p.codes.filter(include);
   j.cached=p.codes.slice(0,p.cached).filter(include).length;
   if(!j.codes.length){
    j.message=!p.codes.length&&p.covered?'当前模拟费用下，没有类别能通过历史收益门槛。':
     '这个范围内没有同日且符合模型和费用条件的基金。';
    paint(j);return;
   }
   await run(j);
  }catch(e){if(j===job)clear(e.message);}
 }
 function update(){
  if($('picks').hidden||!market())return;
  if(![buy,sell].every(el=>el.checkValidity()))return clear('请核对费率并重算。');
  const options={horizon:Number(h.value),buy:buy.valueAsNumber,sell:sell.valueAsNumber};
  const allowed=scope.value==='filter'?new Set(filtered().map(f=>f.code)):scope.value==='saved'?new Set(saved):null;
  const fetched=market().fetched;
  const key=JSON.stringify([options,scope.value,fetched,allowed?[...allowed].sort():null]);
  if(job?.key===key){if(job.codes)paint(job,true);return;}
  clear('正在筛选…');
  $('pickNote').textContent='模拟未持有、资金闲置 · 申购 '+options.buy+'% / 赎回 '+options.sell+'% · 同档历史统计不代表未来收益，购买前请核对费率和申购状态。';
  const j=job={key,allowed,fetched,options,index:0,hits:[],errors:0,missing:0,issues:[]};
  debounce=setTimeout(()=>start(j),scope.value==='filter'?250:0);
 }
 $('pickFees').onclick=()=>{
  const panel=$('feeSettings');panel.hidden=!panel.hidden;
  $('pickFees').setAttribute('aria-expanded',String(!panel.hidden));
 };
 for(const el of [buy,sell])el.oninput=()=>clear('费率已修改，请点击「按填写费率重算」。');
 $('pickApply').onclick=()=>{if(buy.reportValidity()&&sell.reportValidity())update();};
 h.onchange=()=>{sell.value=exampleFees(Number(h.value)).sell;update();};
 scope.onchange=update;
 $('pickExpand').onclick=()=>{expanded=!expanded;paint(job,true);};
 $('pickNext').onclick=()=>{expanded=true;run(job);};
 $('pickAll').onclick=()=>{expanded=true;run(job,true);};
 $('pickPause').onclick=()=>{job.stop=true;job.message='正在暂停…';paint(job);};
 list.onclick=e=>{
  const code=e.target.closest('[data-follow-pick]')?.dataset.followPick;
  if(code)follow(code,context(code));
 };
 function context(code){return job?.hits.find(hit=>hit.f.code===code)?.scan;}
 return {navigate,update,context};
}
