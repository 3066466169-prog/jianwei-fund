import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {mean,dot,rank,prepareSeries,signals} from './model.mjs';
import {designs,project,logistic,predict,inScope,weekday,future} from './short.mjs';

const url=path=>new URL(path,import.meta.url);
async function readPool(folder){
  const list=JSON.parse(await readFile(url(folder+'universe.json')));
  const rows=[];
  for(const item of list){
    const file=url(folder+'series/'+item.code+'.gz');
    const data=JSON.parse(gunzipSync(await readFile(file)));
    if(data.code!==item.code||data.end!=='2026-12-24')throw Error('Snapshot mismatch '+file);
    rows.push({...item,series:data.series});
  }
  return rows;
}
const index=await readPool('');
const mixed=await readPool('mixed/');
const transfer=await readPool('transfer/');
const all=[...index,...mixed,...transfer];
if(new Set(all.map(f=>f.code)).size!==all.length)throw Error('Fund overlap');
const counts=new Map();
for(const f of index)for(const [d] of f.series)counts.set(d,(counts.get(d)||0)+1);
const calendar=[...counts].filter(([d,n])=>weekday(d)&&n>index.length/2).map(([d])=>d).sort();
const windows=[['train','2019','2024',5],['validate','2024','2025',10],['review','2025','2027',10]];
function rowsFor(pool,external){
  const result={train:[],validate:[],review:[]};
  for(const f of pool){
    const data=prepareSeries(f.series,calendar);
    for(const [split,from,to,step] of windows){
      if(external&&split!=='review')continue;
      for(let i=calendar.findIndex(d=>d>=from);i+11<calendar.length&&calendar[i+11]<to;i+=step){
        const x=signals(data,i);
        const out=future(data,i);
        if(!x||!out)continue;
        result[split].push({code:f.code,day:calendar[i],entry:calendar[i+1],exit:calendar[i+11],x,...out});
      }
    }
  }
  return result;
}

function solve(a){
  const n=a.length;
  for(let j=0;j<n;j++){
    const pivot=a[j][j];
    if(!(pivot>0))throw Error('Ill-conditioned model');
    for(let k=j;k<=n;k++)a[j][k]/=pivot;
    for(let i=0;i<n;i++){
      if(j===i)continue;
      const multiplier=a[i][j];
      for(let k=j;k<=n;k++)a[i][k]-=multiplier*a[j][k];
    }
  }
  return a.map(row=>row[n]);
}
function target(m,r){return Number(m.id==='risk'?r.dd<=-0.05:r.gain>0);}

function fit(design,samples,lambda){
  const mu=design.cols.map(j=>mean(samples.map(r=>r.x[j])));
  const sd=design.cols.map((j,k)=>Math.sqrt(mean(samples.map(r=>(r.x[j]-mu[k])**2)))||1);
  const model={...design,mu,sd,lambda,base:mean(samples.map(r=>target(design,r)))};
  const features=samples.map(r=>project(model,r.x));
  const n=mu.length+1;
  let w=Array(n).fill(0);
  w[0]=Math.log(model.base/(1-model.base));
  for(let iter=0;iter<20;iter++){
    const h=Array.from({length:n},()=>new Float64Array(n+1));
    for(let r=0;r<features.length;r++){
      const x=features[r],p=logistic(dot(w,x)),residual=target(model,samples[r])-p;
      for(let j=0;j<n;j++){
        const d=x[j]*p*(1-p);
        h[j][n]+=x[j]*residual;
        for(let k=0;k<n;k++)h[j][k]+=d*x[k];
      }
    }
    // Intercept unpenalized. All standardization parameters are training-only.
    for(let j=1;j<n;j++){
      h[j][j]+=lambda*samples.length;
      h[j][n]-=lambda*samples.length*w[j];
    }
    const change=solve(h);
    w=w.map((v,i)=>v+change[i]);
    if(Math.max(...change.map(Math.abs))<1e-7)break;
    if(iter===19)throw Error('Non-convergent fit');
  }
  return {...model,weights:w};
}

function byDateInterval(rows){
  const dates=new Map();
  for(const r of rows){
    if(!dates.has(r.day))dates.set(r.day,[0,0]);
    const block=dates.get(r.day);
    block[0]+=r.gain;block[1]++;
  }
  const blocks=[...dates.keys()].sort().map(day=>dates.get(day));
  let seed=79223;
  const samples=[];
  for(let k=0;k<3000;k++){
    let total=0,count=0;
    for(let i=0;i<blocks.length;i+=3){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const start=Math.floor(seed/4294967296*blocks.length);
      for(let j=0;j<3&&i+j<blocks.length;j++){
        const [sum,n]=blocks[(start+j)%blocks.length];
        total+=sum;count+=n;
      }
    }
    samples.push(total/count);
  }
  samples.sort((a,b)=>a-b);
  return [samples[75],samples[2924]];
}

