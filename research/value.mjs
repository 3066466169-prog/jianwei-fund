import {readFile} from 'node:fs/promises';
import {decision} from '../ui/value.mjs';
import {cell,excluded,horizons,liveFeature} from './entry-features.mjs';
const pack=JSON.parse(await readFile(new URL('entry-model.json',import.meta.url)));
const statuses=['未持有','已持有','定投中'];
export function profile(input,fund){
 if(!input||!statuses.includes(input.status)||input.date!==fund.date||input.code!==fund.code||
   input.nav!==fund.nav||!['短期用钱','可继续观察','暂不确定'].includes(input.liquidity))
    throw Error('请重新确认这只基金的持有状态、资金安排和净值日期。');
 const {status,liquidity,buy,sell,horizon,additional=false}=input;
 if(typeof additional!=='boolean'||additional&&status!=='已持有')throw Error('请确认加仓状态。');
 if(!horizons.includes(horizon))throw Error('请选择 10 或 60 个净值区间。');
 if(![buy,sell].every(x=>x===null||(Number.isFinite(x)&&x>=0&&x<100))||
    (status!=='未持有'&&!additional&&buy!==0))throw Error('费率应留空或填写 0 至不足 100 的百分数。持有份额不重复扣申购费。');
 return {status,liquidity,buy,sell,horizon,additional,date:fund.date,nav:fund.nav,code:fund.code};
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
export function supported(f,h){
 return ['A','C'].includes(f.share)&&!!pack.groups[f.type]?.[h]?.[f.share]&&!excluded.test(f.name);
}
// Only cell 2 has positive momentum and below-cut volatility. Other cells
// cannot pass decision(), even if they have a better historical mean.
export function possibleAtFees(f,{horizon:h,buy,sell}){
 if(!supported(f,h))return false;
 const group=pack.groups[f.type][h],k=(1-sell/100)/(1+buy/100);
 const fit=scenario(group.fit[2],k),check=scenario(group[f.share][2],k);
 return fit.ev>0&&check.ev>0&&check.positive>50;
}
export function estimate(points,f,person){
 const group=pack.groups[f.type],h=person.horizon;
 const bad=unavailable=>({unavailable,version:pack.version,horizon:h});
 if(!supported(f,h))
   return bad('仅覆盖部分股票指数 A/C、偏股混合 A 和股票型 A；排除部分跨境及限持产品。');
 const x=liveFeature(f,points);
 if(!x)return bad('最近 121 个净值点不足、异常或不连续。');
 const bin=cell(x,group.cut);
 const fit=group[h].fit[bin],test=group[h][f.share][bin];
 if(!fit||!test)return bad('这个行情组合没有足够的可比窗口。');
 const net=person.buy!==null&&person.sell!==null;
 const k=net?(1-person.sell/100)/(1+person.buy/100):1;
 const a=scenario(fit,k),b=scenario(test,k);
 return {version:pack.version,net,fit:a,check:b,share:f.share,horizon:h,
  signal:{...x,cut:group.cut,low:x.vol<=group.cut},directionValidated:false,
  uncertain:[a,b].some(s=>s.ci[0]<=0&&s.ci[1]>=0)||a.ev*b.ev<=0,
  caution:a.ev<=0||b.ev<=0||b.positive<=50};
}
export function guidance(person,facts){
 const e=facts.value,held=person.status!=='未持有';
 const flags=[];
 if(person.liquidity!=='可继续观察')flags.push('所选期限内用款需求尚未排除');
 if(facts.alert||facts.short?.level==='较高')flags.push('优先复核回撤承受能力');
 if(e.unavailable)flags.push('缺少可比样本');
 else{
  if(!e.net)flags.push('费率未确认，不能推断净收益');
  if(e.caution)flags.push('复测盈利频率未超过一半，或任一时期平均收益非正');
  if(e.uncertain)flags.push('均值区间包含零或两期方向不一致');
  flags.push('实验规则，复测数据参与了条件设计，尚无前瞻验证');
 }
 const d=decision(person,e,facts.short?.level,facts.alert);
 if(!held||person.additional)return {allowed:[d.action],flags,decision:d};
 const alternative=
  person.liquidity==='短期用钱'?'先预留现金，有缺口再考虑部分赎回':
  person.status==='定投中'?'先不增加定投，扣款前核对可用资金':
  '不加仓，若已超出承受范围则考虑减持';
 return {allowed:[d.action,alternative],flags,decision:d};
}
