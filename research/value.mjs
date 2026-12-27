import {readFile} from 'node:fs/promises';
import {decision} from '../ui/value.mjs';
const pack=JSON.parse(await readFile(new URL('value-model.json',import.meta.url)));
const statuses=['未持有','已持有','定投中'];
export function profile(input,fund){
 if(!input||!statuses.includes(input.status)||input.date!==fund.date||input.code!==fund.code||
   input.nav!==fund.nav||!['短期用钱','可继续观察','暂不确定'].includes(input.liquidity))
    throw Error('请重新确认这只基金的持有状态、资金安排和净值日期。');
 const {status,liquidity,buy,sell}=input;
 if(![buy,sell].every(x=>x===null||(Number.isFinite(x)&&x>=0&&x<100))||
    (status!=='未持有'&&buy!==0))throw Error('费率应留空或填写 0 至不足 100 的百分数。持有份额不重复扣申购费。');
 return {status,liquidity,buy,sell,date:fund.date,nav:fund.nav,code:fund.code};
}
export function scenario(bin,multiplier){
 let n=0,win=0,loss=0,up=0,down=0;
 for(const [v,count] of bin.hist){
  const r=(100+v/1000)*multiplier-100;
  n+=count;
  if(r>1e-9){win+=count;up+=count*r;}
  if(r< -1e-9){loss+=count;down+=count*r;}
 }
 if(n!==bin.n||n<100||bin.dates<12||!Number.isFinite(multiplier)||!bin.ci?.every(Number.isFinite))
  throw Error('可比历史样本不足，暂停测算。');
 const round=x=>+x.toFixed(3);
 return {n,dates:bin.dates,win,loss,flat:n-win-loss,positive:round(100*win/n),negative:round(100*loss/n),
   avgWin:win?round(up/win):null,avgLoss:loss?round(down/loss):null,ev:round((up+down)/n),
   ci:bin.ci.map(r=>round((100+r)*multiplier-100)),drawdown:round(100*bin.risk)};
}
export function estimate(short,f,person){
 const group=pack.groups[f.type];
 if(!short?.level||short.version!==pack.source||!group||!group.valid.risk||
  ![0,1,2].includes(short.band)||short.date!==f.date||!['A','C'].includes(f.share))
  return {unavailable:'没有可匹配的风险分档，仅提供净值与状态分析。'};
 const net=person.buy!==null&&person.sell!==null;
 const k=net?(1-person.sell/100)/(1+person.buy/100):1;
 const fit=group.bands[short.band],part=f.share==='C'?'prior':'test',test=group.tests[part].bins[short.band];
 const a=scenario(fit,k),b=scenario(test,k);
 return {version:pack.version,net,fit:a,check:b,share:f.share,
  directionValidated:group.valid.positive&&group.valid.ev,
  uncertain:[a,b].some(s=>s.ci[0]<=0&&s.ci[1]>=0)||a.ev*b.ev<=0,
  caution:[a,b].some(s=>s.ev<=0||s.positive<=50)};
}
export function guidance(person,facts){
 const e=facts.value,held=person.status!=='未持有';
 const flags=[];
 if(person.liquidity!=='可继续观察')flags.push('先明确短期资金需求');
 if(facts.alert||facts.short?.level==='较高')flags.push('优先复核回撤承受能力');
 if(e.unavailable)flags.push('缺少可比样本');
 else{
  if(!e.net)flags.push('费率未确认，不能推断净收益');
  if(e.caution)flags.push('至少一个样本期盈利频率不超过一半或均值非正');
  if(e.uncertain)flags.push('均值区间包含零或两期方向不一致');
  if(!e.directionValidated)flags.push('历史频率和期望仅供情景比较，方向预测未通过检验');
 }
 const d=decision(person,e,facts.short?.level,facts.alert);
 const alternative=!held?'暂不申购，等资金和风险条件明确':
  person.liquidity==='短期用钱'?'先预留现金，有缺口再考虑部分赎回':
  person.status==='定投中'?'先不增加定投，扣款前核对可用资金':
  '不加仓，若已超出承受范围则考虑减持';
 return {allowed:[d.action,alternative],flags,decision:d};
}
