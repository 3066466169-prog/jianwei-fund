import {readFile,writeFile} from 'node:fs/promises';
const url=p=>new URL(p,import.meta.url);
const pack=JSON.parse(await readFile(url('value-model.json')));
const n=x=>x.toLocaleString('en-US'),pct=x=>x.toFixed(2)+'%';
const types=Object.entries(pack.groups);
const row=cells=>'<tr>'+cells.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
const table=(head,body)=>'<div><table><thead>'+row(head)+'</thead><tbody>'+body+'</tbody></table></div>';
const bands=['较低','中等','较高'];
let page=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>见微 · 概率与期望复测</title>
<style>body{background:#f2f6f5;color:#1b3637;font:15px/1.8 "Segoe UI","Microsoft YaHei",sans-serif;margin:0}main{max-width:1000px;margin:auto;padding:30px 4%}header,section{background:white;border:1px solid #dde8e6;border-radius:16px;padding:22px 26px;margin-bottom:15px}header{background:#123f40;color:white}header small{color:#9ce4ce}h1,h2,p{margin:0 0 10px}h1{font-size:24px}h2{font-size:19px}p:last-child{margin:0}a,strong{color:#007966}div{overflow:auto;margin:12px 0}table{border-collapse:collapse;width:100%;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}td{padding:9px;border-bottom:1px solid #e5eeec}thead{background:#eef7f5}td:first-child{text-align:left}code{background:#ebf4f5;padding:2px}@media(max-width:650px){section,header{padding:15px}}</style>
<main><header><small>见微基金　／　V2.2　·　截至 ${pack.through}</small><h1>回撤分档有参考价值，涨跌与期望仍有较大不确定性</h1><p>${pack.total} 只基金　·　${n(pack.records)} 条净值　·　10 期观察窗口</p></header>
<section><h2>与按基金类别使用固定历史均值相比，分档能改善预测吗？</h2>
${table(['样本','复测记录','盈利概率','收益期望','回撤风险'],types.map(([type,g])=>Object.entries(g.tests).map(([k,v])=>row([type+' · '+({review:'原组',test:'新增留出',prior:'旧版留出'})[k],n(v.count),...['positive','ev','risk'].map(m=>pct(v[m].skill*100))])).join('')).join(''))}
<p>表内数字是相对误差降低幅度，负数表示变差。基准为同类全部训练记录的发生率或均值。概率比较 Brier 评分，收益期望比较均方误差。按类别、每一组复测的两个年度都改善，且损失差的日期分块重采样 95% 区间下限为正，才视为通过。</p>
<p><strong>两类基金均只有回撤风险通过。</strong>下方两期盈利频率与平均收益用于比较情景。即便历史盈利超过一半，亏损幅度和费用仍可能让平均收益转负。</p></section>`;
for(const [name,g] of types){
 page+='<section><h2>'+name+' · 费前情景</h2><p>'+g.counts.fit+' 只训练基金，共 '+n(g.train)+' 个窗口。下表后期采用新增留出的 60 只 A 类基金。</p>'+
 table(['回撤档','时期','样本量','日期数','盈利频率','收益期望','均值 95% 区间','回撤 ≥ 5%'],bands.map((b,i)=>[g.bands[i],g.tests.test.bins[i]].map((s,j)=>row([b,j?'2025–26':'2019–24',n(s.n),s.dates,pct(s.positive*100),pct(s.ev),s.ci.map(pct).join(' 至 '),pct(100*s.risk)])).join('')).join(''))+
 '<p>基金之间共享行情。日期数比窗口数少很多，不能把每一条当作独立证据。区间描述历史均值的不确定性，单次收益可能超出该范围。</p></section>';
}
page+=`<section><h2>计算和复核方法</h2>
<p>沿用 V2.1 的风险评分和训练期三分位分档，再按基金类型和档位拟合 10 期收益经验分布与回撤发生率。2019–2024 年训练使用 348 只原基金及 200 只新增基金。2025–2026 年在训练基金、120 只新增留出基金和旧版另留的 100 只基金上分别检验。时间段在上一轮研究中用过。新增组按代码等距选样，按名称排除明显重复份额，可能仍有指数或持仓重合。</p>
<p>信号日之后第一个有效净值为起点，再观察 10 个更新区间。按股票指数原样本多数披露的工作日构造日历，每 10 期采样，跨训练截止日的窗口不纳入训练。按增长率近似调整分红，各期累计收益取至 0.001 个百分点。均值区间按信号日期分组，每次连续取 3 个日期循环重采样，共 2,000 次。</p>
<p>预览按相同档位的两段历史分别计算。C 类指数使用旧版留出的 50 只指数 C 类作后期参照。未持有时按 (1 + 区间收益) × (1 − 赎回费率) ÷ (1 + 申购费率) − 1 计算。已持有和定投中把申购费率设为零，只看现有份额。每条窗口分别扣费再统计正收益占比和算术平均。没有算实际账户盈亏、未来定投现金流或现在赎回的机会成本。缺费率用费前值。</p>
<p>来源为<a href="https://fund.eastmoney.com/Fund.html">天天基金公开净值</a>。只覆盖当前仍在库的部分场外基金，存在存续偏差。请按平台和产品文件核对交易限制与实际费率，参见<a href="https://www.csrc.gov.cn/csrc/c101954/c7606091/content.shtml">证监会销售费用规定</a>。</p>
<p>研究包中的 extra/universe.json 是新增清单，series、mixed、transfer、extra 内为各组数据。用 Node.js 24 在 research 目录依次运行 <code>node train-value.mjs</code>、<code>node verify-value.mjs</code>、<code>node report-value.mjs</code> 即可离线重跑。value-ledger.csv.gz 为各窗口明细，value-model.json 含分布与复测结果。</p></section></main></html>`;
await writeFile(url('概率与期望复测.html'),page);
