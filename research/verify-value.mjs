import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {scenario,profile} from './value.mjs';
import {settle,evaluateFund} from './short.mjs';
const read=p=>readFile(new URL(p,import.meta.url));
const pack=JSON.parse(await read('value-model.json'));
const orig=JSON.parse(await read('short-models.json'));
const rows=gunzipSync(await read('value-ledger.csv.gz')).toString().trim().split('\r\n').slice(1);
const byBand=new Map(),funds=new Map(),seen=new Set();
for(const line of rows){
 const [type,part,code,date,entry,exit,b,r,d]=line.split(',');
 const band=+b;
 assert(date<entry&&entry<exit&&exit<=pack.through);
 assert(part==='fit'?exit<'2025':date>='2025');
 assert(!seen.has(code+date));seen.add(code+date);
 const k=[type,part,b].join('/');
 if(!byBand.has(k))byBand.set(k,[]);
 byBand.get(k).push([+r,+d,date]);
 if(funds.has(code)){assert(part==='review'&&funds.get(code)==='fit'||funds.get(code)===part);continue;}
 funds.set(code,part);
 const folder=part==='prior'?'transfer/':part==='test'?'extra/':type==='混合型-偏股'?'mixed/':'';
 const {series,name}=JSON.parse(gunzipSync(await read(folder+'series/'+code+'.gz').catch(()=>read('extra/series/'+code+'.gz'))));
 const points=series.filter(p=>p[0]<=date);
 const f={type,code,date,name,share:part==='prior'&&type==='指数型-股票'?'C':'A',nav:points.at(-1)[1]};
 const short=evaluateFund(f,points,orig);
 assert.equal(short.band,band,code);
 const replay=settle(series,{facts:{short,date}});
 assert.equal(replay.entry,entry);assert.equal(replay.exit,exit);
 assert(Math.abs(replay.gain-r)<=.005001&&Math.abs(replay.dd-d)<=.005001);
 // Replay this historical experiment against its own bands, not the new entry model.
 const p={status:'未持有',liquidity:'短期用钱',buy:0,sell:null,code,date,nav:f.nav,horizon:10};
 assert.equal(profile(p,f).sell,null);
 assert.equal(profile({...p,sell:0},f).sell,0);
 assert.equal(scenario(pack.groups[type].bands[band],1).n,pack.groups[type].bands[band].n);
 for(const invalid of [{status:'仅观察'},{liquidity:''},{buy:-1},{sell:100},{code:'bad'},{nav:0},{date:''},{buy:1,status:'已持有'}])
  assert.throws(()=>profile({...p,...invalid},f));
}
assert.equal(funds.size,pack.total);
for(const [k,values] of byBand){
 const [type,part,b]=k.split('/'),g=pack.groups[type];
 const bin=part==='fit'?g.bands[b]:g.tests[part].bins[b];
 assert.equal(bin.dates,new Set(values.map(x=>x[2])).size);
 assert.equal(bin.n,values.length);
 assert.equal(bin.risk,values.filter(x=>x[1]<=-5).length/values.length);
 for(const mult of [1,.995/1.0015,.985]){
  const s=scenario(bin,mult),net=values.map(([r])=>(r+100)*mult-100);
  assert.equal(s.win,net.filter(x=>x>1e-9).length);
  assert.equal(s.loss,net.filter(x=>x< -1e-9).length);
  assert(Math.abs(s.ev-net.reduce((a,b)=>a+b,0)/net.length)<.000501);
  assert(Math.abs(s.ev-(s.win*s.avgWin+s.loss*s.avgLoss)/s.n)<.001001);
 }
}
console.log({rows:rows.length,funds:funds.size,bins:byBand.size,feeScenarios:byBand.size*3});
