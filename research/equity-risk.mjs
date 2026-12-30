import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
const url=p=>new URL(p,import.meta.url);
const rows=gunzipSync(await readFile(url('entry-ledger.csv.gz'))).toString().split('\n')
.filter(s=>s.startsWith('股票型,')).map(s=>s.split(',')).filter(a=>a[4]==='10')
.map(a=>({part:a[1],date:a[5],vol:+a[10],hit:+(+a[14]<=-5)}));
const fit=rows.filter(r=>r.part==='fit').sort((a,b)=>a.vol-b.vol),test=rows.filter(r=>r.part==='test');
const cut=[1,2].map(i=>fit[Math.floor(i*fit.length/3)].vol);
const band=r=>cut.filter(k=>r.vol>=k).length;
const bins=rs=>[0,1,2].map(b=>{const arr=rs.filter(r=>band(r)===b);return {n:arr.length,events:arr.filter(r=>r.hit).length};});
const rate=b=>b.events/b.n;
const train=bins(fit),check=bins(test);
const base=fit.filter(r=>r.hit).length/fit.length;
const skill=['2025','2026'].map(year=>{
 const subset=test.filter(r=>r.date.startsWith(year));
 const loss=p=>subset.reduce((s,r)=>s+(p(r)-r.hit)**2,0);
 return 1-loss(r=>rate(train[band(r)]))/loss(()=>base);
});
const passed=skill.every(s=>s>0)&&check.every((b,i)=>b.n>=100&&(!i||rate(b)>rate(check[i-1])));
console.log({train,check,cut,skill,passed});
await writeFile(url('equity-risk.json'),JSON.stringify({train,check,cut,skill,passed}));
