import {mean} from './model.mjs';
import assert from 'node:assert/strict';
function interval(rows,span){
 const grouped=new Map();
 for(const r of rows){
  if(!grouped.has(r.day))grouped.set(r.day,[0,0]);
  const pair=grouped.get(r.day);pair[0]+=r.gain;pair[1]++;
 }
 const dates=[...grouped.keys()].sort().map(day=>grouped.get(day));
 let seed=7919;
 const estimates=Array.from({length:2000},()=>{
  let sum=0,n=0;
  for(let i=0;i<dates.length;i+=span){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const start=Math.floor(seed/4294967296*dates.length);
   for(let j=0;j<span&&i+j<dates.length;j++){
    const [v,size]=dates[(start+j)%dates.length];sum+=v;n+=size;
   }
  }
  return sum/n;
 }).sort((a,b)=>a-b);
 return [estimates[49],estimates[1949]];
}
export function stats(rows,span=3){
 assert(rows.length>=100);
 const hist=new Map();
 for(const r of rows){
  const v=Math.round(r.gain*1000);
  hist.set(v,(hist.get(v)||0)+1);
 }
 return {n:rows.length,dates:new Set(rows.map(r=>r.day)).size,
  positive:mean(rows.map(r=>+(r.gain>0))),ev:mean(rows.map(r=>r.gain)),
  risk:mean(rows.map(r=>+(r.dd<=-5))),ci:interval(rows,span),hist:[...hist].sort((a,b)=>a[0]-b[0])};
}
