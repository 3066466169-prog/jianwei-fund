import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {gzipSync,gunzipSync} from 'node:zlib';

const category=process.argv.includes('--equity')?'./equity/':process.argv.includes('--extra')?'./extra/':process.argv.includes('--transfer')?'./transfer/':process.argv.includes('--mixed')?'./mixed/':'./';
const folder=new URL(category+'series/',import.meta.url);
await mkdir(folder,{recursive:true});
// Freeze the research universe so later changes to the live screener cannot affect the test.
const universe=JSON.parse(await readFile(new URL(category+'universe.json',import.meta.url),'utf8'));
const date=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
const end='2026-12-24';
console.log('Universe',universe.length,'through',end);

async function download(fund){
  const url='https://fund.eastmoney.com/pingzhongdata/'+fund.code+'.js';
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(16000)});
  if(!response.ok)throw Error('HTTP '+response.status);
  const raw=await response.text();
  if(raw.match(/fS_code\s*=\s*"(\d+)"/)?.[1]!==fund.code)throw Error('code mismatch');
  const original=JSON.parse(raw.match(/Data_netWorthTrend\s*=\s*(\[[^\]]+])/i)?.[1]||'[]');
  const series=[];
  for(const row of original){
    const d=date(row.x);
    if(d<'2018-01-01'||d>end)continue;
    if(typeof row.y!=='number'||!(row.y>0)|| row.equityReturn==null||row.equityReturn===''||
       !Number.isFinite(+row.equityReturn)|| +row.equityReturn<=-100 || series.at(-1)?.[0]>=d)
      throw Error('bad record '+d);
    series.push([d,row.y,+row.equityReturn]);
  }
  if(series.length<250)throw Error('short series');
  return {code:fund.code,name:fund.name,url,end,series};
}
let done=0,failed=0;
for(const f of universe){
  const file=new URL(f.code+'.gz',folder);
  const cached=await readFile(file).then(b=>JSON.parse(gunzipSync(b))).catch(()=>null);
  if(cached?.end===end && cached.code===f.code){done++;continue;}
  try{
    const result=await download(f);
    await writeFile(file,gzipSync(JSON.stringify(result)));
    done++;
    if(done%20===0 || done===1)console.log(done,f.code,result.series.length,result.series.at(-1));
  }catch(e){
    failed++;
    console.log('Skipped',f.code,e.message);
    if(/HTTP (403|429)/.test(e.message)||failed>12)break;
  }
  await sleep(420);
}
console.log({done,failed});
