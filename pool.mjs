import {readdir} from 'node:fs/promises';
import {supported,possibleAtFees} from './research/value.mjs';

export function candidates(market,options,cached=new Set()){
 const {horizon,buy,sell}=options;
 if(![10,60].includes(horizon)||![buy,sell].every(x=>Number.isFinite(x)&&x>=0&&x<100))
  throw Error('请核对期限和模拟费率。');
 const fees=new Map(),list=[],seen=new Set();
 let covered=0;
 for(const f of market.funds){
  if(f.date!==market.date||!supported(f,horizon))continue;
  covered++;
  const key=f.type+f.share;
  if(!fees.has(key))fees.set(key,possibleAtFees(f,options));
  if(!fees.get(key))continue;
  const [,one,three,six,year]=f.returns;
  // Snapshot horizons only affect queue order, never the buy decision.
  const priority=Number(one>0)+Number(three>0)+Number(year!=null)+Number(six>0);
  const movement=Math.abs(one??100)+Math.abs(three??100)/3;
  list.push({f,priority,movement});
 }
 list.sort((a,b)=>b.priority-a.priority||a.movement-b.movement||a.f.code.localeCompare(b.f.code));
 const known=[],buckets=new Map(),similar=[];
 for(const {f} of list){
  if(cached.has(f.code)){known.push(f.code);continue;}
  const family=f.name.replace(/[AC](类|份额)?$/i,'');
  if(seen.has(family)){similar.push(f.code);continue;}
  seen.add(family);
  if(!buckets.has(f.type))buckets.set(f.type,[]);
  buckets.get(f.type).push(f.code);
 }
 const interleaved=[];
 for(let i=0;i<Math.max(0,...Array.from(buckets.values(),a=>a.length));i++)
  for(const a of buckets.values())if(a[i])interleaved.push(a[i]);
 return {covered,codes:[...known,...interleaved,...similar],cached:known.length};
}

export async function pool(market,options){
 if(!market||options.fetched!==market.fetched||Date.now()-Date.parse(market.fetched)>=86400000||
   Date.now()-Date.parse(market.date)>=4*86400000)throw Error('快照已变化或过期，请更新净值。');
 const files=await readdir(new URL('./data/',import.meta.url));
 return candidates(market,options,new Set(files.filter(x=>/^\d{6}\.gz$/.test(x)).map(x=>x.slice(0,6))));
}
