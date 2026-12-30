import {createReadStream} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {createGunzip,gunzipSync} from 'node:zlib';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {liveFeature,cell} from './entry-features.mjs';
import {settle} from './short.mjs';
const url=p=>new URL(p,import.meta.url);
const pack=JSON.parse(await readFile(url('entry-model.json')));
const byCode=new Map(),samples=new Map(),replays=new Set();
for(const folder of ['','mixed/','extra/','transfer/','equity/']){
 for(const {code} of JSON.parse(await readFile(url(folder+'universe.json')))){
  byCode.set(code,folder);
 }
}
let n=0;
for await(const line of createInterface({input:createReadStream(url('entry-ledger.csv.gz')).pipe(createGunzip())})){
 if(line.startsWith('type,'))continue;
 const [type,part,share,code,h,date,start,end,r20,r60,vol,draw,bin,gain,dd]=line.split(',');
 assert(date<start&&start<end&&end<=pack.through&&(part==='fit'?end<'2025':date>='2025'));
 const g=pack.groups[type],k=[type,part==='fit'?part:share,h,bin].join('/');
 if(!samples.has(k))samples.set(k,{n:0,sum:0,win:0,dd:0});
 const s=samples.get(k);
 s.n++;s.sum+=+gain;s.win+=+(gain>0);s.dd+=+(dd<=-5);n++;
 if(replays.has(code+h))continue;
 replays.add(code+h);
 const {series}=JSON.parse(gunzipSync(await readFile(url(byCode.get(code)+'series/'+code+'.gz'))));
 const pts=series.filter(p=>p[0]<=date);
 const x=liveFeature({date,nav:pts.at(-1)[1]},pts);
 assert(x&&x.r20===+r20&&x.r60===+r60&&Math.abs(x.vol-vol)<1e-6&&cell(x,g.cut)===+bin,code+' '+date);
 const r=settle(series,{facts:{date,value:{signal:x}},profile:{horizon:+h}});
 assert.equal(r.entry,start);assert.equal(r.exit,end);
 assert(Math.abs(r.gain-gain)<.00501&&Math.abs(r.dd-dd)<.00501);
}
for(const [k,s]of samples){
 const [type,part,h,b]=k.split('/'),m=pack.groups[type][h][part][b];
 assert.equal(s.n,m.n);assert.equal(s.win/s.n,m.positive);assert.equal(s.dd/s.n,m.risk);
 assert(Math.abs(s.sum/s.n-m.ev)<1e-8);
}
assert.equal(replays.size,pack.total*2);
console.log({n,bins:samples.size,replays:replays.size});
