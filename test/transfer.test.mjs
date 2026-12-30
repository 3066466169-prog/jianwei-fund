import test from 'node:test';
import assert from 'node:assert/strict';
import {scanProfile,scanContext,exampleFees,validScan,changedTerms,confirmPlan} from '../ui/value.mjs';
const f={code:'000000',date:'2026-12-30',nav:1.51};
function context(horizon,options=exampleFees(horizon)){
 return scanContext(scanProfile(f,{horizon,...options}),{limit:10,decision:{action:'买入'}});
}
test('模拟费率、自定义费率及零费率按原始精度传递，换基金或净值失效',()=>{
 for(const ctx of [context(10),context(60),context(60,{buy:0,sell:.1234})]){
  assert.ok(validScan(ctx,f));
  for(const override of [{code:'000001'},{date:'2026-12-31'},{nav:1.52}])
   assert.equal(validScan(ctx,{...f,...override}),false);
  assert.deepEqual(changedTerms(ctx,ctx.profile,10),[]);
  assert.equal(changedTerms(ctx,{...ctx.profile,liquidity:'短期用钱',sell:null},5).length,3);
 }
 assert.equal(exampleFees(10).sell,.75);
 assert.equal(exampleFees(60).sell,.5);
});
function form(scan,action='买入'){
 const elements={},calls=[];
 const $=id=>elements[id]??={value:'',get valueAsNumber(){return Number(this.value);},validity:{valid:true},isConnected:true,close(){}};
 const post=async(path,{profile})=>{
  assert.equal(path,'preview');calls.push(profile);
  return {guard:{decision:{action,why:'测试原因',next:'测试条件'}},value:{unavailable:'测试'}};
 };
 confirmPlan({$,html:String,post,show:()=>{},entry:{...f,name:'测试',status:'未持有',limit:10},f,scan,revision:1,submit:p=>calls.push(p)});
 return {$,calls};
}
test('候选复核只沿用期限和费率，须确认状态和资金安排，提交与预览一致',async()=>{
 for(const ctx of [context(10),context(60),context(60,{buy:0,sell:0})]){
  const {$,calls}=form(ctx);
  assert.equal($('vSend').disabled,true);
  $('vStatus').value='未持有';await $('vStatus').oninput();
  assert.equal(calls.length,0);
  $('vNeed').value='可继续观察';await $('vNeed').oninput();
  assert.deepEqual(calls[0],ctx.profile);
  assert.equal($('vSend').disabled,false);
  $('vSend').onclick();assert.deepEqual(calls[1],ctx.profile);
 }
});
test('同条件冲突拦截，改动解释，恢复筛选保留资金安排',async()=>{
 const ctx=context(60),{$,calls}=form(ctx,'不买入');
 $('vStatus').value='未持有';$('vNeed').value='可继续观察';await $('vNeed').oninput();
 assert.ok($('vSend').disabled);
 assert.match($('vPreview').textContent,/停止提交/);
 $('vSell').value='1';await $('vSell').oninput();
 assert.match($('vPreview').innerHTML,/赎回费从0.5%改为1%/);
 $('vNeed').value='短期用钱';$('restoreTerms').onclick();
 assert.equal(calls.at(-1).sell,.5);assert.equal(calls.at(-1).liquidity,'短期用钱');
});
