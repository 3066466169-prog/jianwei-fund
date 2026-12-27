export const groups = ['全部','股票指数','股票型','混合型','债券型'];
export const presets = [
  {name:'均衡观察',weights:[10,20,40,30]},
  {name:'长期优先',weights:[0,10,30,60]},
  {name:'近期动量',weights:[60,30,10,0]}
];
export const periods = ['日涨幅','近1月','近3月','近6月','近1年','近3年'];
export const defaultRule = {group:'股票指数',age:3,share:'A',minimum:null,weights:presets[0].weights};
export function validate(rule) {
  if (!rule || Object.keys(rule).sort().join(',')!=='age,group,minimum,share,weights' ||
    !groups.includes(rule.group) || ![0,1,3,5].includes(rule.age) || !['全部','A','C'].includes(rule.share) ||
    !(rule.minimum===null || Number.isInteger(rule.minimum) && rule.minimum>=-100 && rule.minimum<=500) ||
    !Array.isArray(rule.weights) || rule.weights.length!==4 ||
    !rule.weights.every(n=>Number.isInteger(n) && n>=0 && n<=100) ||
    rule.weights.reduce((a,b)=>a+b,0)!==100)
    throw Error('规则不符合约束，请检查筛选条件及权重总和。');
  return rule;
}

export function prepare(data) {
  const classes = new Map();
  for (const f of data.funds) {
    f.ranks = [null,null,null,null];
    f.age = f.since ? (+f.date.slice(0,4)-Number(f.since.slice(0,4)) - Number(f.date.slice(5)<f.since.slice(5))) : -1;
    if (f.date!==data.date) continue;
    if (!classes.has(f.type)) classes.set(f.type,[]);
    classes.get(f.type).push(f);
  }
  for (const peers of classes.values()) {
    for (let j=0;j<4;j++) {
      const value=f=>f.returns[j+2];
      const valid=peers.filter(f=>value(f)!=null).sort((a,b)=>value(a)-value(b));
      if (valid.length<10) continue;
      for (let start=0;start<valid.length;) {
        let end=start+1;
        while (end<valid.length && value(valid[start])===value(valid[end])) end++;
        const percentile=50*(start+end-1)/(valid.length-1);
        for (let i=start;i<end;i++) valid[i].ranks[j]=percentile;
        start=end;
      }
    }
  }
  return data;
}
export function applyWeights(funds, weights) {
  for (const f of funds) {
    f.score = weights.some((w,i)=>w && f.ranks[i]===null) ? null :
      weights.reduce((s,w,i)=>s+w*f.ranks[i],0)/100;
  }
}

export function curve(points, from) {
  if (!points || points.length<2) return null;
  const first=points.findLastIndex(p=>p[0]<=from);
  if (first<0 || Date.parse(from)-Date.parse(points[first][0])>7*86400000 || first===points.length-1) return null;
  let value=1,peak=1,drawdown=0;
  const series=points.slice(first).map(([date,nav,rate],i)=>{
    if (i) {
      // Avoid compounding rounding noise. An exceptional difference can reflect a distribution.
      const ratio=nav/points[first+i-1][1];
      value*=Math.abs((ratio-1)*100-rate)<=0.00501?ratio:1+rate/100;
    }
    peak=Math.max(peak,value);
    drawdown=Math.min(drawdown,value/peak-1);
    return {date,nav,value:(value-1)*100};
  });
  return {series,drawdown:drawdown*100,total:series.at(-1).value};
}
