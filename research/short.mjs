import {prepareSeries,signals,dot} from './model.mjs';
import {liveFeature,excluded} from './entry-features.mjs';
import equity from './equity-risk.json' with {type:'json'};

export const designs=[
  {id:'trend',name:'短期动量',target:'后续 10 期净值上涨',gate:'近 20 期上涨',cols:[0,1,2,3,4,5,6,10]},
  {id:'bounce',name:'超跌反弹',target:'后续 10 期净值回升',gate:'近 20 期下跌且距 60 期高点回落至少 5%',cols:[0,1,2,3,4,8,9,11]},
  {id:'risk',name:'回撤风险',target:'后续 10 期内最大回撤达到 5%',gate:'所有合格样本',cols:[1,3,4,6,7,8,9,11]}
];
export const inScope=(id,x)=>id==='trend'?x[3]>0:id==='bounce'?x[3]<0&&x[9]<=-0.05:true;
export const weekday=date=>![0,6].includes(new Date(date).getUTCDay()) && date!=='2018-12-31';
export const logistic=z=>1/(1+Math.exp(-z));
export function project(model,x){
  return [1,...model.cols.map((col,i)=>Math.max(-5,Math.min(5,(x[col]-model.mu[i])/model.sd[i])))];
}
export const predict=(model,x)=>logistic(dot(model.weights,project(model,x)));

export function future(data,t,h=10){
  if(t+h+1>=data.wealth.length || data.streak[t+h+1]<h+2)return null;
  const base=data.wealth[t+1];
  let peak=base,dd=0;
  for(let i=t+2;i<=t+h+1;i++){
    peak=Math.max(peak,data.wealth[i]);
    dd=Math.min(dd,data.wealth[i]/peak-1);
  }
  return {gain:data.wealth[t+h+1]/base-1,dd};
}

function localPath(points){
  const sessions=points.filter(p=>weekday(p[0]));
  const calendar=sessions.map(p=>p[0]);
  const data=prepareSeries(sessions,calendar);
  return {calendar,data};
}

export function evaluateFund(fund,points,pack){
  if(fund.type==='股票型'&&fund.share==='A'&&equity.passed&&!excluded.test(fund.name)){
    const x=liveFeature(fund,points);
    if(!x)return {unavailable:'需要 121 个连续有效净值。'};
    const band=equity.cut.filter(c=>x.vol>=c).length;
    return {version:'stock-vol-1',date:fund.date,category:fund.type,scope:'2021–2023 年成立的股票型 A 类 · 按 20 期波动分档',
      band,level:['较低','中等','较高'][band],target:'后续 10 期内最大回撤达到 5%',
      bins:equity.check.map(({events,n})=>({events,n,rate:+(100*events/n).toFixed(1)}))};
  }
  const group=pack.groups.find(g=>g.type===fund.type);
  if(!group || !['A',group.checkShare].includes(fund.share) || /港股|恒生|香港|海外|沪港深/.test(fund.name))
    return {unavailable:'覆盖部分股票指数 A/C、偏股混合 A 和股票型 A。'};
  const model=group.models.find(m=>m.id==='risk' && m.passed);
  if(!model?.bands)return {unavailable:'风险模型尚未通过历史检验。'};
  if(points.at(-1)?.[0]!==fund.date || Math.abs(points.at(-1)[1]-fund.nav)>0.00011)
    return {unavailable:'历史净值与最新数据未对齐。'};
  const {calendar,data}=localPath(points);
  const i=calendar.length-1;
  if(i<250||calendar[i]!==fund.date|| Date.parse(fund.date)-Date.parse(calendar[i-250])>400*86400000)
    return {unavailable:'需要至少 251 个有效工作日净值，且最新披露日期一致。'};
  const x=signals(data,i);
  if(!x)return {unavailable:'历史数据有异常跳变，暂停短期估计。'};
  const p=predict(model,x);
  if(!Number.isFinite(p))return {unavailable:'本次估计无效。'};
  const band=model.bands.edges.filter(edge=>p>=edge).length;
  const newer=fund.share===group.checkShare && (fund.share==='C'||fund.since>='2021-01-01');
  const bins=model.bands[newer?'transfer':'review'].bins;
  return {version:pack.version,date:fund.date,category:group.type,
    scope:newer?'2021–2023 年成立的 '+group.checkShare+' 类':'2019 年前成立的 A 类',
    band,level:['较低','中等','较高'][band],target:model.target,
    bins:bins.map(({events,n})=>({events,n,rate:+(100*events/n).toFixed(1)}))};
}

export function settle(points,report){
  if(!report.facts?.short?.level&&!report.facts?.value?.signal)return null;
  const h=report.profile?.horizon===60?60:10;
  const {calendar,data}=localPath(points);
  const i=calendar.indexOf(report.facts.date);
  if(i<0)return {state:'历史范围不足'};
  const done=calendar.length-i-2;
  if(done<h)return {state:'等待净值',remaining:h-done};
  const outcome=future(data,i,h);
  if(!outcome)return {state:'区间数据异常'};
  const net=report.facts.value?.net&&report.profile?
    +(((1+outcome.gain)*(1-report.profile.sell/100)/(1+report.profile.buy/100)-1)*100).toFixed(2):null;
  return {state:'已到期',entry:calendar[i+1],exit:calendar[i+1+h],net,
    gain:+(100*outcome.gain).toFixed(2),dd:+(100*outcome.dd).toFixed(2),
    occurred:outcome.dd<=-0.05,shortOccurred:future(data,i)?.dd<=-0.05};
}
