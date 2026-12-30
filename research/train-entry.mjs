import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {prepareSeries} from './model.mjs';
import {weekday} from './short.mjs';
import {excluded,feature,cell,horizons,outcome} from './entry-features.mjs';
import {stats} from './entry-stats.mjs';
const url=p=>new URL(p,import.meta.url);
const through='2026-12-24',funds=[],count=new Map();
const folders=['','mixed/','extra/','transfer/','equity/'];
for(const folder of folders){
 const list=JSON.parse(await readFile(url(folder+'universe.json')));
 for(const item of list){
  const {code,end,series}=JSON.parse(gunzipSync(await readFile(url(folder+'series/'+item.code+'.gz'))));
  assert(code===item.code&&end===through&&series.every(([day,n,r],i)=>day<=through&&(!i||series[i-1][0]<day)&&n>0&&Number.isFinite(r)));
  if(!folder)for(const [day]of series)count.set(day,(count.get(day)||0)+1);
  const type=item.type||(folder?'混合型-偏股':'指数型-股票');
  if(excluded.test(item.name))continue;
  const part=item.part||(folder==='transfer/'?'test':'fit');
  funds.push({code,type,part,share:item.share||'A',series});
 }
}
assert.equal(new Set(funds.map(f=>f.code)).size,funds.length);
const cal=[...count.keys()].filter(d=>weekday(d)&&count.get(d)>101).sort();
const pack={version:'entry-1',through,total:funds.length,records:funds.reduce((n,f)=>n+f.series.length,0),groups:{}};
const ledger=['type,part,share,code,horizon,date,start,end,r20,r60,vol,draw,bin,gain,dd'];
for(const type of new Set(funds.map(f=>f.type))){
 const pool=funds.filter(f=>f.type===type);
 const rows=[];
 for(const f of pool){
  const path=prepareSeries(f.series,cal);
  for(const h of horizons){
   for(let i=cal.findIndex(day=>day>=(f.part==='fit'?'2019':'2025'));i+1+h<cal.length;i+=5){
    if(f.part==='fit'&&cal[i+1+h]>='2025')break;
    const x=feature(path,i),result=outcome(path,i,h);
    if(!x||!result)continue;
    rows.push({code:f.code,share:f.share,part:f.part,day:cal[i],start:cal[i+1],end:cal[i+1+h],h,...x,...result});
   }
  }
 }
 const vols=rows.filter(r=>r.part==='fit'&&r.h===60).map(r=>r.vol).sort((a,b)=>a-b);
 const cut=vols[Math.floor(vols.length/2)];
 const g=pack.groups[type]={cut,fitCount:pool.filter(f=>f.part==='fit').length,testCount:pool.filter(f=>f.part==='test').length};
 for(const r of rows){
  r.bin=cell(r,cut);
  ledger.push([type,r.part,r.share,r.code,r.h,r.day,r.start,r.end,r.r20,r.r60,r.vol,r.draw,r.bin,r.gain,r.dd].join(','));
 }
 for(const h of horizons){
  g[h]={};
  for(const part of ['fit','A','C']){
   const samples=rows.filter(r=>r.h===h&&(part==='fit'?r.part==='fit':r.part==='test'&&r.share===part));
   if(!samples.length)continue;
   g[h][part]=[0,1,2,3].map(b=>{
    const matched=samples.filter(r=>r.bin===b);
    if(matched.length<100||new Set(matched.map(r=>r.day)).size<12)return null;
    const s=stats(matched,Math.ceil(h/5)*2);
    return {...s,funds:new Set(matched.map(r=>r.code)).size};
   });
   console.log(type,h,part,g[h][part].map(s=>s?[s.n,+(s.positive*100).toFixed(1),+s.ev.toFixed(2)]:null));
  }
 }
}
console.log(pack.total,pack.records,ledger.length-1);
await writeFile(url('entry-ledger.csv.gz'),gzipSync(ledger.join('\n')));
await writeFile(url('entry-model.json'),JSON.stringify(pack));
