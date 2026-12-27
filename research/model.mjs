// All input features stop at the close of the signal date.
export const names=['近1期涨幅','近5期涨幅','近10期涨幅','近20期涨幅','近60期涨幅','近120期涨幅',
  '近20期波动','近60期波动','近20期下行波动','近60期距高点','近20期上涨占比','近20期最大单日涨幅'];
export const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
export const dot=(a,b)=>a.reduce((total,x,i)=>total+x*b[i],0);

export function prepareSeries(series,calendar){
  const values=new Map(series.map(p=>[p[0],p]));
  const wealth=new Float64Array(calendar.length);
  const streak=new Int32Array(calendar.length);
  const daily=new Float64Array(calendar.length);
  let previous;
  for(let i=0;i<calendar.length;i++){
    const p=values.get(calendar[i]);
    if(!p){previous=null;continue;}
    if(!previous){
      wealth[i]=1;streak[i]=1;
    }else{
      const raw=p[1]/previous[1]-1;
      const r=Math.abs(100*raw-p[2])<=0.00501 ? raw : p[2]/100;
      if(!Number.isFinite(r) || Math.abs(r)>0.25){
        wealth[i]=1;
        streak[i]=1;
      }else{
        daily[i]=r;
        wealth[i]=wealth[i-1]*(1+r);
        streak[i]=streak[i-1]+1;
      }
    }
    previous=p;
  }
  return {wealth,streak,daily};
}

export function signals({wealth,streak,daily},i){
  if(streak[i]<251)return null;
  const ret=k=>wealth[i]/wealth[i-k]-1;
  const recent=daily.subarray(i-19,i+1);
  const vol=range=>{
    const m=mean(range);
    return Math.sqrt(mean(range.map(r=>(r-m)**2)));
  };
  return [ret(1),ret(5),ret(10),ret(20),ret(60),ret(120),
    vol(recent),vol(daily.subarray(i-59,i+1)),
    Math.sqrt(mean(recent.map(r=>Math.min(0,r)**2))),
    wealth[i]/Math.max(...wealth.subarray(i-60,i+1))-1,
    recent.filter(v=>v>0).length/20,Math.max(...recent)];
}

// Map average ranks into [-1, 1], assigning equal values their midrank.
export function rank(values){
  const order=values.map((_,i)=>i).sort((a,b)=>values[a]-values[b]);
  const result=new Array(order.length);
  for(let j=0;j<order.length;){
    let end=j+1;
    while(end<order.length && values[order[end]]===values[order[j]])end++;
    const v=(j+end-1)/(order.length-1)-1;
    for(let k=j;k<end;k++)result[order[k]]=v;
    j=end;
  }
  return result;
}

export function rankFeatures(rows){
  const columns=names.map((_,j)=>rank(rows.map(r=>r.x[j])));
  return rows.map((_,i)=>columns.map(col=>col[i]));
}

export function ridge(samples,lambda){
  const n=names.length;
  const eq=Array.from({length:n},()=>new Float64Array(n+1));
  for(const {x,y} of samples){
    for(let i=0;i<n;i++){
      for(let j=0;j<n;j++)eq[i][j]+=x[i]*x[j];
      eq[i][n]+=x[i]*y;
    }
  }
  for(let i=0;i<n;i++)eq[i][i]+=lambda*samples.length;
  // Positive regularization gives a positive definite normal matrix.
  for(let i=0;i<n;i++){
    const pivot=eq[i][i];
    if(!(pivot>0))throw Error('Invalid ridge pivot');
    for(let k=i;k<=n;k++)eq[i][k]/=pivot;
    for(let j=0;j<n;j++){
      if(i===j)continue;
      const ratio=eq[j][i];
      for(let k=i;k<=n;k++)eq[j][k]-=ratio*eq[i][k];
    }
  }
  return eq.map(row=>row[n]);
}

export function correlation(a,b){
  const scale=Math.sqrt(dot(a,a)*dot(b,b));
  return scale?dot(a,b)/scale:0;
}
