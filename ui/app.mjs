import {groups,periods,presets,defaultRule,prepare,applyWeights,curve,validate} from './core.mjs';
import {makeTracker,riskPanel} from './watch.mjs';
import {makePicks} from './picks.mjs';
import {scanProfile,scanContext,exampleFees} from './value.mjs';
const $=id=>document.getElementById(id);
const html=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
  search:'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  sync:'M21 11a9 9 0 0 0-16-5L3 9m0-6v6h6 M3 13a9 9 0 0 0 16 5l2-3m0 6v-6h-6',
  spark:'M10 3Q10 12 2 13Q10 14 10 22Q11 14 19 13Q11 12 10 3Z M19 2v6m-3-3h6',
  down:'M12 2v13m-5-5 5 5 5-5M4 15v5h16v-5',
  info:'M12 11v5m0-9v.2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  reset:'M3 4v6h6 M3 10a9 9 0 1 1 1 7',
  star:'M12 2l3.1 6.5 7 1-5.1 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5.1-5 7-1Z'
};
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
const fmt=n=>n.toLocaleString('zh-CN');
const percent=v=>v==null?'—':(v>0?'+':'')+v.toFixed(2)+'%';
const colored=v=>'<span class="'+(v>0?'pos':v<0?'neg':'')+'">'+percent(v)+'</span>';
const match=(f,q)=>[f.name,f.code,f.abbr].some(field=>field.toUpperCase().includes(q));
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
function store(key,value){
  try{ localStorage.setItem(key,JSON.stringify(value)); }catch{toast('浏览器无法保存偏好');}
}
function readRule(){
  try{return validate(read('rule',defaultRule));}catch{return defaultRule;}
}
let market,lookup,rows=[],page=1,sort='score',direction=-1,view='home',rule=readRule();
let saved=new Set(read('saved',[])), compare=new Set(read('compare',[]));
let timer,chartId=0,chartResize,span=12;
const size=20;
function toast(text){
  $('toast').textContent=text;
  $('toast').hidden=false;
  clearTimeout(timer);
  timer=setTimeout(()=>$('toast').hidden=true,3200);
}
async function post(path,body={}){
  const res=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const value=await res.json();
  if (!res.ok) throw Error(value.error||'请求失败');
  return value;
}
function notice(text){
  $('notice').textContent=text;
  $('notice').hidden=!text;
}
async function init(refresh=false){
  $('refresh').disabled=true;
  $('refresh').innerHTML=icon('sync')+'载入中…';
  try{
    market=prepare(await post(refresh?'refresh':'market'));
    lookup=new Map(market.funds.map(f=>[f.code,f]));
    applyWeights(market.funds,rule.weights);
    const count=market.funds.filter(f=>f.date===market.date).length;
    $('meta').textContent='净值日 '+market.date+'　·　同日 '+fmt(count)+' / 入库 '+fmt(market.funds.length)+' 只份额';
    $('meta').title='本地快照更新时间 '+new Date(market.fetched).toLocaleString('zh-CN');
    notice(Date.now()-Date.parse(market.date)>4*86400000?'当前为历史快照，请更新净值后再筛选。':'');
    await tracker.load();
    navigate();
    if(refresh)toast('已更新快照，净值主日期 '+market.date);
  }catch(e){
    notice((market?'更新失败，继续显示原快照。':'载入失败，请点击更新净值。')+e.message);
  }finally{
    $('refresh').disabled=false;
    $('refresh').innerHTML=icon('sync')+'更新净值';
  }
}
$('refresh').onclick=()=>init(true);
function badges(){
  $('savedCount').textContent=saved.size||'';
  $('compareCount').textContent=compare.size||'';
  $('tray').hidden=['watch','compare'].includes(view)||!compare.size;
  $('tray').innerHTML='已选 '+compare.size+' / 4 只 <button class="plain" id="clear">清空</button><button class="primary" data-page="compare">查看对比 →</button>';
  $('clear').onclick=()=>{compare.clear();store('compare',[]);render();};
}
function navigate(){
  if (!market) return;
  view=['saved','compare','watch','buy'].includes(location.hash.slice(1))?location.hash.slice(1):'home';
  $('title').textContent={home:'基金筛选',saved:'我的自选',compare:'基金对比',watch:'跟踪策略',buy:'买入信号'}[view];
  document.querySelectorAll('nav button').forEach(el=>el.classList.toggle('on',el.dataset.page===(view==='buy'?'home':view)));
  $('openPicks').hidden=view!=='home';
  $('returnHome').hidden=view!=='buy';
  $('filters').hidden=view!=='home';
  $('agent').hidden=view!=='home';
  $('batch').hidden=!['home','saved'].includes(view);
  $('screen').hidden=['compare','watch','buy'].includes(view);
  $('watch').hidden=view!=='watch';
  $('comparison').hidden=view!=='compare';
  if(view!=='compare') $('comparison').innerHTML='';
  if(view!=='buy')$('keyword').value='';
  $('listTitle').textContent=view==='home'?'筛选结果':'已收藏';
  page=1;
  if(view!=='buy'||!$('subtype').options.length)syncControls();
  picks.navigate(view);
  render();
  window.scrollTo(0,0);
}
window.onhashchange=navigate;
function syncControls(){
  $('groups').innerHTML=groups.map(g=>'<button data-group="'+g+'" class="'+(g===rule.group?'on':'')+'">'+g+'</button>').join('');
  const types=new Set(market.funds.filter(f=>rule.group==='全部'||rule.group===f.group).map(f=>f.type));
  $('subtype').innerHTML='<option value="">全部细分类别</option>'+[...types].sort().map(t=>'<option>'+html(t)+'</option>').join('');
  $('age').value=rule.age;
  $('minimum').value=rule.minimum??'';
  $('share').value=rule.share;
  const which=presets.findIndex(p=>String(p.weights)===String(rule.weights));
  $('strategies').innerHTML=presets.map((p,i)=>'<button data-preset="'+i+'" class="'+(i===which?'on':'')+'">'+p.name+'</button>').join('')+
    '<button id="custom" class="'+(which===-1?'on':'')+'">自定义权重</button>';
  $('custom').onclick=()=>edit(false);
}
function change(next,resetType=false){
  const subtype=$('subtype').value;
  rule=validate(next);
  store('rule',rule);
  applyWeights(market.funds,rule.weights);
  syncControls();
  if (!resetType) $('subtype').value=subtype;
  page=1;
  render();
}
for(const id of ['age','share','minimum']) $(id).onchange=()=>{
  if (!$(id).checkValidity()) {$(id).reportValidity();return;}
  const v=$(id).value;
  change({...rule,[id]:id==='share'?v:v===''?null:Number(v)});
};
$('keyword').oninput=$('subtype').onchange=()=>{page=1;render();};
$('reset').onclick=()=>{
  $('keyword').value='';
  sort='score';direction=-1;
  change({...defaultRule},true);
};
function filtered(){
  const q=$('keyword').value.trim().toUpperCase();
  const subtype=$('subtype').value;
  const result=market.funds.filter(f=>{
    if(q&&!match(f,q))return false;
    if(view==='saved')return saved.has(f.code);
    return f.date===market.date && (rule.group==='全部'||f.group===rule.group) &&
      (!subtype||f.type===subtype) && (rule.age===0||f.age>=rule.age) &&
      (rule.share==='全部'||f.share===rule.share) &&
      (rule.minimum===null || (f.returns[4]!=null && f.returns[4]>=rule.minimum));
  });
  const field=f=>sort==='score'?f.score:sort==='nav'?f.nav:f.returns[sort];
  return result.sort((a,b)=>{
    const x=field(a),y=field(b);
    if ((x==null)!==(y==null))return x==null?1:-1;
    return direction*(x-y)||a.code.localeCompare(b.code);
  });
}
function nameCell(f){
  return '<div class="fund"><button class="star '+(saved.has(f.code)?'on':'')+'" data-star="'+f.code+'" aria-label="收藏 '+html(f.name)+'">'+icon('star')+'</button>'+
    '<button class="name" data-fund="'+f.code+'" title="'+html(f.name)+'">'+html(f.name)+'<small>'+f.code+'　'+html(f.type)+(f.date===market.date?'':' · '+f.date)+'</small></button></div>';
}
function render(){
  badges();
  if(view==='buy')return picks.update();
  if(view==='watch')return tracker.render();
  if(view==='compare')return comparePage();
  rows=filtered();
  picks.update();
  const absent=view==='saved'?saved.size-[...saved].filter(c=>lookup.has(c)).length:0;
  $('count').textContent=fmt(rows.length)+' 只'+(absent?' · '+absent+' 只暂缺数据':'');
  $('export').disabled=!rows.length;
  const head=(s,label)=>'<th><button data-sort="'+s+'" class="'+(s===sort?'selected':'')+'">'+label+
    '<span class="arrow">'+(s===sort?(direction<0?'↓':'↑'):'↕')+'</span></button></th>';
  $('thead').innerHTML='<tr><th class="left">基金名称 / 代码</th>'+head('nav','单位净值')+
    periods.map((p,i)=>head(String(i),p)).join('')+head('score','同类分')+'<th>对比</th></tr>';
  const last=Math.max(1,Math.ceil(rows.length/size));
  page=Math.min(page,last);
  const start=(page-1)*size;
  $('tbody').innerHTML=rows.slice(start,start+size).map(f=>'<tr><td class="left">'+nameCell(f)+'</td><td>'+f.nav.toFixed(4)+'</td>'+
    f.returns.map(v=>'<td>'+colored(v)+'</td>').join('')+'<td class="score">'+(f.score==null?'—':f.score.toFixed(1)+'<span class="meter"><i style="width:'+f.score+'%"></i></span>')+
    '</td><td><input type="checkbox" class="check" aria-label="对比 '+html(f.name)+'" data-compare="'+f.code+'" '+(compare.has(f.code)?'checked':'')+'></td></tr>').join('')||
    '<tr><td colspan="10" class="empty">'+(view==='saved'&&!saved.size?'点击基金名称旁的星标，收藏到这里。':'没有匹配的基金，请放宽筛选条件。')+'</td></tr>';
  const buttons=[[1,'首页'],[page-1,'上一页'],[page+1,'下一页'],[last,'末页']];
  $('pages').innerHTML='<span>'+page+' / '+last+' 页</span>'+buttons.map(([n,label])=>'<button data-go="'+n+'" '+(n===page||n<1||n>last?'disabled':'')+'>'+label+'</button>').join('');
}
function toggle(set,code,key){
  if(set.has(code))set.delete(code);
  else if(key==='compare'&&set.size>=4){toast('最多可同时对比 4 只基金');return;}
  else set.add(code);
  store(key,[...set]);
}
document.addEventListener('click',e=>{
  if(!e.target.closest('.search'))$('matches').hidden=true;
  const item=e.target.closest('button,[data-compare]');
  if(!item||!market)return;
  const d=item.dataset;
  if(d.page)location.hash=d.page;
  if(d.group)change({...rule,group:d.group},true);
  if(d.preset){sort='score';direction=-1;change({...rule,weights:presets[d.preset].weights});}
  if(d.sort){direction=sort===d.sort?-direction:-1;sort=d.sort;page=1;render();}
  if(d.go){page=Number(d.go);render();$('listTitle').scrollIntoView({block:'start'});}
  if(d.star){toggle(saved,d.star,'saved');render();}
  if(d.compare){toggle(compare,d.compare,'compare');render();}
  if(d.fund){
    $('matches').hidden=true;
    $('search').value='';
    detail(lookup.get(d.fund),picks.context(d.fund));
  }
});
$('search').oninput=$('search').onfocus=()=>{
  const q=$('search').value.trim().toUpperCase();
  $('matches').hidden=!q||!market;
  if(!q||!market)return;
  const results=market.funds.filter(f=>match(f,q)).sort((a,b)=>Number(b.code===q)-Number(a.code===q)||a.name.length-b.name.length).slice(0,8);
  $('matches').innerHTML=results.map(f=>'<button data-fund="'+f.code+'"><span>'+f.code+'</span>'+html(f.name)+'</button>').join('')||'基金库中未找到';
};
$('search').onkeydown=e=>{
  if(e.key==='Enter')$('matches').querySelector('button')?.click();
  if(e.key==='Escape')$('matches').hidden=true;
};
$('export').onclick=()=>{
  const escape=value=>'"'+String(value??'').replaceAll('"','""')+'"';
  const table=[['代码','名称','类别','净值日','单位净值',...periods,'同类分','权重(3月/6月/1年/3年)'],
    ...rows.map(f=>[f.code+'\t',f.name.replace(/^[=+\-@]/,"'$&"),f.type,f.date,f.nav,...f.returns.map(percent),f.score?.toFixed(2),rule.weights.join('/')])];
  const url=URL.createObjectURL(new Blob(['\uFEFF'+table.map(r=>r.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download='见微_'+$('title').textContent+'_'+market.date+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};

function show(content){
  $('body').innerHTML=content;
  $('dialog').showModal();
  $('dialog').scrollTop=0;
}
$('batch').onclick=()=>{
 const list=rows.slice((page-1)*size,page*size);
 if(!list.length)return toast('当前页没有基金');
 show('<h2>本页买入判断 · '+list.length+' 只</h2><p>按当前页逐只核对净值，买入信号排在前面。仅模拟未持有、可闲置到期的资金。已跟踪的基金使用个人提醒线，其余用 10%。</p>'+
  '<div class="vForm"><label>持有期<select id="scanH"><option value="10">短期 · 10 期</option><option value="60" selected>中期 · 60 期</option></select></label>'+
  '<label>模拟申购费率（%）<input type="number" step="any" min="0" max="99" id="scanBuy" required value="0.15"></label>'+
  '<label>模拟赎回费率（%）<input type="number" step="any" min="0" max="99" id="scanSell" required value="0.5"></label></div>'+
  '<small>统一费率仅用于比较，默认值为示例，实际费率需按产品和期限核对。实验规则不保证盈利。仅请求公开净值，不调用 Agent，不改动持仓。</small>'+
  '<div class="dialogline"><button id="scanRun" class="primary">按未持有且资金闲置模拟</button><b id="scanCount" role="status"></b></div><div id="scanList"></div>');
 const panel=$('scanList'),count=$('scanCount'),run=$('scanRun');
 const inputs=['scanH','scanBuy','scanSell'].map($);
 for(const i of inputs)i.oninput=()=>{panel.replaceChildren();count.textContent='';};
 inputs[0].onchange=()=>{inputs[2].value=exampleFees(Number(inputs[0].value)).sell;};
 run.onclick=async()=>{
  if(!inputs.every(i=>i.reportValidity()))return;
  const [horizon,buy,sell]=inputs.map(i=>Number(i.value));
  for(const el of [...inputs,run])el.disabled=true;
  panel.replaceChildren();
  let done=0,yes=0,errors=0;
  for(const f of list){
   if(!panel.isConnected)return;
   count.textContent='核对 '+(done+1)+' / '+list.length+'　买入 '+yes;
   let label,why,scan;
   try{
    const profile=scanProfile(f,{horizon,buy,sell});
    const r=await post('entry',{code:f.code,profile});
    scan=scanContext(profile,r);
    label=r.decision.action;why=r.decision.why+' 回撤提醒线 '+r.limit+'%。';
   }catch(e){label='数据不可用';why=e.message;errors++;}
   if(!panel.isConnected)return;
   const row=document.createElement('details');
   row.className='scanResult'+(label==='买入'?' pass':'');
   row.innerHTML='<summary><b>'+html(label)+'</b>　'+html(f.name)+' · '+f.code+'</summary><p>'+html(why)+'</p><button>查看基金</button>';
   row.querySelector('button').onclick=()=>detail(f,scan);
   if(label==='买入'){yes++;panel.prepend(row);}else panel.append(row);
   done++;
   await new Promise(resolve=>setTimeout(resolve,420));
  }
  count.textContent='买入 '+yes+'　不买入 '+(done-yes-errors)+'　异常 '+errors;
  for(const el of [...inputs,run])el.disabled=false;
 };
};
$('close').onclick=()=>$('dialog').close();
$('dialog').onclose=()=>{
  $('body').innerHTML='';
  if(view==='compare')comparePage();
};
function describe(r){
  return r.group+' · '+(r.age?'成立满 '+r.age+' 年':'成立不限')+' · '+(r.share==='全部'?'全部份额':r.share+' 类')+
    ' · '+(r.minimum===null?'近一年收益不限':'近一年 ≥ '+r.minimum+'%')+'<br>近 3 月、6 月、1 年、3 年权重依次为 '+r.weights.join('% / ')+'%';
}
$('method').onclick=()=>{
  show('<h2>同类分如何计算</h2><div class="panel">'+describe(rule)+'</div>'+
    '<h3>先分组，再比较</h3><p>取收录份额最多的净值日。按天天基金细分类别，分别计算近 3 个月、6 个月、1 年、3 年的累计收益百分位。每项最低 0 分、最高 100 分，并列取平均名次。按权重加总，表中显示一位小数。</p>'+
    '<p>百分位以同日同类的全部在库份额为参照，包含同一基金的不同份额。筛选不改变参照组。正权重区间缺数据、可比样本少于 10 只或净值日不同的份额显示“—”。</p>'+
    '<h3>使用范围</h3><p>覆盖公开排行中筛选出的场外股票指数、股票、混合、债券类份额。按分类、名称与代码排除常见场内产品及 QDII，保留 ETF 联接。A/C 按名称后缀识别。股票类可能含港股等资产，名单也可能含限购、暂停申购或机构专属份额。</p>'+
    '<p>分数衡量历史相对收益，不含风险、费用、规模、持仓或可购性。高分可能来自短期异常涨幅。点基金名称可查看走势与最大回撤。</p>');
};
$('agent').onclick=()=>market&&edit(true);
function edit(agent){
  if(!agent){
    show('<h2>自定义评分权重</h2><p>输入 0 至 100 的整数，四项合计 100。其余筛选条件保持当前设置。</p><div class="weights">'+
      rule.weights.map((w,i)=>'<label>'+periods[i+2]+' (%)<input type="number" min="0" max="100" value="'+w+'"></label>').join('')+
      '</div><div id="sum"></div><div class="dialogline"><button class="primary" id="apply">应用权重</button></div>');
    const weights=()=>[...document.querySelectorAll('.weights input')].map(el=>el.valueAsNumber);
    const update=()=>{
      const total=weights().reduce((a,b)=>a+b,0);
      $('sum').textContent='合计 '+(Number.isFinite(total)?total+'%':'未填完整');
      $('apply').disabled=total!==100||weights().some(n=>!Number.isInteger(n)||n<0||n>100);
    };
    document.querySelector('.weights').oninput=update;
    update();
    $('apply').onclick=()=>{sort='score';direction=-1;change({...rule,weights:weights()});$('dialog').close();};
    return;
  }
  show('<h2>Agent 策略研究</h2><p>描述偏好，让云端模型设计基金类别、成立年限、份额、近一年收益门槛与四项收益权重。计算和排名在本机完成。</p>'+
    '<textarea id="goal" maxlength="500" aria-label="筛选偏好">筛选成立满三年的股票指数基金 A 类，偏重长期表现，同时兼顾最近半年。</textarea>'+
    '<p>GPT-6.3 Astra · 使用本机已登录的 Codex 额度。仅发送这段偏好和规则说明。生成结果由你确认后应用。</p>'+
    '<button class="primary" id="generate">生成策略</button><div id="proposal" hidden></div>');
  $('generate').onclick=async()=>{
    const box=$('proposal'),btn=$('generate');
    box.hidden=false;box.textContent='Codex 正在生成并校验规则，网络重试时可能需几分钟…';btn.disabled=true;
    const input={goal:$('goal').value};
    try{
      const {rule:proposal,model}=await post('agent',input);
      validate(proposal);
      if(!box.isConnected)return;
      box.innerHTML=describe(proposal)+'<p>'+html(model)+'</p><button class="primary" id="use">按此规则筛选</button>';
      $('use').onclick=()=>{
        $('keyword').value='';sort='score';direction=-1;change(proposal,true);$('dialog').close();
      };
    }catch(e){box.textContent=e.message;}
    finally{btn.disabled=false;}
  };
}

const palette=['#008671','#456bd2','#dc863b','#9a52ba'];
function rangeArea(){
  return '<div class="range">'+[3,6,12,36].map(n=>'<button data-months="'+n+'" class="'+(span===n?'on':'')+'">近'+(n<12?n+'月':n/12+'年')+'</button>').join('')+
    '</div><div class="plot muted">正在核对历史净值…</div>';
}
function detail(f,scan){
  show('<h2>'+html(f.name)+'</h2><p>'+f.code+'　'+html(f.type)+'　成立于 '+(f.since||'未知')+'</p>'+
    '<div class="panel">单位净值 <strong>'+f.nav.toFixed(4)+'</strong>　'+colored(f.returns[0])+'　'+f.date+'　·　同类分 <strong>'+(f.score?.toFixed(1)??'—')+'</strong>'+
    '<p>近 3 月 / 6 月 / 1 年 / 3 年同类百分位　'+f.ranks.map(v=>v==null?'—':v.toFixed(1)).join(' / ')+'</p></div>'+
    rangeArea()+'<div class="dialogline"><button id="followOne" class="primary">跟踪与策略</button><button id="saveOne"></button><button id="addOne"></button>'+
    '<a target="_blank" rel="noopener" href="https://fund.eastmoney.com/'+f.code+'.html">查看天天基金详情 ↗</a></div><div id="detailRisk" class="muted">正在核对短期风险…</div>');
  const risk=$('detailRisk');
  post('risk',{code:f.code,date:f.date}).then(result=>{
    if(risk.isConnected)risk.innerHTML=riskPanel(result,html);
  }).catch(e=>risk.textContent='短期风险 · '+e.message);
  const update=()=>{
    $('saveOne').textContent=saved.has(f.code)?'移出自选':'加入自选';
    $('addOne').textContent=compare.has(f.code)?'移出对比':'加入对比';
    $('addOne').disabled=!compare.has(f.code)&&compare.size>=4;
  };
  update();
  $('saveOne').onclick=()=>{toggle(saved,f.code,'saved');update();if(view!=='compare')render();else badges();};
  $('addOne').onclick=()=>{toggle(compare,f.code,'compare');update();if(view!=='compare')render();else badges();};
  $('followOne').onclick=()=>tracker.follow(f.code,scan);
  loadChart([f]);
}
function comparePage(){
  const list=[...compare].map(c=>lookup.get(c)).filter(Boolean);
  $('comparison').innerHTML='<section class="card comparecard"><h2>收益走势与最大回撤</h2>'+
    (list.length?rangeArea():'<div class="empty">在筛选结果中勾选 1 至 4 只基金，比较相同区间的表现。<br><button data-page="home">去选基金</button></div>')+
    '<div class="scroll"><table><tbody>'+[...compare].map(code=>{
      const f=lookup.get(code);
      return '<tr><td class="left">'+(f?nameCell(f):code+' · 暂缺数据')+'</td><td>'+(f?f.date:'')+'</td><td><button data-compare="'+code+'">移除</button></td></tr>';
    }).join('')+'</tbody></table></div></section>';
  if(list.length)loadChart(list);
}
function startDate(date,months){
  const d=new Date(date);
  const start=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()-months+1,0));
  start.setUTCDate(Math.min(start.getUTCDate(),d.getUTCDate()));
  return start.toISOString().slice(0,10);
}
async function loadChart(list){
  const id=++chartId;
  chartResize?.disconnect();
  const plot=($('dialog').open?$('body'):$('comparison')).querySelector('.plot');
  const buttons=plot.previousElementSibling;
  const end=list.map(f=>f.date).sort()[0];
  const pending=Promise.allSettled(list.map(f=>post('history',{code:f.code,date:f.date})));
  async function draw(){
    const all=await pending;
    if(id!==chartId||!plot.isConnected)return;
    const from=startDate(end,span);
    const available=all.map((item,i)=>{
      if(item.status==='rejected')return {error:item.reason.message};
      const points=item.value.filter(p=>p[0]<=end);
      if(points.at(-1)?.[0]!==end)return {error:'缺少同日净值'};
      return curve(points,from)||{error:'本区间历史不足'};
    });
    const colors=available.map((_,i)=>palette[i]);
    const good=available.map((c,i)=>({...c,f:list[i],color:colors[i]})).filter(c=>c.series);
    const starts=new Set(good.map(c=>c.series[0].date));
    if(starts.size>1){plot.textContent='各基金起始净值日不同，无法在同一基准上对比。请切换区间。';return;}
    plot.innerHTML=(good.length?'<div class="legend">'+good.map(c=>'<span><i style="background:'+c.color+'"></i>'+html(c.f.name)+'</span>').join('')+
      '</div><div class="chart"><canvas aria-label="累计收益率曲线"></canvas><div hidden class="tip"></div></div>':'')+
      '<div class="scroll"><table><thead><tr><th class="left">基金代码</th><th>区间收益</th><th>最大回撤</th></tr></thead><tbody>'+
      available.map((c,i)=>'<tr><td class="left">'+list[i].code+'</td>'+(c.error?'<td colspan="2">'+html(c.error)+'</td>':'<td>'+colored(c.total)+'</td><td>'+percent(c.drawdown)+'</td>')+'</tr>').join('')+
      '</tbody></table></div><p class="muted">'+(good.length?good[0].series[0].date+' 至 '+end+' · 按净值变化复利估算，超出舍入差异时采用披露日增长率，未扣个人申赎费用。':'当前区间暂无可比曲线。')+'</p>';
    if(good.length)plotChart(good,plot.querySelector('canvas'));
  }
  buttons.onclick=e=>{
    if(!e.target.dataset.months)return;
    span=Number(e.target.dataset.months);
    buttons.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===e.target));
    draw();
  };
  await draw();
}
function plotChart(lines,canvas){
  const ctx=canvas.getContext('2d'),tooltip=canvas.nextElementSibling;
  const first=lines[0].series;
  const start=Date.parse(first[0].date),end=Date.parse(first.at(-1).date);
  const all=lines.flatMap(c=>c.series.map(p=>p.value));
  const min=Math.floor(Math.min(...all)),max=Math.max(min+1,Math.ceil(Math.max(...all)));
  function paint(cursor){
    const width=canvas.clientWidth,height=canvas.clientHeight,pixel=window.devicePixelRatio||1;
    canvas.width=width*pixel;canvas.height=height*pixel;ctx.scale(pixel,pixel);
    const x=t=>53+(t-start)/(end-start)*(width-66);
    const y=v=>14+(max-v)/(max-min)*(height-43);
    ctx.font='12px Segoe UI';ctx.fillStyle='#708189';ctx.textAlign='right';
    for(let i=0;i<5;i++){
      const v=min+(max-min)*i/4;
      ctx.fillText(v.toFixed(1)+'%',47,y(v)+4);ctx.strokeStyle='#e2eaeb';
      ctx.beginPath();ctx.moveTo(53,y(v));ctx.lineTo(width-12,y(v));ctx.stroke();
    }
    ctx.fillText(first.at(-1).date,width-12,height-6);
    ctx.textAlign='left';ctx.fillText(first[0].date,53,height-6);
    for(const c of lines){
      ctx.beginPath();ctx.strokeStyle=c.color;ctx.lineWidth=1.9;
      c.series.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](x(Date.parse(p.date)),y(p.value)));
      ctx.stroke();
    }
    tooltip.hidden=!cursor;
    if(cursor){
      const px=Math.max(53,Math.min(cursor,width-13));
      const time=start+(px-53)/(width-66)*(end-start);
      ctx.lineWidth=1;ctx.strokeStyle='#809b9d';ctx.beginPath();ctx.moveTo(px,12);ctx.lineTo(px,height-28);ctx.stroke();
      tooltip.innerHTML=lines.map(c=>{
        const point=c.series.findLast(p=>Date.parse(p.date)<=time)||c.series[0];
        return c.f.code+'　'+point.date+'　'+percent(point.value);
      }).join('<br>');
      tooltip.style.left=Math.max(0,px>width/2?px-tooltip.offsetWidth-10:px+10)+'px';
    }
  }
  canvas.onpointermove=e=>paint(e.offsetX);
  canvas.onpointerleave=()=>paint();
  chartResize?.disconnect();
  chartResize=new ResizeObserver(()=>paint());
  chartResize.observe(canvas);paint();
}
const tracker=makeTracker({$,post,html,colored,show,toast,fund:code=>lookup?.get(code),saved,detail});
const picks=makePicks({$,post,html,colored,nameCell,saved,filtered,market:()=>market,fund:code=>lookup.get(code),follow:tracker.follow});
function autoUpdate(){
  if(!market||!tracker.enabled()||document.hidden||$('dialog').open||$('refresh').disabled||tracker.pending()||document.activeElement.matches('input,textarea,select'))return;
  const now=new Date(Date.now()+8*3600000);
  const last=new Date(Date.parse(market.fetched)+8*3600000);
  const today=now.toISOString().slice(0,10);
  const evening=now.getUTCHours()>=21&&last.getUTCHours()<21;
  if((today!==last.toISOString().slice(0,10)||evening)&&Date.now()-tracker.lastAttempt>3600000){
    tracker.lastAttempt=Date.now();
    init(true);
  }
}
init().then(autoUpdate);
setInterval(autoUpdate,60000);
document.addEventListener('visibilitychange',autoUpdate);
