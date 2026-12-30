import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {evaluateFund,settle} from './research/short.mjs';
import {readData,saveData,history} from './market.mjs';
import {curve} from './ui/core.mjs';
import {analyze,model} from './advisor.mjs';
import {estimate,profile,guidance} from './research/value.mjs';
import {liveFeature} from './research/entry-features.mjs';

let book=await readData('journal')||{revision:0,items:{}};
let saving=false;
const pack=JSON.parse(await readFile(new URL('./research/short-models.json',import.meta.url),'utf8'));

export function getBook(){return book;}
// A single fund can publish before most peers. Its own history must still match exactly.
const fresh=(f,market)=>f && f.date>=market.date && Date.now()-Date.parse(f.date)<4*86400000 &&
  Date.now()-Date.parse(market.fetched)<86400000;

export async function riskFor(f,market){
  if(!fresh(f,market))return {unavailable:'净值过旧或披露日落后，请更新净值。'};
  return evaluateFund(f,await history(f),pack);
}

let nextRequest=0;
async function pace(){
 const now=Date.now(),start=Math.max(now,nextRequest);
 nextRequest=start+480;
 if(start>now)await new Promise(resolve=>setTimeout(resolve,start-now));
}
// A scan and an individual review use the same series, risk band and drawdown.
function assess(f,points,person,limit,fallbackAlert=false){
 const value=estimate(points,f,person),short=evaluateFund(f,points,pack);
 const alert=value.signal?value.signal.draw<=-limit:fallbackAlert;
 return {value,short,alert,guard:guidance(person,{value,short,alert})};
}
export async function scanEntry(input,market){
 const f=market?.funds.find(x=>x.code===input.code);
 if(!fresh(f,market))throw Error('净值日期过旧或未对齐，请更新。');
 const person=profile(input.profile,f);
 if(person.status!=='未持有'||person.liquidity!=='可继续观察'||person.buy===null||person.sell===null)
  throw Error('筛选前请确认闲置资金和模拟费率。');
 const points=await history(f,pace);
 const limit=book.items[f.code]?.active?book.items[f.code].limit:10;
 const {value,short,guard}=assess(f,points,person,limit);
 return {date:f.date,limit,level:short.level,signal:value.signal,check:value.check,fit:value.fit,
  unavailable:value.unavailable||short.unavailable,decision:guard.decision};
}

export function metrics(f,points,entry){
  const end=points.at(-1);
  if(!end || end[0]!==f.date || Math.abs(end[1]-f.nav)>0.00011 || points.length<61)
    throw Error('需要至少 61 个对齐的净值点。');
  const window=points.slice(-121);
  const path=curve(window,window[0][0]);
  const peak=Math.max(...path.series.map(p=>p.value));
  const round=n=>Math.round(n*100)/100;
  const feature=liveFeature(f,points);
  const draw=feature?.draw??round(100*((100+path.total)/(100+peak)-1));
  const ret=n=>round(curve(window,window.at(-n-1)[0]).total);
  const since=date=>{
    if(date===f.date)return 0;
    return points.some(p=>p[0]===date)?curve(points,date)?.total??null:null;
  };
  const change=since(entry.start);
  const last=entry.reports.at(-1);
  const delta=last?since(last.facts.date):null;
  return {date:f.date,nav:f.nav,span:window.length-1,r20:feature?.r20??ret(20),r60:feature?.r60??ret(60),
    current:draw,worst:round(path.drawdown),start:entry.start,tracked:change===null?null:round(change),
    sinceLast:delta===null?null:round(delta),alert:draw<=-entry.limit};
}

function outcomesFor(entry,points){
  const outcomes={};
  for(const report of entry.reports){
    if(report.facts.short?.level||report.facts.value?.signal)outcomes[report.id]=report.outcome??settle(points,report);
  }
  return outcomes;
}
export async function inspect(code,market){
  const entry=book.items[code];
  if(!entry?.active)throw Error('请先加入跟踪。');
  const f=market.funds.find(x=>x.code===code);
  if(!fresh(f,market))throw Error('数据过旧或净值日未对齐，请先更新净值。');
  const points=await history(f);
  return {...metrics(f,points,entry),short:evaluateFund(f,points,pack),outcomes:outcomesFor(entry,points)};
}

