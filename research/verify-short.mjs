import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {evaluateFund,settle,weekday} from './short.mjs';

const read=name=>readFile(new URL(name,import.meta.url));
const pack=JSON.parse(await read('short-models.json'));
const ledger=gunzipSync(await read('short-results.csv.gz')).toString().trim().split('\r\n').slice(1);
const stats=new Map();
const funds=new Set();
let replayed=0;
for(const line of ledger){
  const [type,split,id,code,signal,entry,exit,p,y,baseline,ret,dd]=line.split(',');
  const group=pack.groups.find(g=>g.type===type);
  const model=group.models.find(m=>m.id===id);
  assert(signal<entry && entry<exit && signal>='2025-01-01' && exit<=pack.through);
  assert(+p>=0 && +p<=1 && +baseline===model.base);
  assert.equal(+y,Number(id==='risk'?+dd<=-5:+ret>0));
  const key=[type,split,id].join('/');
  if(!stats.has(key))stats.set(key,{n:0,error:0,bins:[0,0,0]});
  const s=stats.get(key);
  s.n++;s.error+=(p-y)**2;
  if(id!=='risk')continue;
  const band=model.bands.edges.filter(v=>+p>=v).length;
  s.bins[band]++;
  if(funds.has(code))continue;
  funds.add(code);
  const folder=split==='transfer'?'transfer/':type==='混合型-偏股'?'mixed/':'';
  const fund=JSON.parse(gunzipSync(await read(folder+'series/'+code+'.gz')));
  const points=fund.series.filter(row=>row[0]<=signal);
  const f={type,name:fund.name,date:signal,nav:points.at(-1)[1],share:split==='transfer'?group.checkShare:'A'};
  const short=evaluateFund(f,points,pack);
  assert.equal(short.band,band,code+' band mismatch');
  const report={facts:{date:signal,short}};
  assert.equal(settle(points,report).remaining,11);
  const before=fund.series.filter(row=>row[0]<exit);
  assert.equal(settle(before,report).remaining,1);
  const outcome=settle(fund.series,report);
  assert.equal(outcome.entry,entry);
  assert.equal(outcome.exit,exit);
  assert.equal(outcome.occurred,Boolean(+y));
  assert(Math.abs(outcome.gain-ret)<0.00501);
  assert(Math.abs(outcome.dd-dd)<0.00501);
  assert(evaluateFund({...f,nav:f.nav+1},points,pack).unavailable);
  assert(evaluateFund({...f,type:'债券型'},points,pack).unavailable);
  assert(evaluateFund(f,points.slice(-200),pack).unavailable);
  assert.equal(settle(points,{facts:{date:signal}}),null);
  replayed++;
}
for(const g of pack.groups){
  for(const model of g.models){
    for(const split of ['review','transfer']){
      const s=stats.get([g.type,split,model.id].join('/'));
      assert.equal(s.n,model[split].rows);
      assert(Math.abs(s.error/s.n-model[split].brier)<1e-12);
      if(model.bands)assert.deepEqual(s.bins,model.bands[split].bins.map(b=>b.n));
    }
  }
}
assert.equal(replayed,pack.total);
console.log('Verified',ledger.length,'predictions. Replayed one forward window per fund:',replayed);
