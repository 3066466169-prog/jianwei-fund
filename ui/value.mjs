const pct=x=>x==null?'—':x.toFixed(2)+'%';
// One decision policy for the local preview, saved reports and Agent constraints.
export function decision(p,e,level,alert){
 const cash=p.liquidity==='短期用钱',unsure=p.liquidity==='暂不确定';
 const high=alert||level==='较高',empty=p.status==='未持有',regular=p.status==='定投中';
 const weak=!e?.fit||!e.check||e.caution||e.uncertain||!e.net;
 const reason=[];
 if(cash)reason.push('你近期需要用钱，先保证资金能按时到账。');
 if(unsure)reason.push('短期用款还没确定，先留出可能要用的钱。');
 if(high)reason.push((alert?'基金回撤已触及提醒线':'')+(alert&&level==='较高'?'，':'')+(level==='较高'?'未来 10 期回撤风险处于较高档':'')+'。');
 if(e?.fit&&e.check){
  reason.push('同档复测中，'+(e.net?'按所填费率估算的':'费前')+'盈利频率为 '+pct(e.check.positive)+'，平均收益为 '+pct(e.check.ev)+'。');
  if(e.uncertain)reason.push('历史均值的方向不稳定，不能据此断定接下来会涨或跌。');
  else if(!e.directionValidated)reason.push('历史表现无法可靠预测下一段涨跌。');
 }else reason.push('可比样本不足，无法据此判断短期收益。');
 let action,next;
 if(empty){
  action=cash?'保留用款，暂不申购':high||weak||unsure?'先观望，暂不买入':'先观察，不追涨';
  next='等资金用途明确、费率核实后再评估。'+(high?'若风险仍高，不因跌幅大就抄底。':'先确认这笔钱能承受多大亏损。');
 }else if(cash){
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

export function decisionPanel(p,e,level,alert,html){
 const d=decision(p,e,level,alert);
 return '<section class="decision"><small>本地建议 · '+html(p.status)+' · '+html(p.liquidity)+' · '+html(p.date)+'</small>'+
  '<h3>'+html(d.action)+'</h3><p>'+html(d.why)+'</p><p><b>接下来怎么做　</b>'+html(d.next)+'</p></section>';
}
export function valuePanel(e,p,guard,html){
 if(!e)return '';
 if(e.unavailable)return '<div class="note">'+html(e.unavailable)+'</div>';
 const line=(name,fmt)=>'<div><span>'+name+'</span><b>'+fmt(e.fit)+'</b><b>'+fmt(e.check)+'</b></div>';
 return '<section class="riskBox valuation"><div class="watchHead"><strong>同档历史表现 · 10 期</strong><span class="label">'+
  (e.net?'按填写费率估算':'费前 · 费率未填全')+'</span></div><p>'+html(p.status)+' · '+html(p.liquidity)+' · '+
  (p.status==='未持有'?'申购 '+pct(p.buy)+' / ':'已有份额 / ')+'期末赎回 '+pct(p.sell)+'</p>'+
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

export function confirmPlan({$,post,html,show,entry,f,revision,submit,metrics}){
 show('<h2>先确认当前状态</h2><p>'+html(entry.name)+' · '+entry.code+' · '+f.date+'</p>'+
  '<small>上次记录为「'+html(entry.status)+'」。本次请重新选择，每次只分析这一只基金。</small>'+
  '<div class="vForm"><label>现在是否持有？<select id="vStatus"><option value="">请选择</option><option>未持有</option><option>已持有</option><option value="定投中">已持有且定投中</option></select></label>'+
  '<label>未来 10 期的资金安排<select id="vNeed"><option value="">请选择</option><option>短期用钱</option><option>可继续观察</option><option>暂不确定</option></select></label>'+
  '<label id="vBuyRow" hidden>申购费率（%）<input id="vBuy" type="number" min="0" max="99.9999" step="any" placeholder="选填，免收填 0"></label>'+
  '<label>期末赎回费率（%）<input id="vSell" type="number" min="0" max="99.9999" step="any" placeholder="选填，免收填 0"></label></div>'+
  '<small id="vHelp"></small><div id="vPreview" aria-live="polite"></div>'+
  '<div class="dialogline"><button class="primary" id="vSend" disabled>确认并请 Agent 给建议</button><button id="vCancel">取消</button></div>'+
  '<p class="muted">预览仅在本机计算。确认后向 Codex 发送本次状态、费率、历史统计、基金指标、关注点和相关策略反馈。生成成功后保存，不执行交易。</p>');
 const panel=$('vPreview'),send=$('vSend');
 let token=0,person=null;
 async function update(){
  const seq=++token;
  send.disabled=true;person=null;
  const status=$('vStatus').value,liquidity=$('vNeed').value,buy=status==='未持有';
  $('vBuyRow').hidden=!buy;
  $('vHelp').textContent=(buy?'假设下一有效净值申购，10 期后赎回，申购按比例外扣。':'仅测算已持份额从下一有效净值起再持有 10 期后赎回，不含原始成本或后续扣款。')+
    '费率请按平台和持有期限核对，缺少任一适用费率只显示费前结果。';
  if(!status||!liquidity){panel.textContent='选好持有状态和资金安排后，自动显示本地建议和测算。';return;}
  const rate=id=>$(id).value===''?null:$(id).valueAsNumber;
  if(!$('vSell').validity.valid||buy&&!$('vBuy').validity.valid){panel.textContent='请核对费率。';return;}
  const profile={status,liquidity,buy:buy?rate('vBuy'):0,sell:rate('vSell'),date:f.date,nav:f.nav,code:f.code};
  panel.textContent='正在核对历史样本…';
  try{
   const {value,guard}=await post('preview',{code:f.code,revision,profile});
   if(seq!==token||!panel.isConnected)return;
   panel.innerHTML=decisionPanel(profile,value,metrics.short?.level,metrics.alert,html)+
     '<details><summary>查看盈利频率与期望明细</summary>'+valuePanel(value,profile,guard,html)+'</details>';
   person=profile;send.disabled=false;
  }catch(e){if(seq===token)panel.textContent=e.message;}
 }
 for(const id of ['vStatus','vNeed','vBuy','vSell'])$(id).oninput=update;
 $('vCancel').onclick=()=>$('dialog').close();
 send.onclick=()=>{if(!person||send.disabled)return;send.disabled=true;$('dialog').close();submit(person);};
 update();
}
