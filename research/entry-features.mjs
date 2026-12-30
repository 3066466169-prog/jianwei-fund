import {prepareSeries} from './model.mjs';
import {weekday} from './short.mjs';

export const excluded=/港股|恒生|香港|海外|沪港深|持有|定开|定期开放|封闭|QDII|美元|跨境/i;
export const horizons=[10,60];
export function feature(s,i){
 if(i<120||s.streak[i]<121)return null;
 let peak=0,sum=0,sum2=0;
 for(let j=i-120;j<=i;j++){
  peak=Math.max(peak,s.wealth[j]);
  if(j>i-20){sum+=s.daily[j];sum2+=s.daily[j]**2;}
 }
 const pct=k=>+(100*(s.wealth[i]/s.wealth[i-k]-1)).toFixed(2);
 const r20=pct(20),r60=pct(60);
 const vol=Math.sqrt(Math.max(0,sum2/20-(sum/20)**2))*100;
 const draw=+(100*(s.wealth[i]/peak-1)).toFixed(2);
 return {r20,r60,vol,draw,trend:r20>0&&r60>0};
}
export const cell=(x,cut)=>(x.trend?2:0)+(x.vol>cut?1:0);
export function liveFeature(f,points){
 const rows=points.filter(r=>weekday(r[0])).slice(-121);
 if(rows.length<121||rows.at(-1)[0]!==f.date||Math.abs(rows.at(-1)[1]-f.nav)>0.00011||
  Date.parse(f.date)-Date.parse(rows[0][0])>200*86400000||
  rows.some(([day,nav,rate],i)=>!Number.isFinite(nav)||nav<=0||!Number.isFinite(rate)||
   (i&&(day<=rows[i-1][0]||Date.parse(day)-Date.parse(rows[i-1][0])>16*86400000))))return null;
 const data=prepareSeries(rows,rows.map(r=>r[0]));
 return feature(data,rows.length-1);
}
export function outcome(path,t,h){
 if(t+1+h>=path.wealth.length||path.streak[t+1+h]<h+2)return null;
 const start=path.wealth[t+1];
 let peak=start,worst=0;
 for(let j=t+2;j<=t+1+h;j++){
  peak=Math.max(peak,path.wealth[j]);
  worst=Math.min(worst,path.wealth[j]/peak-1);
 }
 return {gain:+((path.wealth[t+1+h]/start-1)*100).toFixed(3),dd:worst*100};
}
