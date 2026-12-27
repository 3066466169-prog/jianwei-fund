import {readFile,writeFile} from 'node:fs/promises';
const file=name=>new URL(name,import.meta.url);
const pack=JSON.parse(await readFile(file('short-models.json')));
const percent=x=>(100*x).toFixed(1)+'%';
const skill=x=>(x>0?'+':'')+(100*x).toFixed(2)+'%';
const count=x=>x.toLocaleString('zh-CN');
const bins=['较低档','中等档','较高档'];
const rows=pack.groups.map(g=>g.models.map(m=>'<tr><td>'+g.type+'</td><td>'+m.name+
  '</td><td>'+count(m.train)+'</td><td>'+skill(m.review.skill)+'</td><td>'+skill(m.transfer.skill)+
  '</td><td>'+(m.passed?'<strong>风险参考</strong>':'仅研究')+'</td></tr>').join('')).join('');
function section(g){
  const m=g.models.find(model=>model.id==='risk');
  return '<section><h2>'+g.type+' · 10 期回撤风险</h2>'+
    '<p>原样本为 '+g.funds+' 只 2019 年前成立的 A 类基金。额外复测使用 '+g.external+
    ' 只 2021 至 2023 年成立的 '+g.checkShare+' 类基金，未用于模型拟合和选参数。</p>'+
    '<div><table><thead><tr><th>模型档位</th><th>原样本发生次数</th><th>发生率</th><th>新基金发生次数</th><th>发生率</th></tr></thead><tbody>'+
    bins.map((name,i)=>{
      const a=m.bands.review.bins[i],b=m.bands.transfer.bins[i];
      return '<tr><td>'+name+'</td><td>'+a.events+' / '+count(a.n)+'</td><td>'+percent(a.events/a.n)+'</td><td>'+
        b.events+' / '+count(b.n)+'</td><td>'+percent(b.events/b.n)+'</td></tr>';
    }).join('')+'</tbody></table></div><p>新基金复测中，原始预测均值为 '+percent(m.bands.transfer.expected)+
    '，实际发生率为 '+percent(m.bands.transfer.actual)+'。页面以历史同档频率为参考。各档按训练期模型分数的三分位数划分。</p></section>';
}
const report='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>见微基金 · 六模型复测</title>'+
'<style>body{background:#f2f6f5;color:#193337;font:15px/1.85 "Segoe UI","Microsoft YaHei",sans-serif;margin:0}main{max-width:1000px;margin:auto;padding:28px 4%}header,section{background:white;border:1px solid #dfe8e7;border-radius:16px;padding:22px 28px;margin-bottom:16px}header{background:#123f40;color:white}header small{color:#a9e5d6}h1,h2,p{margin:0 0 10px}h1{font-size:26px}h2{font-size:19px}p:last-child{margin-bottom:0}strong,a{color:#007966}div{overflow:auto;margin:12px 0}table{border-collapse:collapse;width:100%;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}td,th{padding:9px;border-bottom:1px solid #e5eeec}th{background:#eef7f5}th:first-child,td:first-child{text-align:left}code{background:#ebf4f5;padding:3px}summary{cursor:pointer;color:#007966}@media(max-width:600px){section,header{padding:16px}}</style>'+
'<main><header><small>见微基金　／　短期跟踪　·　V2.1</small><h1>回撤风险可分档，涨跌方向仍待验证</h1>'+
'<p>在 '+pack.total+' 只基金、'+count(pack.observations)+' 条净值记录中，股票指数和偏股混合的风险模型均通过本轮历史复测。方向模型只用于研究。所有交易决定由用户作出。</p></header>'+
'<section><h2>相对固定发生率，预测误差降低多少？</h2>'+
'<div><table><thead><tr><th>类别</th><th>任务</th><th>训练行数</th><th>原样本复测</th><th>新基金复测</th><th>用途</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
'<p>表中百分数为 Brier 评分相对改善，按 1 − 模型均方误差 / 固定训练期发生率的均方误差计算。正值表示预测误差减小，负值表示增大。该指标衡量概率预测质量，单位与基金收益率不同。</p>'+
'<p>使用条件为原样本及新基金复测均在 2025、2026 两年降低误差，且两组误差改善量的分块重采样 95% 区间下限均大于零。</p></section>'+
pack.groups.map(section).join('')+
'<section><h2>如何解释跟踪页</h2><p>以信号日的下一有效净值为起点，连续观察 10 个更新区间，从区间内任一历史高点回落至少 5% 即记作事件。区间结束时仍有可能获得正收益。个人回撤提醒线另按过去的净值走势判断。</p>'+
'<p>短期动量研究近 20 期已上涨的基金之后是否继续上涨。超跌反弹研究近 20 期下跌且相对 60 期高点回落至少 5% 后是否回升。两项研究都用期末净值相对起点的涨跌判定。</p></section>'+
'<section><h2>数据与复核</h2><p>使用<a href="https://fund.eastmoney.com/data/fundranking.html">天天基金</a>公开净值，截至 '+pack.through+'。2018 年开始积累特征，2019–2023 年训练，2024 年按 Brier 评分选择 L2 正则强度，2025–2026 年进行历史复测。原时间段已经用于上一轮研究。新基金与原样本可能跟踪相同指数、持有相同资产。样本只覆盖当前在库的基金，有存续偏差。</p>'+
'<p>训练每 5 期采样，验证和复测每 10 期采样。按信号日期对基金记录分组，每 3 期为一个循环区块，重采样 3,000 次。复测窗口跨基金相关，频率与区间只供参考。净值被按日增长率近似调整，未计个人申赎费用及实际成交条件。</p>'+
'<details><summary>训练文件与重跑方法</summary><p>解压研究包后在 research 目录运行 <code>node train-short.mjs</code>、<code>node verify-short.mjs</code>、<code>node report-short.mjs</code>。使用本机 Node.js 24，离线重跑无需额外依赖。</p>'+
'<p>series、mixed/series、transfer/series 依次存放原指数样本、偏股混合样本和新基金样本。各自对应 universe.json 清单。偏股混合基金按代码排序后每隔一只取样。新基金按类别分别等距选 50 只。按名称过滤部分跨境产品，无法排除所有境外敞口。</p>'+
'<p>short-models.json 含标准化参数、权重与评估指标。short-results.csv.gz 保存逐次预测、结果、参考值、区间收益与最大回撤。verify-short.mjs 逐行核对误差，并为每只基金回放一个到期窗口。</p></details></section></main></html>';
await writeFile(file('六模型复测报告.html'),report);
