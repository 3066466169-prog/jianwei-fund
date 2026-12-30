const pct=x=>x==null?'—':x.toFixed(2)+'%';
export const exampleFees=horizon=>({buy:0.15,sell:horizon===10?0.75:0.5});
export function scanProfile(f,options){
 const {horizon,buy,sell}=options;
 return {code:f.code,date:f.date,nav:f.nav,horizon,buy,sell,status:'未持有',liquidity:'可继续观察',additional:false};
}
export function scanContext(profile,result){
 return {profile:{...profile},limit:result.limit,action:result.decision.action};
}
export function validScan(scan,f){
 const p=scan?.profile;
 return !!(p&&f&&p.code===f.code&&p.date===f.date&&p.nav===f.nav&&[10,60].includes(p.horizon)&&
  [p.buy,p.sell].every(v=>Number.isFinite(v)&&v>=0&&v<100)&&p.status==='未持有'&&p.liquidity==='可继续观察'&&
  !p.additional&&['买入','不买入'].includes(scan.action)&&Number.isInteger(scan.limit)&&scan.limit>0&&scan.limit<=80);
}
const fee=x=>x==null?'未填':x+'%';
export function terms(p){
 return p.horizon+' 期 · '+(p.status==='未持有'||p.additional?'申购 '+fee(p.buy)+' · ':'')+'赎回 '+fee(p.sell);
}
export function changedTerms(scan,p,limit){
 const from=scan.profile,diff=[];
 const add=(label,x,y)=>{if(x!==y)diff.push(label+'从'+x+'改为'+y);};
 add('期限',from.horizon+' 期',p.horizon+' 期');
 add('状态',from.status,p.additional?'已有持仓，评估加仓':p.status);
 add('资金安排','期间不用钱',p.liquidity==='可继续观察'?'期间不用钱':p.liquidity);
 if(p.status==='未持有'||p.additional)add('申购费',fee(from.buy),fee(p.buy));
 add('赎回费',fee(from.sell),fee(p.sell));
 add('回撤提醒线',fee(scan.limit),fee(limit));
 return diff;
}
// One decision policy for the local preview, saved reports and Agent constraints.
export function decision(p,e,level,alert){
 const cash=p.liquidity==='短期用钱',unsure=p.liquidity==='暂不确定';
 const high=alert||level==='较高',empty=p.status==='未持有'||p.additional,regular=p.status==='定投中';
 const reason=[];
 if(empty){
  const stop=[],steps=[];
  const reject=(why,step)=>{stop.push(why);steps.push(step);};
  if(cash||unsure)reject(cash?'期限内有用款需求':'闲置期限未确定','确认这笔钱能闲置到期');
  if(!e?.signal||!e.fit||!e.check){
    reject(e?.unavailable||'缺少可比样本','核对基金类型和净值完整性');
  }else{
    const {r20,r60,vol,cut,trend,low}=e.signal;
    if(!trend)reject('近 20 期和 60 期没有同时上涨','等两个区间涨幅都转正');
    if(!low)reject('短期波动超过同类训练中位数','等日波动回落到 '+pct(cut)+' 以内');
    if(alert)reject('触及个人回撤提醒线','等回撤收窄至提醒线以内');
    if(level==='较高')reject('10 期回撤风险较高','等风险降档');
    if(!['较低','中等','较高'].includes(level))reject('风险资料不足','补齐回撤评估所需的净值');
    if(!e.net)reject('费率未填全','填入平台费率，免费填 0');
    if(e.fit.ev<=0||e.check.ev<=0)reject('至少一段历史均值不为正','两期费后平均收益均须大于零');
    if(e.check.positive<=50)reject('复测盈利频率未过半','复测费后盈利频率须大于 50%');
    reason.push('近 20 / 60 期涨跌 '+pct(r20)+' / '+pct(r60)+'，近 20 期日波动 '+pct(vol)+'，同类分界 '+pct(cut)+'。');
    reason.push((e.net?'按填写费率，':'费前参考，')+e.horizon+' 期训练 / 复测平均收益 '+pct(e.fit.ev)+' / '+pct(e.check.ev)+'，复测盈利频率 '+pct(e.check.positive)+'。');
  }
  const action=stop.length?'不买入':'买入';
  return {action,blocked:stop,why:(p.additional?'仅针对新增资金。':'')+(stop.length?stop.join('；')+'。':'两个区间均上涨、波动较低，费用和风险条件也通过。')+reason.join(''),
   next:(stop.length?steps.join('；')+'。':'按下一有效净值模拟买入，观察 '+e.horizon+' 期。若费用、净值或资金安排有变化，先重算。')+
   '这是实验性筛选信号，历史均值不代表未来收益。'};
 }
 if(cash)reason.push('你近期需要用钱，先保证资金能按时到账。');
 if(unsure)reason.push('短期用款还没确定，先留出可能要用的钱。');
 if(high)reason.push((alert?'基金回撤已触及提醒线':'')+(alert&&level==='较高'?'，':'')+(level==='较高'?'未来 10 期回撤风险处于较高档':'')+'。');
 if(e?.fit&&e.check){
  reason.push('同档复测中，'+(e.net?'按所填费率估算的':'费前')+'盈利频率为 '+pct(e.check.positive)+'，平均收益为 '+pct(e.check.ev)+'。');
  if(e.uncertain)reason.push('历史均值的方向不稳定，不能据此断定接下来会涨或跌。');
  else if(!e.directionValidated)reason.push('历史表现无法可靠预测下一段涨跌。');
 }else reason.push('可比样本不足，无法据此判断短期收益。');
 let action,next;
 if(cash){
  action=regular?'先暂停新增定投，保障用款':'优先准备现金，暂不加仓';
  next='先算用款金额减去可用现金。若仍有缺口，核对赎回费和到账日期后，考虑只赎回覆盖缺口的部分；现金足够时，无需仅为用款卖出。';
 }else if(regular){
  action=unsure||high?'先暂停下一笔定投，已有份额单独考虑':'维持原定投节奏，暂不增加金额';
  next='在下次扣款前确认现金储备和可承受亏损。若现有持仓已经超出承受范围，考虑降低仓位；否则可以继续持有。';
 }else{
  action=unsure?'先不加仓，按用款需求决定是否减持':'暂时持有，不追加投入';
  next=(unsure?'如果近期有资金缺口，先核对到账时间和费用，再考虑赎回满足用款的部分。':'')+
   '若近期不用这笔钱且能承受继续下跌，可以持有到下一次净值更新再看；若已经超过承受范围，考虑减持到能接受的水平。';
 }
 return {action,why:reason.join(''),next};
}

