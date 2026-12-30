import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';

const folder = new URL('./data/', import.meta.url);
const source = 'https://fund.eastmoney.com/';
const day = 86400000;
const cnDate = ms => new Date(ms + 8*3600000).toISOString().slice(0,10);
const number = value => value == null || String(value).trim()==='' || !Number.isFinite(+value) ? null : +value;
const validDate = value => /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);

async function download(path) {
  const response = await fetch(source+path, {
    headers:{referer:source+'data/fundranking.html'},
    redirect:'error',signal:AbortSignal.timeout(30000)
  });
  if (!response.ok) throw Error('数据源暂时不可用，请稍后重试。');
  const text = await response.text();
  if (text.length > 15000000 || text.includes('\uFFFD')) throw Error('数据源格式异常');
  return text;
}

export async function saveData(key, object) {
  await mkdir(folder,{recursive:true});
  const temp = new URL(randomUUID()+'.tmp',folder);
  const compressed = gzipSync(JSON.stringify(object));
  await writeFile(temp,compressed);
  await rename(temp,new URL(key+'.gz',folder));
}
export async function readData(key) {
  try {
    return JSON.parse(gunzipSync(await readFile(new URL(key+'.gz',folder))));
  } catch (e) {
    if (e.code==='ENOENT') return null;
    throw Error('本地缓存读取失败，请更新数据。');
  }
}

function category(type) {
  if (type==='指数型-股票') return '股票指数';
  if (type==='股票型') return '股票型';
  if (type.startsWith('混合型-')) return '混合型';
  if (type.startsWith('债券型-') || type==='指数型-固收') return '债券型';
  return '';
}

// Parse the provider's data literals only. Never execute downloaded JavaScript.
export function parseSnapshot(catalog, ranks, now=Date.now()) {
  const list = JSON.parse(catalog.slice(catalog.indexOf('['),catalog.lastIndexOf(']')+1));
  const types = new Map(list.map(row=>[row[0],row[3]]));
  const rows = JSON.parse(ranks.match(/datas:\s*(\[[\s\S]+?\])\s*,\s*allRecords/)?.[1] || '[]');
  const total = Number(ranks.match(/allRecords:\s*(\d+)/)?.[1]);
  if (!total || rows.length!==total || total<5000) throw Error('排行数据不完整，保留原快照。');
  const funds = [];
  const counts = new Map();
  const seen = new Set();
  for (const row of rows) {
    const fields = row.split(',');
    const [code,name,abbr,date] = fields;
    const type = types.get(code) || '';
    const group = category(type);
    if (!group || !/^\d{6}$/.test(code) || !name || !validDate(date) || date>cnDate(now)) continue;
    if (/后端|养老金|养老目标|QDII|REIT|美元|港币|人民币[对份]|北交所主题基金专用/i.test(name)) continue;
    if (/ETF/i.test(name) && !/联接|连接/.test(name)) continue;
    if (/^(50|51|52|56|58|15|16|18)/.test(code) && !/联接|连接/.test(name)) continue;
    const nav = number(fields[4]);
    const values = [6,8,9,10,11,13].map(index=>number(fields[index]));
    if (nav<=0 || values.some(v=>v!=null && v < -100) || seen.has(code)) continue;
    seen.add(code);
    const share = name.match(/([AC])(?:类|份额)?$/i)?.[1]?.toUpperCase()||'其他';
    funds.push({code,name,abbr,date,type,group,share,nav,returns:values,
      since:validDate(fields[16])?fields[16]:null});
    counts.set(date,(counts.get(date)||0)+1);
  }
  const [date,n] = [...counts].sort((a,b)=>b[1]-a[1]||b[0].localeCompare(a[0]))[0] || [];
  if (funds.length<5000 || n<funds.length*0.4 || Date.parse(date)<now-16*day)
    throw Error('可比基金数量不足或净值过旧，保留原快照。');
  return {date,fetched:new Date(now).toISOString(),funds};
}

