import {confirmPlan,valuePanel,decisionPanel,validScan,terms} from './value.mjs';
export function riskPanel(short,html){
  if(!short?.level)return '<div class="muted">短期风险 · '+html(short?.unavailable||'暂无估计')+'</div>';
  const bin=short.bins[short.band];
  const bars=short.bins.map((b,i)=>
    '<div class="riskRow '+(i===short.band?'current':'')+'"><span>'+['较低','中等','较高'][i]+'</span>'+
    '<div><i style="width:'+b.rate+'%"></i></div><strong>'+b.rate.toFixed(1)+'%</strong></div>').join('');
  return '<section class="riskBox"><div class="watchHead"><strong>未来 10 期回撤风险</strong>'+
    '<span class="label '+(short.band===2?'aged':'')+'">'+html(short.level)+'档</span></div>'+
    '<p>从下一有效净值日起算，观察 10 期内最大回撤是否达到 5%。</p>'+
    '<div class="riskScale" aria-label="各风险档历史发生率">'+bars+'</div>'+
    '<small>2025–2026 年历史复测 · '+html(short.category)+'，'+html(short.scope)+'。同档 '+bin.n+
    ' 条记录中有 '+bin.events+' 条达到阈值。各档比例仅描述历史样本。</small>'+
    '<details><summary>查看模型说明</summary><small>档位按该类型训练样本的模型分数或波动率分为三组。最大回撤从观察窗口内的净值高点算起。个人提醒线衡量过去的实际回落，两者独立。买入判断另按趋势、波动和模拟费后收益筛选。'+
    '同类基金可能跟踪相同指数，记录之间存在相关性。</small></details></section>';
}
export function makeTracker({$,post,html,colored,show,toast,fund,saved,detail}){
  let book={items:{},revision:0},selected='',busy=false,version=0,loadingError='';
  const drafts=new Map();
  const scans=new Map();
  function remember(code,scan){
    if(scan)scans.set(code,scan);else scans.delete(code);
    try{
      if(scan)sessionStorage.setItem('scan:'+code,JSON.stringify(scan));
      else sessionStorage.removeItem('scan:'+code);
    }catch{}
  }
  function scanFor(f){
    if(!f)return;
    let scan=scans.get(f.code);
    try{scan??=JSON.parse(sessionStorage.getItem('scan:'+f.code));}catch{}
    if(validScan(scan,f))return scan;
    if(scan)remember(f.code,null);
  }
  const active=()=>Object.values(book.items).filter(i=>i.active);
  const time=s=>new Date(s).toLocaleString('zh-CN',{hour12:false});
  const options=(list,v)=>list.map(x=>'<option '+(x===v?'selected':'')+'>'+html(x)+'</option>').join('');
  const buttonsDisabled=()=>busy?' disabled':'';
  const note='使用本机 Codex 额度。生成时发送基金指标、风险档位、状态、关注点、最近策略与到期表现，以及最多三份已反馈策略的记录。';
  const updateBadge=()=>$('watchCount').textContent=active().length||'';
  async function load(){
    try{book=await post('journal');loadingError='';updateBadge();}
    catch{loadingError='跟踪记录暂时无法读取，请确认已运行新版服务并刷新页面。';}
  }
  async function record(op,code,fields={}){
    if(busy)return false;
    busy=true;
    $('refresh').disabled=true;
    const output=$('watchMessage');
    if(output)output.textContent=op==='plan'?'Codex 正在分析，连接重试时可能需要几分钟。请保留此页面。':'正在保存…';
    $('watch').setAttribute('aria-busy','true');
    let error='';
    try{
      book=await post('record',{op,code,revision:book.revision,...fields});
      updateBadge();
    }catch(e){
      error=e.message;
      if(/记录已变动|已有新记录/.test(error))await load();
    }finally{
      busy=false;
      $('refresh').disabled=false;
      $('watch').removeAttribute('aria-busy');
    }
    if(error){
      if(output)output.textContent=error;
      const msg=$('formError');
      if(msg)msg.textContent=error;
      else toast(error);
      return false;
    }
    return true;
  }
  async function follow(code,scan){
    if(!/^\d{6}$/.test(code)||!fund(code))return toast('请输入库内的六位基金代码。');
    if(scan&&!validScan(scan,fund(code)))return toast('候选净值已变化，请重新筛选。');
    if(!book.items[code]?.active && !await record('add',code))return;
    if(scan)remember(code,scan);
    selected=code;
    if($('dialog').open)$('dialog').close();
    if(location.hash==='#watch')render();
    else location.hash='watch';
  }
  function current(report,entry,f){
    return !!(report?.profile?.horizon&&f&&report.facts.date===f.date&&report.facts.nav===f.nav&&entry.status===report.status&&entry.limit===report.limit&&Date.now()-Date.parse(f.date)<4*86400000);
  }
  function reportCard(report,entry,f,latest){
    const {plan,facts,feedback}=report;
    const old=!current(report,entry,f);
    const title=old?'历史策略 · 请按当前数据重新评估':feedback.length?'已记录决定':'待你决策';
    return '<article class="card advice"><div class="watchHead"><h2>'+html(plan.stance)+'</h2><span class="label '+(old?'aged':'')+'">'+title+'</span></div>'+
      '<p class="muted">净值日 '+facts.date+' · '+html(report.status)+(report.profile?.horizon?' · '+html(terms(report.profile)):'')+' · 提醒线 '+report.limit+'% · '+html(report.model)+' · '+time(report.created)+'</p>'+
      (report.goal?'<p>当时关注　'+html(report.goal)+'</p>':'')+
      '<div class="evidence">近 20 期 '+colored(facts.r20)+'　近 60 期 '+colored(facts.r60)+'　距高点 '+colored(facts.current)+'　最大回撤 '+colored(facts.worst)+'</div>'+
      (facts.short?.level||facts.value?.signal?'<div class="memo">'+(report.profile?.horizon||10)+' 期复盘'+(facts.short?.level?' · 当时的 10 期回撤风险 '+html(facts.short.level)+'档':'')+'<small data-outcome="'+report.id+'">'+outcomeText(report.outcome)+'</small></div>':'')+
      valuePanel(facts.value,report.profile,report.guard,html)+
      '<dl>'+[['判断依据',plan.reason],['主要风险',plan.risk],['复核条件',plan.condition],['反馈复盘',plan.review]].map(([k,v])=>'<dt>'+k+'</dt><dd>'+html(v)+'</dd>').join('')+'</dl>'+
      feedback.map(x=>'<div class="memo"><b>'+html(x.choice)+'</b>　'+html(x.note)+'<small>'+time(x.time)+'</small></div>').join('')+
      '<button class="'+(latest?'primary':'')+'" data-feedback="'+report.id+'">'+(feedback.length?'追加反馈':'记录我的决定')+'</button></article>';
  }

  function outcomeText(result){
    if(!result)return '等待核对后续净值';
    if(result.state==='等待净值')return '还需 '+result.remaining+' 个净值更新日完成复盘，首日作为起点。';
    if(result.state!=='已到期')return html(result.state);
    return html(result.entry)+' 至 '+html(result.exit)+'　基金涨跌 '+colored(result.gain)+
      (result.net!=null?'　模拟费后 '+colored(result.net):'')+'　区间最大回撤 '+result.dd.toFixed(2)+'%　前 10 期'+((result.shortOccurred??result.occurred)?'达到':'未达到')+' 5% 回撤阈值';
  }

  function feedbackForm(entry,id){
    const report=entry.reports.find(r=>r.id===id);
    show('<h2>记录我的决定</h2><p>'+html(entry.name)+' · '+report.facts.date+' · '+html(report.plan.stance)+'</p>'+
      '<div class="dialogline"><label for="decision">我的选择</label><select id="decision"><option value="">请选择</option>'+
      options(['继续观察','维持计划','决定增加','决定减少','暂停投入','不采纳'])+'</select></div>'+
      '<p>理由或实际结果</p><textarea id="memo" maxlength="300" placeholder="例如，暂时观察，因为回撤超过了我的接受范围。"></textarea>'+
      '<p>决定保存在本机，下一次为该基金生成策略时交给模型复盘。实际持有状态请在跟踪设置中更新。</p>'+
      '<div id="formError"></div><button class="primary" id="recordChoice">保存反馈</button>');
    $('recordChoice').onclick=async()=>{
      if(!$('decision').value){$('formError').textContent='请选择你的决定。';return;}
      if(await record('feedback',entry.code,{id,choice:$('decision').value,note:$('memo').value})){
        $('dialog').close();render();toast('反馈已保存');
      }
    };
  }

  function settings(entry){
    show('<h2>跟踪设置</h2><p>'+html(entry.name)+' · '+entry.code+'</p>'+
      '<div class="dialogline"><label for="holding">当前状态</label><select id="holding">'+options(['仅观察','未持有','已持有','定投中'],entry.status)+'</select></div>'+
      '<div class="dialogline"><label for="limit">回撤提醒线（%）</label><input id="limit" type="number" min="1" max="80" step="1" value="'+entry.limit+'"></div>'+
      '<p>最近最多 120 个净值更新区间内，从最高点回落达到此比例时，在跟踪页提醒。初始值 10% 可自行调整。</p>'+
      '<div id="formError"></div><div class="dialogline"><button id="saveWatch" class="primary">保存设置</button><button id="stopWatch">暂停跟踪并保留记录</button></div>');
    $('saveWatch').onclick=async()=>{
      if(await record('settings',entry.code,{status:$('holding').value,limit:$('limit').valueAsNumber})){
        $('dialog').close();render();
      }
    };
    $('stopWatch').onclick=async()=>{
      if(await record('stop',entry.code)){
        remember(entry.code,null);
        $('dialog').close();selected='';render();toast('再次添加相同代码即可恢复');
      }
    };
  }

  function render(){
    const seq=++version;
    const list=active();
    if(!book.items[selected]?.active)selected=list[0]?.code||'';
    const entry=book.items[selected],f=fund(selected);
    const recent=entry?.reports.at(-1);
    const scan=scanFor(f);
    const quick=[...saved].filter(code=>fund(code)&&!book.items[code]?.active);
    $('watch').innerHTML='<section class="card watchBar"><div class="dialogline"><input type="text" inputmode="numeric" maxlength="6" placeholder="输入六位基金代码" aria-label="跟踪基金代码" id="trackCode">'+
      '<button id="trackAdd" class="primary"'+buttonsDisabled()+'>加入跟踪</button>'+
      (quick.length?'<select id="quick" aria-label="从自选加入"><option value="">从自选加入</option>'+quick.map(code=>'<option value="'+code+'">'+code+' '+html(fund(code).name)+'</option>').join('')+'</select>':'')+
      '</div><small>页面打开且可见时，每日首次检查和北京时间 21 点后检查净值。策略仅在你点击时生成。</small></section>'+
      (loadingError?'<div class="note">'+html(loadingError)+'</div>':'')+
      (!entry?'<section class="card empty"><h2>选一只想持续关注的基金</h2><p class="muted">输入代码，或在基金详情中点击“跟踪与策略”。你可以记录自己的决定，在下一次分析时复盘。</p><button data-page="home">浏览基金</button></section>':
      '<div class="watchGrid"><aside class="card"><h3>跟踪列表 · '+list.length+'</h3>'+list.map(i=>{
        const item=fund(i.code);
        return '<button class="watchItem '+(i.code===selected?'on':'')+'" data-select="'+i.code+'"><strong>'+html(i.name)+'</strong><small>'+i.code+' · '+i.status+'　'+(item?colored(item.returns[0]):'缺数据')+'</small></button>';
      }).join('')+'</aside><div class="focus"><section class="card advice"><div class="watchHead"><div><h2>'+html(entry.name)+'</h2>'+
      '<small>'+selected+' · '+entry.status+' · '+(f?'净值 '+f.nav.toFixed(4)+'（'+f.date+'）':'净值缺失')+'</small></div><div class="actions">'+
      (f?'<button id="chartBtn" class="plain">查看走势</button>':'')+'<button id="watchSettings">跟踪设置</button></div></div>'+
      '<div id="firstAdvice" aria-live="polite">正在核对净值与已保存的建议…</div>'+
      '<textarea maxlength="300" id="focus" placeholder="可选，说明关注点、持有期限或你能承受的波动" aria-label="策略关注点"></textarea>'+
      '<div class="dialogline"><button id="make" class="primary" disabled>买入 / 不买入 · 持仓分析</button><b>先看本地信号 · 可再请 Agent 分析</b></div>'+
      '<small>'+note+'</small><p id="watchMessage" role="status">'+(busy?'正在生成策略，请稍候…':'')+'</p>'+
      '<div id="numbers" class="muted"></div></section>'+
      (recent?'<details id="lastDetails"><summary>上次策略全文、测算与反馈 · '+recent.facts.date+'</summary>'+reportCard(recent,entry,f,true)+'</details>':'')+
      (entry.reports.length>1?'<details><summary>历史策略与反馈（'+(entry.reports.length-1)+'）</summary>'+entry.reports.slice(0,-1).reverse().map(r=>reportCard(r,entry,f,false)).join('')+'</details>':'')+
      '</div></div>');
    $('trackAdd').onclick=()=>follow($('trackCode').value.trim());
    $('trackCode').onkeydown=e=>{if(e.key==='Enter')$('trackAdd').click();};
    if($('quick'))$('quick').onchange=e=>{if(e.target.value)follow(e.target.value);};
    if(!entry)return;
    $('focus').value=drafts.get(entry.code)||'';
    $('focus').oninput=e=>drafts.set(entry.code,e.target.value);
    $('watchSettings').onclick=()=>settings(entry);
    if(f)$('chartBtn').onclick=()=>detail(f);
    $('watch').querySelectorAll('[data-select]').forEach(b=>b.onclick=()=>{selected=b.dataset.select;render();});
    $('watch').querySelectorAll('[data-feedback]').forEach(b=>b.onclick=()=>feedbackForm(entry,b.dataset.feedback));
    $('make').onclick=()=>confirmPlan({$,post,html,show,entry,f,scan,revision:book.revision,submit:async profile=>{
      const focus=$('focus');
      focus.readOnly=true;
      $('make').disabled=true;
      $('firstAdvice').textContent='Agent 正在分析，完成后建议会显示在这里。';
      const ok=await record('plan',entry.code,{goal:focus.value.trim(),profile,confirmed:true});
      focus.readOnly=false;
      if($('make'))$('make').disabled=false;
      if(ok){
        remember(entry.code,null);
        drafts.delete(entry.code);
        selected=entry.code;render();$('firstAdvice').scrollIntoView({block:'center'});toast('已生成建议');
      }else if(seq===version)$('firstAdvice').textContent='本次未生成新建议。请查看下方提示，或重新确认状态获取本地建议。';
    }});
    if(!f){$('firstAdvice').textContent='本次快照没有对应净值，已暂停生成。';return;}
    post('inspect',{code:selected}).then(m=>{
      if(seq!==version)return;
      if(m.date!==f.date||m.nav!==f.nav)throw Error('净值已变化，请刷新后再分析。');
      const target=$('firstAdvice');
      if(scan){
        target.innerHTML='<section class="decision"><small>筛选时的模拟信号 · '+html(terms(scan.profile))+' · '+html(f.date)+'</small>'+
          '<h3>'+html(scan.action)+'</h3><p>筛选时按未持有、期间不用钱模拟。点击下方按钮确认实际情况，再请 Agent 分析。</p>'+
          (entry.limit!==scan.limit?'<p>回撤提醒线已从 '+scan.limit+'% 改为 '+entry.limit+'%，将按新设置复核。</p>':'')+
          (recent?'<small>之前的策略保留在下方，未用于本次展示。</small>':'')+'</section>';
      }else if(current(recent,entry,f)){
        const {profile,plan,facts,feedback}=recent;
        const direct=recent.guard?.decision;
        target.innerHTML=(direct?'<section class="decision"><small>Agent 建议 · '+html(profile.status)+' · '+html(profile.liquidity)+' · '+html(terms(profile))+' · '+facts.date+'</small><h3>'+html(plan.stance)+'</h3><p>'+html(plan.reason)+'</p><p><b>接下来怎么做　</b>'+html(plan.condition)+'</p></section>':
          decisionPanel(profile,facts.value,facts.short?.level,facts.alert,html)+
          '<div class="agentView"><b>上次 Agent 判断　</b>'+html(plan.reason)+'<p><b>改变判断的条件　</b>'+html(plan.condition)+'</p></div>')+
          '<div class="adviceRisk"><b>主要风险　</b>'+html(plan.risk)+'</div>'+
          '<div class="dialogline"><button id="quickFeedback">'+(feedback.length?'追加反馈':'记录我的决定')+'</button><button id="showStats" class="plain">查看策略依据与复盘</button></div>';
        $('quickFeedback').onclick=()=>feedbackForm(entry,recent.id);
        $('showStats').onclick=()=>{$('lastDetails').open=true;$('lastDetails').scrollIntoView({block:'start'});};
      }else target.innerHTML='<div class="decision"><h3>'+(recent?'请重新确认状态，再看本次建议':'先选持有状态，获取建议')+'</h3><p>选择是否持有和近期是否用钱，即可看到具体做法。'+(recent?'上次策略已归入下方记录。':'')+'</p></div>';
      const metrics=[['近 20 期',m.r20],['近 60 期',m.r60],['距区间高点',m.current],['最大回撤',m.worst]];
      $('numbers').innerHTML='<div class="watchStats">'+metrics.map(([label,v])=>'<div>'+label+'<strong>'+colored(v)+'</strong></div>').join('')+'</div>'+
        '<p>自 '+entry.start+' 跟踪以来 '+colored(m.tracked)+(m.sinceLast!==null?'　上次策略以来 '+colored(m.sinceLast):'')+'</p>'+
        '<small>按基金净值估算，未计个人申赎费用。回撤窗口为最近 '+m.span+' 个净值更新区间。</small>'+
        '<div class="'+(m.alert?'note':'evidence')+'">'+(m.alert?'已触及':'未触及')+' '+entry.limit+'% 个人回撤提醒线</div>'+riskPanel(m.short,html);
      $('watch').querySelectorAll('[data-outcome]').forEach(el=>{
        const result=m.outcomes?.[el.dataset.outcome];
        if(result)el.innerHTML=outcomeText(result);
      });
      $('make').disabled=busy;
    }).catch(e=>{if(seq===version)$('firstAdvice').textContent=e.message+' 当前暂停生成策略。';});
  }
  return {load,render,follow,enabled:()=>active().length>0,pending:()=>busy,lastAttempt:0};
}