export function decisionPanel(p,e,level,alert,html,d=decision(p,e,level,alert)){
 return '<section class="decision"><small>本地建议 · '+html(p.status)+' · '+html(p.liquidity)+' · '+html(p.date)+' · '+html(terms(p))+'</small>'+
  '<h3>'+html(d.action)+'</h3><p>'+html(d.why)+'</p><p><b>接下来怎么做　</b>'+html(d.next)+'</p></section>';
}
export function valuePanel(e,p,guard,html){
 if(!e)return '';
 if(e.unavailable)return '<div class="note">'+html(e.unavailable)+'</div>';
 const line=(name,fmt)=>'<div><span>'+name+'</span><b>'+fmt(e.fit)+'</b><b>'+fmt(e.check)+'</b></div>';
 return '<section class="riskBox valuation"><div class="watchHead"><strong>同类历史表现 · '+(e.horizon||10)+' 期</strong><span class="label">'+
  (e.net?'按填写费率估算':'费前 · 费率未填全')+'</span></div><p>'+html(p.status)+' · '+html(p.liquidity)+' · '+
  (p.status==='未持有'||p.additional?'申购 '+pct(p.buy)+' / ':'已有份额 / ')+'期末赎回 '+pct(p.sell)+'</p>'+
  '<div class="valueRows"><div><span>样本期</span><b>2019–24 · A</b><b>2025–26 · '+html(e.share)+'</b></div>'+
  line('盈利频率',s=>pct(s.positive))+line('收益期望',s=>pct(s.ev))+
  line('盈利时平均',s=>pct(s.avgWin))+line('亏损时平均',s=>pct(s.avgLoss))+
  line('样本 / 日期数',s=>s.n+' / '+s.dates)+'</div>'+
  '<details><summary>期望怎么算？查看不确定性</summary><small>期望为同档样本的算术平均收益，等于盈利频率 × 平均盈利 + 亏损频率 × 平均亏损（负数）。持平记零。两期亏损频率分别为 '+
  pct(e.fit.negative)+'、'+pct(e.check.negative)+'。按日期分块重采样，均值的 95% 区间分别为 '+
  [e.fit,e.check].map(s=>s.ci.map(pct).join(' 至 ')).join('、')+'。这不是单次收益范围。<br>前列为训练样本，后列为另组基金复测。样本间存在关联，历史频率不代表这只基金未来的概率。'+
  (e.share==='C'?'训练使用 A 类，复测使用 C 类，费用结构可能不同。':'')+
  '</small></details><p class="vFlags">'+guard.flags.map(html).join('。')+'。</p></section>';
}