export async function refresh(previous) {
  const query = new URLSearchParams({op:'ph',dt:'kf',ft:'all',rs:'',gs:'0',sc:'zzf',st:'desc',
    sd:cnDate(Date.now()-365*day),ed:cnDate(Date.now()),qdii:'',tabSubtype:',,,,',pi:'1',pn:'30000',dx:'1'});
  const [catalog,ranks] = await Promise.all([download('js/fundcode_search.js'),download('data/rankhandler.aspx?'+query)]);
  const next = parseSnapshot(catalog,ranks);
  if (previous && (next.date<previous.date || next.funds.length<0.85*previous.funds.length))
    throw Error('净值日回退或基金数量异常，保留原快照。');
  await saveData('market',next);
  return next;
}

function readTrend(text, fund) {
  if (text.match(/fS_code\s*=\s*"(\d+)"/)?.[1]!==fund.code) throw Error('基金代码校验失败');
  const values=JSON.parse(text.match(/Data_netWorthTrend\s*=\s*(\[[^\]]+\])/)?.[1]||'[]');
  const points = [];
  for (const item of values) {
    if (!Number.isFinite(item.x)) throw Error('净值时间无效');
    const date=cnDate(item.x);
    if (date>fund.date || Date.parse(date)<Date.parse(fund.date)-1100*day) continue;
    const rate=number(item.equityReturn), nav=number(item.y);
    const last=points.at(-1);
    if (nav<=0 || rate===null || rate<=-100 || (last && (date<=last[0] || Date.parse(date)-Date.parse(last[0])>16*day)))
      throw Error('历史净值不连续，暂不估算回撤。');
    points.push([date,nav,rate]);
  }
  if (points.length<2) throw Error('历史记录不足');
  return points;
}

const mismatch='历史净值与排行暂未对齐，请稍后刷新。';
function aligned(points,fund){
  const latest=points?.at(-1);
  return latest?.[0]===fund.date && Math.abs(latest[1]-fund.nav)<=0.00011;
}

export function parseTrend(text,fund){
  const points=readTrend(text,fund);
  if(!aligned(points,fund))throw Error(mismatch);
  return points;
}

// Only append a single published observation with a matching overlap on the prior date.
export function supplement(points,fund,rows){
  const last=points.at(-1);
  const [today,prior]=rows;
  const nav=number(today?.DWJZ),rate=number(today?.JZZZL),previous=number(prior?.DWJZ);
  if(!last || !today || !prior || prior.FSRQ!==last[0] || previous<=0 ||
    Math.abs(previous-last[1])>0.00011 || today.FSRQ!==fund.date || fund.date<=last[0] ||
    Date.parse(fund.date)-Date.parse(last[0])>16*day || nav<=0 || Math.abs(nav-fund.nav)>0.00011 ||
    rate===null || rate<=-100 || !Number.isFinite(fund.returns[0]) || Math.abs(rate-fund.returns[0])>0.00501)
    throw Error(mismatch);
  return [...points,[fund.date,nav,rate]];
}

async function latestPoints(fund){
  const points=readTrend(await download('pingzhongdata/'+fund.code+'.js'),fund);
  if(aligned(points,fund))return points;
  if(points.at(-1)[0]>=fund.date)throw Error(mismatch);
  const url=new URL('https://api.fund.eastmoney.com/f10/lsjz');
  url.search=new URLSearchParams({fundCode:fund.code,pageIndex:'1',pageSize:'5'});
  const res=await fetch(url,{headers:{referer:'https://fundf10.eastmoney.com/'},
    redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error(mismatch);
  const result=await res.json();
  return supplement(points,fund,result.Data?.LSJZList||[]);
}

const pending = new Map();
export async function history(fund,beforeDownload) {
  const key=fund.code;
  const current=pending.get(key);
  if(current){
    const result=await current;
    if(aligned(result,fund))return result;
    throw Error(mismatch);
  }
  const task = (async()=>{
    const saved=await readData(key).catch(()=>null);
    if (aligned(saved,fund)) return saved;
    if(beforeDownload)await beforeDownload();
    const points=await latestPoints(fund);
    await saveData(key,points);
    return points;
  })();
  pending.set(key,task);
  try { return await task; } finally { pending.delete(key); }
}
