import {writeFile,readFile} from 'node:fs/promises';
import {scenario} from './value.mjs';
import {exampleFees} from '../ui/value.mjs';
const url=p=>new URL(p,import.meta.url);
const pack=JSON.parse(await readFile(url('entry-model.json')));
const pct=x=>x.toFixed(2)+'%';
let body='';
for(const [type,g] of Object.entries(pack.groups)){
 for(const h of [10,60]){
  for(const share of ['A','C']){
   if(!g[h][share])continue;
   const {buy,sell}=exampleFees(h),k=(1-sell/100)/(1+buy/100);
   const fit=scenario(g[h].fit[2],k),test=scenario(g[h][share][2],k);
   body+='<tr>'+[type+' '+share,h,pct(sell),pct(fit.ev),pct(test.ev),pct(test.positive),test.ci.map(pct).join(' 至 '),test.n+' / '+test.dates].map(v=>'<td>'+v+'</td>').join('')+'</tr>';
  }
 }
}
await writeFile(url('买入判断说明.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>见微 · 买入判断与历史检验</title>
<style>body{font:15px/1.85 system-ui,"Microsoft YaHei";background:#f3f7f6;color:#19383c;margin:0}main{max-width:1080px;margin:auto;padding:28px 4%}header,section{padding:24px;background:white;border:1px solid #e2ecea;border-radius:14px;margin-bottom:16px}header{background:#13443f;color:white}h1,h2,p{margin:0 0 12px}h1{font-size:26px}h2{font-size:19px}a,strong{color:#00745f}div{overflow:auto}table{width:100%;border-collapse:collapse;white-space:nowrap;text-align:right;font-size:14px}td,th{padding:9px;border-bottom:1px solid #e2ecea}td:first-child,th:first-child{text-align:left}th{background:#eaf6f3}</style>
<main><header><small>见微基金　／　V2.4.1　·　数据截至 ${pack.through}</small><h1>买入判断如何产生</h1>样本覆盖 ${pack.total} 只基金，${pack.records.toLocaleString('en-US')} 条净值。仅供模拟选基，不接入交易账户。</header>
<section><h2>从资金条件到买入信号</h2>
<p>选「未持有」或「已持有，判断是否加仓」，选择 10 或 60 个净值更新区间。资金需在所选期限内闲置，申购及期末赎回费率必须明确。原持仓评估和定投复核保留单独的分析方式。</p>
<p>近 20 期和 60 期均需上涨，近 20 期日涨跌的标准差不超过同类训练期中位数。同时不得触及个人回撤提醒线，10 期回撤风险必须为较低或中等。按填写费率逐窗口计算，两段历史平均净收益都需为正，且后段盈利频率须超过一半。全部满足才显示「买入」。信息不足时会注明具体原因。</p>
<p>本地规则决定信号。Agent 解释依据和反面证据。历史记录中没有明确选择期限的建议不会当作新版建议。到期复盘从下一有效净值日起算，按模拟费用同时显示费后收益。</p></section>
<section><h2>满足趋势和波动条件的历史样本</h2><p>申购费假设 0.15%，期末赎回费见表，仅供示例。训练期用 A 类，复测期用对应份额。表中仅按类型、走势和波动分组，未叠加个人提醒线和全部买入条件。</p>
<div><table><thead><tr><th>类别</th><th>期数</th><th>赎回费</th><th>训练均值</th><th>复测均值</th><th>盈利频率</th><th>复测均值 95% 区间</th><th>窗口 / 日期</th></tr></thead><tbody>${body}</tbody></table></div>
<p>平均收益为逐窗口算术均值，不是持有该基金的预期回报。每笔按 (1 + 涨跌幅) × (1 − 赎回费率) ÷ (1 + 申购费率) − 1 估算。请按持有期限、销售平台和基金文件核实费用。</p></section>
<section><h2>哪些结论还不能得出</h2>
<p><strong>本次没有证明策略能持续赚钱或跑赢同类。</strong> 2019–2024 年训练条件分布，另组基金在 2025–2026 年复测。复测结果也参与了选基条件设计，不能当作最终买入规则的独立测试。新净值才可用于后续检验。</p>
<p>每 5 期采样，区间重叠且同日多只基金可能高度相关。均值区间由日期分块重采样估计，块长为 4 或 24 个采样日期，重复 2,000 次。区间跨零时无法排除亏损。样本只涵盖仍在库的部分基金，排除部分跨市场和限持产品，净值按增长率近似处理分红。股票型回撤按 20 期日波动三分位分档，其他类型沿用原回撤模型。</p>
<p>源码及数据包中可依次运行 node train-entry.mjs、node equity-risk.mjs、node verify-entry.mjs、node report-entry.mjs。数据来自<a href="https://fund.eastmoney.com/Fund.html">天天基金</a>。本项目只是选基金的小工具。</p></section></main></html>`);