export function confirmPlan({$,post,html,show,entry,f,revision,submit,scan}){
 if(!validScan(scan,f))scan=null;
 const base=scan?.profile;
 show('<h2>买入判断与持仓建议</h2><p>'+html(entry.name)+' · '+entry.code+' · '+f.date+'</p>'+
  (base?'<section class="decision"><b>筛选时为「'+html(scan.action)+'」 · '+html(terms(base))+'</b><p>已沿用模拟期限与费率。筛选假设未持有、期间不用钱。请确认实际情况和平台费用。</p><button id="restoreTerms">恢复筛选期限和费率</button></section>':'')+
  '<small>上次记录为「'+html(entry.status)+'」。本次请重新选择，每次只分析这一只基金。</small>'+
  '<div class="vForm"><label>现在是否持有？<select id="vStatus"><option value="">请选择</option><option>未持有</option><option value="新增">已持有，判断是否加仓</option><option value="已持有">已持有，评估原持仓</option><option value="定投中">已持有且定投中</option></select></label>'+
  '<label>模拟持有期<select id="vHorizon"><option value="10">短期 · 10 个净值区间</option><option value="60">中期 · 60 个净值区间</option></select></label>'+
  '<label>这段时间的资金安排<select id="vNeed"><option value="">请选择</option><option>短期用钱</option><option value="可继续观察">期间不用这笔钱</option><option>暂不确定</option></select></label>'+
  '<label id="vBuyRow" hidden>申购费率（%）<input id="vBuy" type="number" min="0" max="99.9999" step="any" placeholder="选填，免收填 0"></label>'+
  '<label>期末赎回费率（%）<input id="vSell" type="number" min="0" max="99.9999" step="any" placeholder="选填，免收填 0"></label></div>'+
  '<small id="vHelp"></small><div id="feeChoice" hidden><p>还不知道费用？可先用示例比较，实际费率请在销售平台确认。</p><div class="dialogline"><button id="feeExample"></button><a target="_blank" rel="noopener" href="https://fundf10.eastmoney.com/jjfl_'+entry.code+'.html">查基金费率 ↗</a></div></div><div id="vPreview" aria-live="polite"></div>'+
  '<div class="dialogline"><button class="primary" id="vSend" disabled>确认并请 Agent 给建议</button><button id="vCancel">取消</button></div>'+
  '<p class="muted">预览仅在本机计算。确认后向 Codex 发送本次状态、费率、历史统计、基金指标、关注点和相关策略反馈。生成成功后保存，不执行交易。</p>');
 const panel=$('vPreview'),send=$('vSend');
 function restore(){
  $('vHorizon').value=String(base?.horizon??60);
  $('vBuy').value=base?.buy??'';
  $('vSell').value=base?.sell??'';
 }
 restore();
 if(base)$('restoreTerms').onclick=()=>{restore();update();};
 let token=0,person=null;
 async function update(){
  const seq=++token;
  send.disabled=true;person=null;send.textContent='确认并请 Agent 给建议';
  const additional=$('vStatus').value==='新增';
  const status=additional?'已持有':$('vStatus').value,liquidity=$('vNeed').value,buy=additional||status==='未持有';
  $('vBuyRow').hidden=!buy;
  const horizon=Number($('vHorizon').value);
  $('feeChoice').hidden=!buy;
  const fees=exampleFees(horizon);
  $('feeExample').textContent='试算申购 '+fee(fees.buy)+' / 赎回 '+fee(fees.sell);
  $('vHelp').textContent=(buy?'假设下一有效净值申购，'+horizon+' 期后赎回，申购按比例外扣。':'仅测算已持份额从下一有效净值起再持有 '+horizon+' 期后赎回，不含原始成本或后续扣款。')+
    '费率请按平台和持有期限核对，缺少任一适用费率只显示费前结果。';
  if(!status||!liquidity){panel.textContent='选好持有状态和资金安排后，自动显示本地建议和测算。';return;}
  const rate=id=>$(id).value===''?null:$(id).valueAsNumber;
  if(!$('vSell').validity.valid||buy&&!$('vBuy').validity.valid){panel.textContent='请核对费率。';return;}
  const profile={status,additional,liquidity,horizon,buy:buy?rate('vBuy'):0,sell:rate('vSell'),date:f.date,nav:f.nav,code:f.code};
  panel.textContent='正在核对历史样本…';
  try{
   const {value,guard}=await post('preview',{code:f.code,revision,profile});
   if(seq!==token||!panel.isConnected)return;
   const diff=base?changedTerms(scan,profile,entry.limit):[];
   if(base&&!diff.length&&scan.action!==guard.decision.action){
    panel.textContent='同样条件下复核结果与筛选不一致。已停止提交，请更新净值并重新筛选。';return;
   }
   panel.innerHTML=(diff.length?'<div class="note"><b>与筛选时不同</b>　'+html(diff.join('，'))+'。本次按新条件判断。</div>':'')+
     decisionPanel(profile,value,null,null,html,guard.decision)+
     '<details><summary>查看盈利频率与期望明细</summary>'+valuePanel(value,profile,guard,html)+'</details>';
   person=profile;send.disabled=false;
   send.textContent=buy?'请 Agent 解释「'+guard.decision.action+'」并保存':'确认并请 Agent 给建议';
  }catch(e){if(seq===token)panel.textContent=e.message;}
 }
 for(const id of ['vStatus','vNeed','vBuy','vSell'])$(id).oninput=update;
 $('feeExample').onclick=()=>{
  const fees=exampleFees(Number($('vHorizon').value));
  $('vBuy').value=fees.buy;$('vSell').value=fees.sell;update();
 };
 $('vHorizon').onchange=()=>{
  const horizon=Number($('vHorizon').value);
  $('vSell').value=horizon===base?.horizon?base.sell:'';
  update();
 };
 $('vCancel').onclick=()=>$('dialog').close();
 send.onclick=()=>{if(!person||send.disabled)return;send.disabled=true;$('dialog').close();submit(person);};
 update();
}
