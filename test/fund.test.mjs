import test from 'node:test';
import assert from 'node:assert/strict';
import {validate,defaultRule} from '../ui/core.mjs';
import {profile,estimate,guidance,scenario} from '../research/value.mjs';
import {settle} from '../research/short.mjs';
import {supplement} from '../market.mjs';
import {decision} from '../ui/value.mjs';

const fund={code:'000000',date:'2025-01-03',nav:1.01,returns:[1]};
const state={code:fund.code,date:fund.date,nav:fund.nav,status:'已持有',liquidity:'暂不确定',buy:0,sell:null,horizon:10,additional:false};

test('筛选权重必须合计为 100',()=>{
  assert.deepEqual(validate(defaultRule),defaultRule);
  assert.throws(()=>validate({...defaultRule,weights:[50,0,0,0]}));
});

test('拒绝未确认状态、过期净值和重复申购费',()=>{
  assert.deepEqual(profile(state,fund),state);
  for(const changes of [{status:'仅观察'},{nav:1},{buy:0.1},{sell:-1},{liquidity:''}])
    assert.throws(()=>profile({...state,...changes},fund));
});

test('盈利频率高仍可能是负期望，费用会进一步降低收益',()=>{
  const sample={hist:[[-6000,40],[3000,60]],n:100,dates:30,risk:0.3,ci:[-1,1]};
  const gross=scenario(sample,1);
  assert.equal(gross.positive,60);
  assert.equal(gross.ev,-0.6);
  assert(scenario(sample,0.995/1.0015).ev<gross.ev);
  assert.throws(()=>scenario({...sample,dates:4},1));
});

test('只补齐能同时核对相邻两天净值和涨幅的记录',()=>{
  const past=[['2025-01-02',1,0]];
  const rows=[{FSRQ:fund.date,DWJZ:fund.nav,JZZZL:1},{FSRQ:past[0][0],DWJZ:1}];
  assert.deepEqual(supplement(past,fund,rows).at(-1),[fund.date,1.01,1]);
  assert.throws(()=>supplement(past,fund,[rows[0],{...rows[1],DWJZ:2}]));
  assert.throws(()=>supplement(past,fund,[{...rows[0],JZZZL:2},rows[1]]));
});

test('没有分档时不编造概率，状态不同给出不同选项',()=>{
  const value=estimate([],fund,state);
  assert(value.unavailable);
  for(const status of ['未持有','已持有','定投中']){
    const p={...state,status};
    const d=decision(p,value,'较高',true);
    assert(guidance(p,{value,short:{level:'较高'},alert:true}).allowed.includes(d.action));
    assert.match(d.action,{'未持有':/^不买入$/,'已持有':/加仓/,'定投中':/定投/}[status]);
  }
});

test('复盘以下一净值为起点，第 11 个后续净值才到期',()=>{
  const dates=['02','03','06','07','08','09','10','13','14','15','16','17'];
  const points=dates.map((d,i)=>['2025-01-'+d,i<3?1:0.94,i===3?-6:0]);
  const report={facts:{date:points[0][0],short:{level:'中等'}}};
  assert.equal(settle(points.slice(0,-1),report).remaining,1);
  const r=settle(points,report);
  assert.equal(r.entry,points[1][0]);
  assert.equal(r.occurred,true);
  assert.equal(r.dd,-6);
});