export async function preview(input,market){
  const f=market.funds.find(x=>x.code===input.code);
  if(!f||!book.items[input.code]?.active||book.revision!==input.revision)throw Error('记录已变动，请刷新页面后重试。');
  if(!fresh(f,market))throw Error('数据过旧或净值日未对齐，请先更新净值。');
  const person=profile(input.profile,f);
  const entry=book.items[f.code],points=await history(f);
  if(book.revision!==input.revision)throw Error('记录已变动，请刷新页面后重试。');
  const stats=metrics(f,points,entry);
  const {guard,...assessment}=assess(f,points,person,entry.limit,stats.alert);
  const facts={...stats,...assessment};
  return {person,guard,outcomes:outcomesFor(entry,points),facts};
}

function previous(entry){
  const reports=entry.reports;
  const selected=[...new Set([reports.at(-1),reports.findLast(r=>r.outcome),...reports.filter(r=>r.feedback.length).slice(-3)])].filter(Boolean);
  return selected.map(r=>({净值日:r.facts.date,当时状态:r.profile||r.status,当时策略:r.plan,当时指标:r.facts,后续表现:r.outcome,用户决定和备注:r.feedback.slice(-2)}));
}

export async function mutate(input,current){
  const {op,code,revision}=input;
  if(!/^\d{6}$/.test(code)||typeof code!=='string')throw Error('请使用六位基金代码。');
  if(revision!==book.revision)throw Error('记录已变动，请刷新页面后重试。');
  const market=current();
  const f=market.funds.find(x=>x.code===code);
  const item=structuredClone(book.items[code]);
  let next=item;
  if(op==='add'){
    if(!f)throw Error('基金库中找不到这个代码。');
    if(item?.active)throw Error('该基金已在跟踪列表。');
    next=item||{code,name:f.name,start:f.date,limit:10,status:'仅观察',reports:[]};
    next.active=true;
  }else{
    if(!item?.active)throw Error('请先加入跟踪。');
    if(op==='stop')item.active=false;
    else if(op==='settings'){
      if(!['仅观察','未持有','已持有','定投中'].includes(input.status)||!Number.isInteger(input.limit)||input.limit<1||input.limit>80)
        throw Error('请设置有效的状态和 1 至 80 之间的整数提醒线。');
      item.limit=input.limit;
      item.status=input.status;
    }else if(op==='feedback'){
      const report=item.reports.find(r=>r.id===input.id);
      if(!report||!['继续观察','维持计划','决定增加','决定减少','暂停投入','不采纳'].includes(input.choice)||
        typeof input.note!=='string'||input.note.length>300)throw Error('请核对策略与决定。');
      report.feedback.push({choice:input.choice,note:input.note.trim(),time:new Date().toISOString()});
    }else if(op==='plan'){
      if(typeof input.goal!=='string'||input.goal.length>300)throw Error('关注点最多 300 字。');
      if(input.confirmed!==true)throw Error('请先确认当前状态。');
      const {person,guard,outcomes,facts}=await preview(input,market);
      item.status=person.status;
      for(const report of item.reports){
        if(outcomes[report.id]?.state==='已到期')report.outcome=outcomes[report.id];
      }
      const plan=await analyze({基金代码:code,名称:f.name,类别:f.type,用户状态:item.status,本次确认:person,约束:guard,关注点:input.goal,
        指标说明:'r20、r60 为最近20、60个净值更新区间的累计涨跌百分数。span为回看区间数，current为距区间高点回撤，worst为该区间最大回撤，tracked为跟踪以来基金表现，sinceLast为上次策略净值日以来基金表现。均为百分数，非账户收益。alert代表当前回撤触及个人关注线。',
        指标:facts,回撤提醒百分数:item.limit,历史:previous(item)});
      if(market!==current()||!fresh(f,current()))throw Error('生成期间净值已更新或过期，请重新分析。');
      item.reports.push({id:randomUUID(),created:new Date().toISOString(),model,goal:input.goal,
        status:item.status,profile:person,guard,limit:item.limit,facts,plan,feedback:[]});
    }else throw Error('不支持的操作。');
  }
  if(saving||revision!==book.revision)throw Error('已有新记录，请刷新后重试。');
  saving=true;
  try{
    const updated={revision:revision+1,items:{...book.items,[code]:next}};
    await saveData('journal',updated);
    book=updated;
    return book;
  }finally{saving=false;}
}
