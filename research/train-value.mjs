import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {prepareSeries,signals,mean} from './model.mjs';
import {future,predict,weekday} from './short.mjs';
import assert from 'node:assert/strict';
const url=p=>new URL(p,import.meta.url),json=async p=>JSON.parse(await readFile(url(p)));
const original=await json('short-models.json');
const data=[],counts=new Map();
for(const folder of ['','mixed/','transfer/','extra/']){
 const list=await json(folder+'universe.json');
 for(const f of list){
  const {code,end,series}=JSON.parse(gunzipSync(await readFile(url(folder+'series/'+f.code+'.gz'))));
  assert(code===f.code&&end===original.through&&series.every(([d,n,r],i)=>d<=end&&(!i||series[i-1][0]<d)&&n>0&&Number.isFinite(r)));
  if(!folder)for(const [day] of series)counts.set(day,(counts.get(day)||0)+1);
  data.push({...f,series,folder,type:f.type||original.groups[folder?1:0].type,
    part:f.part||(folder==='transfer/'?'prior':'fit')});
 }
}
assert.equal(new Set(data.map(f=>f.code)).size,data.length);
const cal=[...counts.keys()].filter(d=>weekday(d)&&counts.get(d)>101).sort();
const pack={version:'value-10-v1',source:original.version,through:original.through,total:data.length,
 records:data.reduce((n,f)=>n+f.series.length,0),groups:{}};
const ledger=['type,part,code,signal,entry,exit,band,return_pct,drawdown_pct'];
function interval(rows){
 const grouped=new Map();
 for(const r of rows){
  if(!grouped.has(r.day))grouped.set(r.day,[0,0]);
  const pair=grouped.get(r.day);pair[0]+=r.gain;pair[1]++;
 }
 const dates=[...grouped.keys()].sort().map(day=>grouped.get(day));
 let seed=7919;
 const estimates=Array.from({length:2000},()=>{
  let sum=0,n=0;
  for(let i=0;i<dates.length;i+=3){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const start=Math.floor(seed/4294967296*dates.length);
   for(let j=0;j<3&&i+j<dates.length;j++){
    const [v,size]=dates[(start+j)%dates.length];sum+=v;n+=size;
   }
  }
  return sum/n;
 }).sort((a,b)=>a-b);
 return [estimates[49],estimates[1949]];
}
function stats(rows){
 assert(rows.length>=100);
 const hist=new Map();
 for(const r of rows){
  const v=Math.round(r.gain*1000);
  hist.set(v,(hist.get(v)||0)+1);
 }
 return {n:rows.length,dates:new Set(rows.map(r=>r.day)).size,
  positive:mean(rows.map(r=>+(r.gain>0))),ev:mean(rows.map(r=>r.gain)),
  risk:mean(rows.map(r=>+(r.dd<=-5))),ci:interval(rows),hist:[...hist].sort((a,b)=>a[0]-b[0])};
}
for(const group of original.groups){
 const model=group.models.find(m=>m.id==='risk'&&m.passed);
 const funds=data.filter(f=>f.type===group.type);
 const sets={fit:[],review:[],test:[],prior:[]};
 for(const f of funds){
  const path=prepareSeries(f.series,cal);
  for(const part of f.part==='fit'?['fit','review']:[f.part]){
   const train=part==='fit';
   for(let i=cal.findIndex(d=>d>=(train?'2019':'2025'));i+11<cal.length&&(!train||cal[i+11]<'2025');i+=10){
    const x=signals(path,i),out=future(path,i);
    if(!x||!out)continue;
    const p=predict(model,x),band=model.bands.edges.filter(v=>p>=v).length;
    const r={day:cal[i],band,gain:Math.round(out.gain*100000)/1000,dd:out.dd*100};
    sets[part].push(r);
    ledger.push([group.type,part,f.code,r.day,cal[i+1],cal[i+11],band,r.gain,r.dd].join(','));
   }
  }
 }
 const bands=[0,1,2].map(b=>stats(sets.fit.filter(r=>r.band===b)));
 const base=stats(sets.fit);
 const tests={};
 for(const part of ['review','test','prior']){
  const rows=sets[part];
  tests[part]={count:rows.length,dates:new Set(rows.map(r=>r.day)).size,
   bins:[0,1,2].map(b=>stats(rows.filter(r=>r.band===b)))};
  for(const [key,target] of Object.entries({positive:r=>+(r.gain>0),ev:r=>r.gain,risk:r=>+(r.dd<=-5)})){
   const losses=rows.map(r=>({day:r.day,gain:(base[key]-target(r))**2-(bands[r.band][key]-target(r))**2}));
   const baseline=mean(rows.map(r=>(base[key]-target(r))**2));
   const ci=interval(losses);
   const yearly=['2025','2026'].map(y=>mean(losses.filter(r=>r.day.startsWith(y)).map(r=>r.gain)));
   tests[part][key]={baseline,skill:mean(losses.map(r=>r.gain))/baseline,ci,yearly,passed:ci[0]>0&&yearly.every(v=>v>0)};
  }
  console.log(group.type,part,rows.length,...['positive','ev','risk'].map(k=>[k,(100*tests[part][k].skill).toFixed(2),tests[part][k].passed]));
 }
 const valid=Object.fromEntries(['positive','ev','risk'].map(k=>[k,Object.values(tests).every(t=>t[k].passed)]));
 pack.groups[group.type]={bands,tests,valid,train:base.n,counts:Object.fromEntries(['fit','test','prior'].map(p=>[p,funds.filter(f=>f.part===p).length]))};
}
console.log(pack.total,pack.records,ledger.length-1);
await writeFile(url('value-model.json'),JSON.stringify(pack));
await writeFile(url('value-ledger.csv.gz'),gzipSync('\uFEFF'+ledger.join('\r\n')));
