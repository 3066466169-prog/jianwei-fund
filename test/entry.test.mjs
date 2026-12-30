import test from 'node:test';
import assert from 'node:assert/strict';
import {estimate,profile,guidance} from '../research/value.mjs';
import {settle} from '../research/short.mjs';
import {decision} from '../ui/value.mjs';
import {scanEntry} from '../tracking.mjs';

const days=[];
for(let d=Date.parse('2024-01-02');days.length<370;d+=86400000){
 const dt=new Date(d);
 if(dt.getUTCDay()%6)days.push([dt.toISOString().slice(0,10),1.001**days.length,.1]);
}
const pts=days.slice(0,300);
const fund={code:'000000',type:'股票型',share:'A',name:'合成样本',nav:pts.at(-1)[1],date:pts.at(-1)[0]};
const state={status:'未持有',liquidity:'可继续观察',code:fund.code,nav:fund.nav,date:fund.date,horizon:60,buy:.15,sell:.5};
function check(changes={},overrides={},points=pts){
 const p=profile({...state,...changes},fund);
 const value=estimate(points,fund,p);
 const facts={short:{level:'较低'},alert:false,value,...overrides};
 const result=guidance(p,facts);
 assert.deepEqual(result.allowed,[result.decision.action]);
 assert.deepEqual(result.decision,decision(p,value,facts.short.level,facts.alert));
 return result.decision.action;
}
test('满足条件时本地和 Agent 都允许买入，包括新增份额',()=>{
 assert.equal(check(),'买入');assert.equal(check({status:'已持有',additional:true}),'买入');
});
test('费用、资金、风险和数据不满足时明确不买入',()=>{
 for(const opt of [{sell:3},{buy:null},{sell:null},{liquidity:'短期用钱'},{liquidity:'暂不确定'}])
  assert.equal(check(opt),'不买入');
 for(const opt of [{alert:true},{short:{level:'较高'}},{short:{}}])assert.equal(check({},opt),'不买入');
 assert.equal(check({}, {},pts.slice(-100)),'不买入');
 assert.equal(check({}, {},pts.map(([d,n])=>[d,n,-0.1])),'不买入');
});
test('不同期限和费率改变实际判断',()=>{
 assert.equal(check({horizon:10,sell:1}),'不买入');
 assert.equal(check({horizon:10,sell:.75}),'买入');
 assert.throws(()=>check({horizon:15}));
 assert.throws(()=>check({status:'已持有',buy:1}));
});
test('收益到期复盘支持 60 期和旧版 10 期',()=>{
 const report={profile:state,facts:{date:fund.date,value:{net:true,signal:true}}};
 assert.equal(settle(pts,report).remaining,61);
 assert.equal(settle(days.slice(0,360),report).remaining,1);
 const r=settle(days,report);
 assert.equal(r.entry,days[300][0]);assert.equal(r.exit,days[360][0]);
 assert.equal(r.net,+(((1.001**60)*.995/1.0015-1)*100).toFixed(2));
 assert.equal(settle(days,{facts:{short:{level:'较低'},date:fund.date}}).exit,days[310][0]);
});
test('批量扫描拒绝旧数据',async()=>{
 await assert.rejects(scanEntry({code:fund.code,profile:state},{funds:[fund],date:fund.date,fetched:'2000-01-01'}),/更新/);
});
