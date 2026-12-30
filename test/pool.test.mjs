import test from 'node:test';
import assert from 'node:assert/strict';
import {candidates,pool} from '../pool.mjs';
import {estimate,guidance} from '../research/value.mjs';
const options={horizon:60,buy:.15,sell:.5};
const sample=(i,extras={})=>({code:String(i).padStart(6,'0'),name:'样本'+i+'A',share:'A',type:'股票型',
 date:'2026-12-30',returns:[0,1,2,3,4,5],...extras});
const market={date:'2026-12-30',funds:Array.from({length:80},(_,i)=>sample(i))};
test('跨页保留候选，缓存只调整顺序，不用排行替代买入判断',()=>{
 const mixed={...market,funds:[...market.funds,sample(80,{returns:[1,-1,-1,null,null,null]}),
  sample(81,{type:'债券型-长债'}),sample(82,{date:'2026-12-29'}),sample(83,{name:'样本持有A'})]};
 const {codes,cached}=candidates(mixed,options,new Set(['000065','000081']));
 assert.equal(codes.length,81);assert.equal(cached,1);assert.equal(codes[0],'000065');
 assert.equal(new Set(codes).size,81);assert.ok(codes.includes('000080'));
});
test('不丢失同基金不同份额，申赎费用和期限都参与判断',()=>{
 const funds=[sample(1,{type:'指数型-股票'}),sample(2,{type:'指数型-股票',name:'样本1C',share:'C'}),sample(3)];
 const pick=opt=>candidates({...market,funds},opt).codes;
 assert.equal(pick(options).length,3);
 assert.deepEqual(pick({...options,horizon:10,sell:.75}),['000003']);
 assert.deepEqual(pick({...options,sell:5}),[]);
 assert.throws(()=>pick({...options,buy:null}));
});
test('过期和已变更快照不能继续生成名单',async()=>{
 await assert.rejects(pool({...market,fetched:'2020-01-01'},{...options,fetched:'2020-01-01'}),/过期/);
 await assert.rejects(pool({...market,fetched:new Date().toISOString()},{...options,fetched:'old'}),/变化/);
});
test('与单只判断的收益门槛一致',()=>{
 const pts=[];
 for(let t=Date.parse('2025-01-01');pts.length<160;t+=86400000){
  const d=new Date(t);
  if(d.getUTCDay()%6)pts.push([d.toISOString().slice(0,10),1.001**pts.length,.1]);
 }
 const [date,nav]=pts.at(-1);
 for(const [type,share] of [['股票型','A'],['指数型-股票','A'],['指数型-股票','C'],['混合型-偏股','A']]){
  const f=sample(1,{type,share,date,nav});
  for(const horizon of [10,60])for(const sell of [0,.5,.75,1,3]){
   const p={...options,horizon,sell,status:'未持有',liquidity:'可继续观察'};
   const value=estimate(pts,f,p);
   const hit=guidance(p,{value,short:{level:'较低'},alert:false}).decision.action==='买入';
   assert.equal(candidates({date,funds:[f]},p).codes.length,Number(hit));
  }
 }
});
