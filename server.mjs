import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {readData, refresh, history} from './market.mjs';
import {screenRule} from './advisor.mjs';
import {pool} from './pool.mjs';
import {getBook,mutate,inspect,riskFor,preview,scanEntry} from './tracking.mjs';

const host='127.0.0.1:17863';
const origin='http://'+host;
const pages=new Map([['/','index.html'],['/app.mjs','app.mjs'],['/core.mjs','core.mjs'],['/style.css','style.css']]);
let market=await readData('market').catch(()=>null);
let updating=null;
let lastRefresh=0;
pages.set('/watch.mjs','watch.mjs');
pages.set('/value.mjs','value.mjs');
pages.set('/picks.mjs','picks.mjs');

async function update() {
  if (updating) return updating;
  if (Date.now()-lastRefresh<30000) throw Error('更新间隔为 30 秒，请稍后再试。');
  lastRefresh=Date.now();
  updating=refresh(market).then(data=>market=data).finally(()=>updating=null);
  return updating;
}


const server=createServer(async(req,res)=>{
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  const json=(status,value)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(value));
  };
  if (req.headers.host!==host || (req.headers.origin && req.headers.origin!==origin))
    return json(403,{error:'仅限本机访问'});
  try {
    const url=new URL(req.url,origin);
    if (req.method==='GET' && pages.has(url.pathname)) {
      const file=pages.get(url.pathname);
      const type=file.endsWith('css')?'text/css':file.endsWith('mjs')?'text/javascript':'text/html';
      const body=await readFile(new URL('./ui/'+file,import.meta.url));
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});
      return res.end(body);
    }
    if (req.method==='GET' && url.pathname==='/ping') return json(200,{app:'jianwei-fund',version:'2.4.1'});
    if (req.method!=='POST' || req.headers.origin!==origin || req.headers['content-type']!=='application/json')
      return json(403,{error:'请求来源无效'});
    req.setEncoding('utf8');
    let raw='';
    for await (const chunk of req) {
      raw+=chunk.toString();
      if (raw.length>4096) throw Error('请求过长');
    }
    const input=JSON.parse(raw);
    switch (url.pathname) {
      case '/market': return json(200,market || await update());
      case '/refresh': return json(200,await update());
      case '/risk':
      case '/history': {
        const f=market?.funds.find(x=>x.code===input.code);
        if (!f || input.date!==f.date) throw Error('净值日期已变化，请重新载入。');
        return json(200,url.pathname==='/risk'?await riskFor(f,market):await history(f));
      }
      case '/agent': return json(200,await screenRule(input.goal));
      case '/journal': return json(200,getBook());
      case '/preview': {
        const {facts,guard}=await preview(input,market);
        return json(200,{value:facts.value,guard});
      }
      case '/record': return json(200,await mutate(input,()=>market));
      case '/inspect': return json(200,await inspect(input.code,market));
      case '/pool': return json(200,await pool(market,input));
      case '/entry': {
        const snapshot=market,rev=getBook().revision;
        if(input.fetched!==undefined&&input.fetched!==snapshot.fetched)throw Error('快照已变化，请刷新页面。');
        const result=await scanEntry(input,snapshot);
        if(snapshot!==market||rev!==getBook().revision)throw Error('净值或跟踪记录已变化，请刷新页面。');
        return json(200,result);
      }
      default: return json(404,{error:'页面不存在'});
    }
  } catch(e) {
    const message=e instanceof SyntaxError?'返回数据无法解析，已保留原结果。':
      /[\u4e00-\u9fff]/.test(e.message)?e.message:'连接超时或网络异常，请稍后重试。';
    json(400,{error:message});
  }
});
function open() {
  console.log('Jianwei Fund V2.4.1  '+origin+'    Ctrl+C to stop');
  if (process.argv.includes('--open')) spawn('explorer.exe',[origin],{detached:true,stdio:'ignore'}).unref();
}
server.on('error',async e=>{
  if (e.code==='EADDRINUSE') {
    const running=await fetch(origin+'/ping',{signal:AbortSignal.timeout(2000)}).then(r=>r.json()).catch(()=>null);
    if (running?.app==='jianwei-fund') return open();
  }
  console.error('Cannot start: '+e.message);
  process.exitCode=1;
});
server.listen(17863,'127.0.0.1',open);