const ledger=['group,split,model,code,signal,entry,exit,prediction,observed,baseline,return_pct,max_drawdown_pct'];
function riskBands(model,train,review,external){
  // Freeze the cutoffs using training data only. Later observations measure calibration.
  const scores=train.map(r=>predict(model,r.x)).sort((a,b)=>a-b);
  const edges=[scores[Math.floor(scores.length/3)],scores[Math.floor(2*scores.length/3)]];
  function count(rows){
    const bins=Array.from({length:3},()=>({n:0,events:0}));
    let expected=0,actual=0;
    for(const r of rows){
      const p=predict(model,r.x);
      const event=target(model,r);
      const bin=bins[edges.filter(c=>p>=c).length];
      bin.n++;bin.events+=event;
      expected+=p;actual+=event;
    }
    return {bins,expected:expected/rows.length,actual:actual/rows.length};
  }
  return {edges,review:count(review),transfer:count(external)};
}
function evaluate(m,rows,group='',split=''){
  if(!rows.length)throw Error('Empty validation window');
  const predictions=rows.map(r=>{
    const p=predict(m,r.x),y=target(m,r);
    const loss=(p-y)**2,baseline=(m.base-y)**2;
    if(group)ledger.push([group,split,m.id,r.code,r.day,r.entry,r.exit,p,y,m.base,r.gain*100,r.dd*100].join(','));
    return {day:r.day,p,y,loss,baseline,gain:baseline-loss};
  });
  const ranks=rank(predictions.map(r=>r.p));
  const n=rows.length;
  const pos=predictions.filter(r=>r.y).length;
  const rankSum=predictions.reduce((s,r,i)=>s+r.y*(1+(ranks[i]+1)*(n-1)/2),0);
  const brier=mean(predictions.map(r=>r.loss)),baseline=mean(predictions.map(r=>r.baseline));
  return {rows:n,dates:new Set(rows.map(r=>r.day)).size,rate:pos/n,auc:(rankSum-pos*(pos+1)/2)/(pos*(n-pos)),
    brier,baseline,skill:1-brier/baseline,
    ...(group?{interval:byDateInterval(predictions),byYear:['2025','2026'].map(year=>
      mean(predictions.filter(r=>r.day.startsWith(year)).map(r=>r.gain)))}:{})};
}
function train(type,pool,checkShare){
  const check=transfer.filter(f=>f.type===type);
  const dataset=rowsFor(pool,false),external=rowsFor(check,true).review;
  const models=designs.map(design=>{
    const eligible=r=>inScope(design.id,r.x);
    const train=dataset.train.filter(eligible),valid=dataset.validate.filter(eligible);
    const grid=[0.001,0.01,0.1,1].map(lambda=>{
      const model=fit(design,train,lambda);
      return {model,score:evaluate(model,valid).brier};
    });
    const chosen=grid.sort((a,b)=>a.score-b.score)[0].model;
    const review=evaluate(chosen,dataset.review.filter(eligible),type,'review');
    const transfer=evaluate(chosen,external.filter(eligible),type,'transfer');
    const passed=[review,transfer].every(r=>r.interval[0]>0 && r.byYear.every(x=>x>0));
    console.log(type,design.id,train.length,valid.length,'Brier skill',review.skill,transfer.skill,'reliable',passed);
    const bands=design.id==='risk'?riskBands(chosen,train,dataset.review,external):null;
    return {...chosen,train:train.length,validation:valid.length,review,transfer,passed,bands,
      grid:grid.map(({model,score})=>[model.lambda,score])};
  });
  return {type,checkShare,funds:pool.length,external:check.length,models};
}
const pack={version:'short-10-v1',through:calendar.at(-1),total:all.length,
  observations:all.reduce((n,f)=>n+f.series.length,0),
  groups:[train('指数型-股票',index,'C'),train('混合型-偏股',mixed,'A')]};
await writeFile(url('short-models.json'),JSON.stringify(pack,null,2));
await writeFile(url('short-results.csv.gz'),gzipSync('\uFEFF'+ledger.join('\r\n')));
