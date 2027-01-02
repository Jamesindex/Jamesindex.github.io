window.JTAuth.ready.then(()=>{
(()=>{
'use strict';
const $=id=>document.getElementById(id),root=$('sec-market-radar'),sr=$('sec-structure-intelligence');
if(!root||!sr)return;
const esc=x=>String(x??'--').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ok=Number.isFinite,fmt=(x,n=2)=>ok(x)?x.toFixed(n):'--',pct=x=>ok(x)?(x>0?'+':'')+x.toFixed(2)+'%':'--',color=x=>!ok(x)?'jr-muted':x>0?'jr-green':x<0?'jr-red':'jr-muted',cl=(x,a,b)=>Math.max(a,Math.min(b,x));
const time=t=>t?new Intl.DateTimeFormat('zh-CN',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t*1000))+' ET':'--';
const etdate=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t*1000));
const status=t=>t===1?'多头':t===-1?'空头':t===0?'未确认':'缺数据';
let d=null,detail=null,busy=false,failed=false,selectedSector='',selected='',filter='all',period='1D',span=100,offset=0,layers={BOS:true,MSS:true,MA:true,BOLL:false,levels:true,GAP:true,FVG:true,'供需区':false,'共振区':false,volume:true,RSI:true,MACD:false};
let optionFocusAtm=false;
let lastDetail=null,chartState=null,visible=true,manualPause=false,optionStrike=null,optionEvent=null,optionShowAll=false,pendingOptionContract=null;
let fastView=null,fastRankPrior=null,fastRankMoves=new Map(),fastLeaderNote='',refreshFast=()=>{},publicRadarStatus='not_configured',privateCloudPhase='unknown';
function privateView(){return fastView&&Date.now()<=fastView.validUntil?fastView:null}
// Never promote static daily leaders to a live intraday ranking in the private cloud.
// Only a verified outside-session response may restore the historical view.
function marketView(){return privateView()||(privateCloud&&privateCloudPhase!=='closed'?null:d)}
function marketGroups(){const gs=marketView()?.groups||[];return [...gs].sort((a,b)=>((ok(b.score)?b.score:-1)-(ok(a.score)?a.score:-1))||((ok(b.change)?b.change:-999)-(ok(a.change)?a.change:-999)))}
function marketValid(g){return privateView()?ok(g.change):ok(g.score)}
function marketRankValue(g){return privateView()?g.breadth:g.score}
function marketFreshness(){const v=privateView();return v?{regime:v.state,stale:false,label:v.label}:privateCloud&&privateCloudPhase!=='closed'?{regime:'私人行情待更新',stale:true,label:'授权行情未就绪'}:freshness()}
function clearFast(){fastView=null;fastRankPrior=null;fastRankMoves.clear();fastLeaderNote=''}
function ingestFast(v){
 const age=Date.now()-Date.parse(v.asOf),phaseEnd=Number(v.phaseEnd)*1000,publicFeed=v.scope==='public_authorized',maxAge=publicFeed?4500:Math.max(30,v.intervalSec*2+10);
 if(v.status!=='observed'||!Number.isFinite(age)||age< -3000||age>maxAge*1000||!Number.isFinite(phaseEnd)||Date.now()>=phaseEnd||!ok(v.benchmarks?.QQQ?.changePct)||!v.rows||!Array.isArray(v.themes)||!v.themes.every(g=>Array.isArray(g.members))){clearFast();return}
 const key=[v.scope,v.marketDate,v.phase,v.feed].join('|'),ranked=v.themes.filter(g=>ok(g.changePct)),prev=fastRankPrior;
 if(!prev||prev.key!==key){fastRankMoves.clear();fastLeaderNote=''}
 else if(prev.asOf!==v.asOf){fastRankMoves=new Map(ranked.map((g,i)=>[g.name,prev.ranks.has(g.name)?prev.ranks.get(g.name)-i:0]));fastLeaderNote=prev.leader&&ranked[0]?.name!==prev.leader?'新晋第一 · '+(ranked[0]?.name||'--'):''}
 fastRankPrior={key,asOf:v.asOf,ranks:new Map(ranked.map((g,i)=>[g.name,i])),leader:ranked[0]?.name};
 fastView={scope:v.scope,label:(v.phase==='premarket'?'盘前':'盘中')+' · '+(v.feed==='sip_delayed'?'SIP 延迟≥15分钟':'IEX 单交易所成交')+(publicFeed?' · 定时快照 · 非实时':''),validUntil:Math.min(phaseEnd,Date.parse(v.asOf)+maxAge*1000),updatedAt:v.asOf,date:v.marketDate,coverage:v.coreCoverage,universe:v.coreTotal,up:v.up,down:v.down,flat:v.flat,qqq:v.benchmarks.QQQ.changePct,state:v.state||'数据不足',quotes:v.rows,groups:v.themes.map(g=>({...g,change:g.changePct,relative:g.relativePct})),summary:ranked[0]?ranked[0].name+'平均涨跌幅领先 · '+ranked[0].coverage+'/'+ranked[0].total+'只有效 · '+(fastLeaderNote||'盘面观察，非资金流'):'等待足够行情'};
}
// Patch nodes in place so orbit / flow animations are not recreated each tick.
function patchMarkup(el,html){
 if(!el)return;
 const focused=document.activeElement;if(el.contains(focused)&&focused?.matches?.('input,select,textarea'))return;
 const next=el.cloneNode(false);next.innerHTML=html;
 function sync(a,b){
  if(a.nodeType!==b.nodeType||a.nodeName!==b.nodeName){a.replaceWith(b.cloneNode(true));return}
  if(a.nodeType===3||a.nodeType===8){if(a.nodeValue!==b.nodeValue)a.nodeValue=b.nodeValue;return}
  if(a.nodeType!==1)return;
  for(const attr of [...a.attributes])if(!b.hasAttribute(attr.name))a.removeAttribute(attr.name);
  for(const attr of [...b.attributes])if(a.getAttribute(attr.name)!==attr.value)a.setAttribute(attr.name,attr.value);
  const ac=[...a.childNodes],bc=[...b.childNodes];
  for(let i=0;i<bc.length;i++){if(ac[i])sync(ac[i],bc[i]);else a.append(bc[i].cloneNode(true))}
  for(let i=bc.length;i<ac.length;i++)ac[i].remove();
 }
 const ac=[...el.childNodes],bc=[...next.childNodes];
 for(let i=0;i<bc.length;i++){if(ac[i])sync(ac[i],bc[i]);else el.append(bc[i].cloneNode(true))}
 for(let i=bc.length;i<ac.length;i++)ac[i].remove();
}
const empty=(s='等待真实数据')=>'<div class="jr-empty">'+esc(s)+'</div>';
const btn=(label,attr,active=false)=>'<button type="button" class="jr-btn" '+attr+' aria-pressed="'+active+'">'+esc(label)+'</button>';
const market='<div class="jr-head"><div><div class="jr-kicker">JAMES TERMINAL / MARKET VISION</div><h2>产业主线雷达 <span class="jr-sub-en">MARKET RADAR</span></h2></div><div class="jr-actions"><button id="jr-refresh">↻ 更新行情</button><button id="jr-motion" aria-pressed="false">暂停动效</button><span id="jr-motion-state" class="jr-note" aria-live="polite">动效初始化</span><a id="jr-private-link" href="#jt-login?section=sec-market-radar" title="登录授权工作台查看相对实时雷达" style="background:#062a33;border:1px solid #00e5ff;color:#7df9ff;padding:7px 10px;border-radius:6px;font-size:12px;font-weight:700;text-decoration:none">登录实时雷达 ↗</a><button id="jr-full">⛶ 全屏</button></div></div><div id="jr-status" class="jr-note">等待首次真实行情采集</div><div id="jr-premarket-link" class="jr-note" hidden>盘前行情核对：<a class="jr-option-link" href="https://www.tradingview.com/screener/" target="_blank" rel="noopener noreferrer">TradingView · Extended Hours ↗</a>（独立行情页，不计入本站雷达排名）</div><div id="jr-kpis" class="jr-kpis"></div><div class="jr-stage"><div><div class="jr-label">市场广度球 <span class="jr-sub-en">MARKET SPHERE</span></div><div class="jr-sphere"><canvas id="jr-globe" width="480" height="480" aria-label="市场广度粒子球"></canvas><div class="jr-canvas-fallback" id="jr-globe-fallback" hidden><svg viewBox="0 0 480 480" role="img" aria-label="市场星球静态兼容图"><defs><radialGradient id="jr-gf"><stop stop-color="#1f5368" stop-opacity=".5"/><stop offset="1" stop-color="#0d1928" stop-opacity=".2"/></radialGradient></defs><g transform="translate(240 240)" stroke="#5699ad" fill="none"><circle r="157" fill="url(#jr-gf)"/><ellipse rx="65" ry="157"/><ellipse rx="115" ry="157"/><ellipse rx="157" ry="65"/><ellipse rx="157" ry="115"/><ellipse rx="198" ry="79" transform="rotate(-24)" stroke-dasharray="5 6"/><path d="M-157 0H157M0-157V157" opacity=".55"/></g><text x="240" y="425" fill="#9db8cb" font-size="12" text-anchor="middle">静态兼容 · 等待动效初始化</text></svg></div><div class="jr-sphere-metrics"><span class="jr-note">核心股票池涨跌</span><strong><span id="jr-up" class="jr-green">--</span><span class="jr-muted"> / </span><span id="jr-down" class="jr-red">--</span></strong><span id="jr-breadth" class="jr-note">等待数据</span></div></div></div><div><div class="jr-label">多空能量漏斗 <span class="jr-sub-en">MARKET VORTEX</span></div><canvas id="jr-vortex" width="460" height="480" aria-label="多空状态能量漏斗"></canvas><div id="jr-vortex-fallback" class="jr-canvas-fallback" hidden><svg viewBox="0 0 460 480" role="img" aria-label="能量旋涡静态兼容图"><g transform="translate(230 240)" fill="none"><ellipse cy="-32" rx="32" ry="7.36" stroke="#50dcb1" opacity=".45"/><ellipse cy="32" rx="32" ry="7.36" stroke="#4bbcf5" opacity=".45"/><ellipse cy="-48.111111111111114" rx="38.690036527564814" ry="8.898708401339908" stroke="#50dcb1" opacity=".45"/><ellipse cy="48.111111111111114" rx="38.690036527564814" ry="8.898708401339908" stroke="#4bbcf5" opacity=".45"/><ellipse cy="-64.22222222222223" rx="49.6551122429628" ry="11.420675815881445" stroke="#50dcb1" opacity=".45"/><ellipse cy="64.22222222222223" rx="49.6551122429628" ry="11.420675815881445" stroke="#4bbcf5" opacity=".45"/><ellipse cy="-80.33333333333333" rx="63.14571072390062" ry="14.523513466497143" stroke="#50dcb1" opacity=".45"/><ellipse cy="80.33333333333333" rx="63.14571072390062" ry="14.523513466497143" stroke="#4bbcf5" opacity=".45"/><ellipse cy="-96.44444444444444" rx="78.59212054034558" ry="18.07618772427948" stroke="#50dcb1" opacity=".45"/><ellipse cy="96.44444444444444" rx="78.59212054034558" ry="18.07618772427948" stroke="#4bbcf5" opacity=".45"/><ellipse cy="-112.55555555555556" rx="95.6775719292593" ry="22.00584154372964" stroke="#50dcb1" opacity=".45"/><ellipse cy="112.55555555555556" rx="95.6775719292593" ry="22.00584154372964" stroke="#4bbcf5" opacity=".45"/><ellipse cy="-128.66666666666666" rx="114.19402337366208" ry="26.26462537594228" stroke="#50dcb1" opacity=".45"/><ellipse cy="128.66666666666666" rx="114.19402337366208" ry="26.26462537594228" stroke="#4bbcf5" opacity=".45"/><ellipse cy="-144.77777777777777" rx="133.99191473385514" ry="30.818140388786684" stroke="#50dcb1" opacity=".45"/><ellipse cy="144.77777777777777" rx="133.99191473385514" ry="30.818140388786684" stroke="#4bbcf5" opacity=".45"/><ellipse cy="-160.88888888888889" rx="154.95734326534046" ry="35.64018895102831" stroke="#50dcb1" opacity=".45"/><ellipse cy="160.88888888888889" rx="154.95734326534046" ry="35.64018895102831" stroke="#4bbcf5" opacity=".45"/><ellipse cy="-177" rx="177" ry="40.71" stroke="#50dcb1" opacity=".45"/><ellipse cy="177" rx="177" ry="40.71" stroke="#4bbcf5" opacity=".45"/><rect x="-160" y="-32" width="320" height="64" rx="4" fill="#102235" stroke="#e8c183"/><text x="0" y="-6" text-anchor="middle" fill="#9bb5c9" font-size="12">MARKET REGIME</text><text x="0" y="16" text-anchor="middle" fill="#e8c183" font-size="16">静态兼容</text></g></svg></div></div><div><div class="jr-label">产业轮动星系 <span class="jr-sub-en">SECTOR GALAXY</span> · 点主线跳生命周期</div><svg id="jr-galaxy" viewBox="0 0 380 360" role="group" aria-label="产业轮动星系"></svg></div></div><div id="jr-summary" class="jr-summary">等待数据</div><div class="jr-sub">策略机会与期权观察 <span class="jr-sub-en">STRATEGY WATCH</span></div><div id="jr-strategy"></div><div class="jr-sub" id="jr-rank-title">产业相对强度 · 全部15个方向 · 点主线看成分股</div><div id="jr-ranks" class="jr-ranks"></div><div class="jr-note jr-foot" id="jr-market-foot">动效独立于行情；粒子和连线表达参与度及选中关系，不代表可观测资金流。评分为等权、相对收益、广度、RVOL、持续性与5日趋势的可用因子加权；缺因子降级，不作完整分数比较；评分并列时按平均涨幅排序。数据非交易指令。</div>';
const structure='<div class="jr-head"><div><div class="jr-kicker">JAMES TERMINAL / QUANT ENGINE</div><h2>多周期结构分析 <span class="jr-sub-en">STRUCTURE INTELLIGENCE</span></h2></div><div class="jr-actions"><button id="js-full">⛶ 全屏</button></div></div><div id="js-status" class="jr-note">等待已完成K线</div><div id="js-kpis" class="jr-kpis"></div><details class="jr-fold" id="js-universe"><summary>股票研究范围 <span class="jr-sub-en">US EQUITY UNIVERSE</span></summary><div class="jr-universe-pools"><button type="button" data-pool="core" aria-pressed="true">核心股票</button><button type="button" data-pool="extended" aria-pressed="false">扩展观察</button><button type="button" data-pool="all" aria-pressed="false">美国上市证券</button></div><div class="jr-note" id="js-universe-info">核心参与主线评分；扩展及按需研究独立，不改变原有指数。</div><form id="js-universe-form" class="jr-controls"><input type="search" id="js-universe-query" maxlength="80" placeholder="股票代码 / 公司名称（全市场）" aria-label="股票研究搜索"><button type="submit">查询</button></form><div id="js-universe-result" aria-live="polite" class="jr-note"></div></details><div class="jr-sub">市场多空结构 <span class="jr-sub-en">MARKET STRUCTURE</span></div><div class="jr-note">按已确认日线方向分区；节点位置不是资金流、相关性或预测。点击节点联动矩阵与K线。</div><div class="jr-field" id="js-field"></div><div class="jr-sub"><details class="jr-fold jr-core-matrix" id="js-matrix-fold"><summary>核心股票矩阵 <span class="jr-sub-en">STRUCTURE MATRIX</span></summary><div class="jr-controls"><select id="js-sector" aria-label="产业筛选"></select><select id="js-filter" aria-label="结构筛选"><option value="all">全部结构</option><option value="bull">多头</option><option value="bear">空头</option><option value="neutral">未确认</option><option value="mss">最新MSS</option><option value="lowwatch">低位结构观察</option><option value="missing">缺失或滞后</option></select><input id="js-search" placeholder="搜索代码" aria-label="股票代码搜索" type="search"></div><div id="js-matrix" class="jr-matrix"></div></details></div><div class="jr-sub">专业K线下钻 <span class="jr-sub-en">STRUCTURE ANALYSIS</span></div><div class="jr-controls"><select id="js-symbol" aria-label="选择股票"></select><button data-period="1D" aria-pressed="true">日线</button><button data-period="1W" aria-pressed="false">周线</button><button disabled title="尚无经过校验的分钟级OHLCV">1H · 待接入</button><button disabled title="尚无经过校验的分钟级OHLCV">15M · 待接入</button><button id="js-prev">← 历史</button><button id="js-next">近期 →</button><button id="js-in">＋ 放大</button><button id="js-out">－ 缩小</button><button id="js-reset">复位</button></div><div id="js-layers" class="jr-controls"></div><div id="js-chartstatus" class="jr-note"></div><div class="jr-detail-grid"><div class="jr-chart"><div id="js-ohlc" class="jr-note">等待K线</div><svg id="js-chart" viewBox="0 0 900 530" role="img" aria-label="K线成交量和技术指标"></svg></div><aside class="jr-chart-side" aria-label="技术指标及关键价格区域"><div class="jr-chart-side-content"><div id="js-metrics" class="jr-metrics"></div><div id="js-risk" class="jr-summary"></div><div id="js-imbalance-summary" class="jr-imbalance"></div></div></aside></div><details class="jr-fold jr-imbalance-wide" id="js-imbalance-detail"><summary>缺口与技术共振详情</summary><div id="js-imbalance-table"></div></details><details class="jr-fold" id="js-scanner"><summary>股票技术筛选 <span class="jr-sub-en">TECHNICAL SCANNER</span></summary><div class="jr-controls"><select id="js-scan-pool" aria-label="筛选股票池"><option value="core">核心研究池</option><option value="extended">扩展观察池</option><option value="combined">全部已纳入研究池</option></select><select id="js-scan-filter" aria-label="技术扫描条件"><option value="gap">接近未回补 GAP</option><option value="fvg">接近未回补 FVG</option><option value="confluence">技术共振</option><option value="ma20w">接近20周均线</option><option value="low">接近52周低点</option><option value="mss">低位看涨MSS</option><option value="break">放量结构突破</option></select><span class="jr-note">阈值：0.5×日ATR；确认日线 · 不额外请求行情</span></div><div id="js-scan-result"></div></details><details class="jr-fold" id="js-options"><summary>策略与期权工作台 <span class="jr-sub-en">OPTIONS INTELLIGENCE</span></summary><div id="js-option-strategy"><p class="jr-note">策略分组卡片见上方产业主线雷达「策略机会与期权观察」，此处不重复展示；下方为选中标的合约研究。<a href="#jr-strategy">查看策略卡片 ↑</a></p></div><div class="jr-sub jr-option-research" id="js-option-research">合约研究 · 选中标的</div><div id="js-options-body"></div><div class="jr-option-controls-row"><details class="jr-option-import" id="js-option-import"><summary>本地数据管理</summary><div class="jr-note">仅导入有权用于本人研究的行情。支持单只或最多16只的批量快照，本站代码只在当前页面内存计算，不上传、不写入服务器；刷新需重新导入。请勿导入密钥或账户资料。</div><div class="jr-controls"><label class="jr-btn">导入期权快照 / 批量 JSON<input type="file" id="js-option-file" accept=".json,application/json" class="jr-file"></label><button type="button" id="js-option-export" hidden>导出全部期权快照</button><button type="button" id="js-option-clear">清除当前标的数据</button><a class="jr-option-link" href="./assets/jt-options-format.json" download>数据格式</a></div></details><div class="jr-controls" id="js-option-filters"><select id="js-option-horizon" aria-label="到期范围"><option value="all">所有到期</option><option value="near">30天以内</option><option value="mid">31–364天</option><option value="leaps">365天及以上 · LEAPS观察</option></select><select id="js-option-expiry" aria-label="期权到期日"></select><select id="js-option-side" aria-label="合约方向"><option value="all">Call + Put</option><option value="call">Call</option><option value="put">Put</option></select></div></div><div id="js-option-result"></div><div id="js-option-error" class="jr-note" role="status"></div></details><div class="jr-sub">周期共振矩阵 <span class="jr-sub-en">MULTI-TIMEFRAME MATRIX</span></div><div id="js-table" class="jr-tablewrap"></div><div class="jr-sub">产业结构健康度 <span class="jr-sub-en">SECTOR HEALTH</span></div><div id="js-health"></div><div class="jr-sub">主线切换历史 <span class="jr-sub-en">ROTATION TRACKER</span></div><div id="js-history" class="jr-history"></div><div class="jr-sub">已确认结构事件与风险 <span class="jr-sub-en">SIGNAL STREAM</span></div><div id="js-signals" class="jr-tablewrap"></div><div class="jr-sub">功能与数据状态 <span class="jr-sub-en">DATA & FEATURE STATUS</span></div><div id="js-features" class="jr-features"></div><div class="jr-note jr-foot">BOS/MSS 使用独立实现：左右各2根已收盘K线确认波段，收盘突破有效结构位，首次方向为BREAK，后续同向BOS、反向MSS；标记于确认事件日期而非回填为实时信号。非 clusterbreak 完整移植。结构参考位不是自动止损或交易建议。</div>';
root.innerHTML=market;
const tabs=[['overview','结构总览',[1,2]],['chart','专业K线',[3]],['matrix','周期共振',[4]],['rotation','产业轮动',[5,6]],['signals','信号预警',[7]],['features','功能状态',[8]]];
let activeTab='overview';
const chunks=structure.split(/(?=<div class="jr-sub">)/);
if(chunks.length!==9){console.error('Structure panel contract',chunks.length);sr.innerHTML=structure}else{
const footIndex=chunks[8].indexOf('<div class="jr-note jr-foot">');
const foot=chunks[8].slice(footIndex);chunks[8]=chunks[8].slice(0,footIndex);
sr.innerHTML=chunks[0]+'<div class="jr-tabbar" role="tablist" aria-label="结构分析工作台">'+tabs.map(([k,n])=>'<button type="button" role="tab" id="js-tab-'+k+'" aria-controls="js-pane-'+k+'" data-jr-tab="'+k+'" aria-selected="'+(k===activeTab)+'">'+n+'</button>').join('')+'</div>'+tabs.map(([k,n,ids])=>'<div class="jr-tabpane" id="js-pane-'+k+'" role="tabpanel" aria-labelledby="js-tab-'+k+'" '+(k===activeTab?'':'hidden')+'>'+ids.map(i=>chunks[i]).join('')+'</div>').join('')+foot;}
function showTab(k){if(!tabs.some(t=>t[0]===k))return;activeTab=k;for(const [key] of tabs){$('js-tab-'+key).setAttribute('aria-selected',String(key===k));$('js-pane-'+key).hidden=key!==k}renderStructure();if((k==='chart'||k==='features')&&(!detail||lastDetail!==d?.detailVersion))refresh()}
sr.addEventListener('click',e=>{const t=e.target.closest('[data-jr-tab]');if(t)showTab(t.dataset.jrTab)});
sr.addEventListener('keydown',e=>{const t=e.target.closest('[data-jr-tab]');if(!t||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();let i=tabs.findIndex(x=>x[0]===t.dataset.jrTab);i=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;showTab(tabs[i][0]);$('js-tab-'+tabs[i][0]).focus()});

function kpi(n,v,cls=''){return '<div class="jr-kpi"><small>'+esc(n)+'</small><b class="'+cls+'">'+esc(v)+'</b></div>'}
function liveValid(){const stamps=Object.values(d?.stocks||{}).map(x=>x.quoteTs).filter(ok);return d?.mode==='intraday'&&d?.session&&stamps.length>0&&Date.now()/1000<=d.session.close+900&&Date.now()/1000>=d.session.open&&Date.now()/1000-Math.min(...stamps)<=5400}
function freshness(){
 const now=Date.now()/1000,ss=d?.sessions||[d?.session].filter(Boolean),cur=ss.find(s=>s.open<=now&&now<=s.close),last=ss.filter(s=>s.close<=now).sort((a,b)=>b.close-a.close)[0];
 const stamps=Object.values(d?.stocks||{}).map(s=>s.quoteTs).filter(ok),age=stamps.length?Math.max(0,Math.floor((now-Math.max(...stamps))/60)):null;
 const pre=ss.find(s=>s.open-19800<=now&&now<s.open);
 if(pre)return {label:'盘前 · 今日快照未就绪 · '+(d?.date||'--')+' 历史参考',age:null,stale:true,regime:'盘前待更新'};
 if(d?.mode==='intraday'){
  if(cur&&d?.session?.date===cur.date&&age!==null)return {label:age<=60?'盘中有效 · 非实时':age<=90?'行情延迟':'行情滞后',age,stale:age>90,regime:age>90?'行情滞后':d.state};
  if(!cur&&last?.date===d?.date)return {label:'已收盘 · 日线待确认',age,stale:true,regime:'已收盘'};
  return {label:'历史盘中快照 · 等待新行情',age,stale:true,regime:'历史快照'};
 }
 if(d?.mode==='daily'){
  const expected=[last&&now>=last.close+2700?last.date:null,expectedStructureDay()].filter(Boolean).sort().at(-1);
  if(expected&&d.date!==expected)return {label:'日线滞后 · 等待补采',age:null,stale:true,regime:'日线滞后'};
  return {label:cur?'盘中待更新 · 上日收盘数据':'休市 · 收盘数据已确认',age:null,stale:!!cur,regime:cur?'盘中待更新':'收盘已确认'};
 }
 return {label:'等待数据',age:null,stale:true,regime:'待采集'};
}
function effective(){const f=freshness();return f.label+(f.age===null?'':' · 报价距今 '+f.age+' 分钟')}
function groups(){return d?.groups||[]}
function expectedStructureDay(){return [d?.expectedDate,window.jtDataCalendar?.expectedDay].filter(Boolean).sort().at(-1)||null}
function stockRows(){const rows=d?.stocks||{},due=expectedStructureDay();if(!due||d?.expectedDate===due)return rows;return Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,{...v,structureFresh:false}]))}
window.addEventListener('jt:calendar-ready',()=>{if(d)renderAll()});
function chooseSector(name){if(privateView()&&name&&!groups().some(x=>x.name===name)){selectedSector=name;renderMarket(true);return}if(activeTab!=='overview')showTab('overview');selectedSector=name;const g=groups().find(x=>x.name===name);if(g&&!g.members.includes(selected)){selected=g.leader||g.members[0]||'';offset=0;optionStrike=null;optionEvent=null;optionShowAll=false;$('js-option-expiry').value='';$('js-option-side').value='all';announceSymbol('sector')}renderAll()}
let lastAnnounce={symbol:'',prev:'',at:0};function announceSymbol(source,prev=''){if(selected){lastAnnounce={symbol:selected,prev,at:Date.now()};window.dispatchEvent(new CustomEvent('jt:symbol-selected',{detail:{symbol:selected,source}}))}}

// jt-observation-pool-v1: overlay only for explicit selected-symbol research.
// stockRows(), GROUPS, market ranks and strategies stay core-only. Scanner has its own explicitly selected scope.
let observationView={groups:{},stocks:{},expectedDate:null};
const manualDetails=new Map();
function observationMember(symbol){return Object.values(observationView.groups).some(items=>Array.isArray(items)&&items.some(x=>x.symbol===symbol));}
function selectedDetail(symbol){return detail?.stocks?.[symbol]||manualDetails.get(symbol)||(observationMember(symbol)?observationView.stocks?.[symbol]:null);}
function researchRow(symbol){
 if(stockRows()[symbol])return stockRows()[symbol];
 if(!observationMember(symbol))return null;
 const v=selectedDetail(symbol),b=v?.bars||[],i=v?.indicators||{};
 return {price:b.at(-1)?.[4]??null,change:b.length>1&&b.at(-2)[4]>0?(b.at(-1)[4]/b.at(-2)[4]-1)*100:null,date:v?.date??null,quoteTs:null,
  structureFresh:!!v?.date&&v.date===d?.expectedDate,rsi:i.rsi??null,ret5:i.ret5??null,trend:v?.day?.trend??null};
}
window.addEventListener('jt:observation-data',e=>{
 const v=e.detail;if(!v||!v.groups||!v.stocks)return;
 observationView={groups:v.groups,stocks:v.stocks,expectedDate:v.expectedDate};
 if(observationMember(selected))renderStructure();
 renderScanner();
});
window.addEventListener('jt:open-observation',e=>{
 const symbol=e.detail?.symbol;
 if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol||'')||!observationMember(symbol))return;
 openStructure(symbol);
 selectUniverseSymbol(symbol);
});

function chooseSymbol(s,openOptions=true){if(!s||(!stockRows()[s]&&!privateView()?.quotes?.[s]&&!selectedDetail(s)&&!observationMember(s)&&!(privateCloud&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(s))))return;const g=groups().find(x=>x.name===selectedSector);if(g&&!g.members.includes(s))selectedSector='';if(selected!==s){pendingOptionContract=null;optionStrike=null;optionEvent=null;optionShowAll=false;$('js-option-expiry').value='';$('js-option-side').value='all';}const prev=selected;selected=s;offset=0;if(privateCloud&&openOptions)$('js-options').open=true;showTab('chart');try{renderMarket()}catch(e){console.error(e)}announceSymbol('radar',prev);if(openOptions)requestSelectedOption(true);renderOptions()}
window.addEventListener('jt:tv-symbol-selected',e=>{const s=e.detail?.symbol;if(!s||s===selected)return;// Only an echo of the previous symbol right after our own announce is
 // suppressed; an explicit user pick (source:'user') always syncs back.
 if(e.detail?.source!=='user'&&Date.now()-lastAnnounce.at<3000&&lastAnnounce.symbol===selected&&s===lastAnnounce.prev)return;chooseSymbol(s)});
// 工作台入口（Jen 2026-12-19：醒目且可跳）：正式页直跳私人云并带代码，私人云原地展开该股工作台
const privateWorkbenchUrl=(symbol,horizon)=>'#jt-login?symbol='+encodeURIComponent(symbol||'')+'&workbench=1&horizon='+(horizon==='leaps'?'leaps':'all')+'#sec-structure-intelligence';
let deepWorkbench=(()=>{try{const q=new URLSearchParams(location.search),s=(q.get('symbol')||'').toUpperCase();return q.get('workbench')==='1'&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(s)?{symbol:s,horizon:q.get('horizon')==='leaps'?'leaps':'all'}:null}catch{return null}})();
function openWorkbench(symbol,horizon){
 if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol||''))return;
 if(!privateCloud&&!privateLocalToken){window.JTAuth.login({symbol,horizon});return}
 chooseSymbol(symbol);if(selected!==symbol)return;sr.classList.remove('section-collapsed');
 $('js-option-horizon').value=horizon==='leaps'?'leaps':'all';$('js-options').open=true;renderOptions();if(selected===symbol)queueSummary(selected);
 requestAnimationFrame(()=>{$('js-options').open=true;$('js-options-body').scrollIntoView({behavior:'smooth',block:'start'})});
}
window.addEventListener('jt:open-workbench',e=>openWorkbench(e.detail?.symbol,e.detail?.horizon));
// 个股先结构（Jen 2026-12-19）：同步该股到多周期结构（专业K线），不自动展开期权工作台
function openStructure(symbol){
 if(!symbol)return;
 chooseSymbol(symbol,false);if(selected!==symbol)return;
 sr.classList.remove('section-collapsed');$('js-options').open=false;
 requestAnimationFrame(()=>sr.scrollIntoView({behavior:'smooth',block:'start'}));
}
window.addEventListener('jt:open-structure',e=>openStructure(e.detail?.symbol));
const strategyNames={TSLA:'特斯拉',AAPL:'苹果',MSFT:'微软',NVDA:'英伟达',GOOGL:'谷歌',GOOG:'谷歌',AMZN:'亚马逊',META:'Meta',AVGO:'博通',AMD:'AMD',SPY:'标普500ETF',QQQ:'纳斯达克100ETF',MU:'美光科技',ORCL:'甲骨文',PLTR:'Palantir',TSM:'台积电'};
// Age is time since provider timestamp/snapshot, not measured transport latency.
function optionAgeLabel(ts){
 const n=Date.parse(ts),age=Date.now()-n;
 if(!Number.isFinite(n)||age<0)return '时间待确认';
 const m=Math.floor(age/60000);
 return m>=1440?Math.floor(m/1440)+'天前':m>=60?Math.floor(m/60)+'小时'+(m%60)+'分钟前':m===0?'不足1分钟前':m+'分钟前';
}
function optionFeedLabel(c){return c?.feed==='indicative'?'成交延迟15分钟 · 参考报价':'导入快照 · 延迟未核实'}
function optionSnapshotLabel(c,symbol=selected){
 if(privateCloud&&!c)return optionDemandStatus.get(symbol)||'云端按需采集';
 if(!c)return privateLocalToken?(optionProgress.get(symbol)||optionDemandStatus.get(symbol)|| (privateConfigured.has(symbol)?'本机采集 · 等待快照':'打开工作台 · 按需采集')):(location.hostname.endsWith('.chatgpt.site')?'仅支持手动导入 · 云端无期权接口':(publicOptionStatus==='observed'||publicOptionStatus==='partial_or_failed'?(publicOptionSymbols.has(symbol)?'授权期权 · 等待有效快照':'非定时采集标的 · 可导入'):'未登录不展示授权期权 · 登录后在本站查看'));
 if(c.cloudMarketAt!=null){
  const ts=c.cloudMarketAt;
  return optionFeedLabel(c)+(ts?' · 最新行情 '+new Date(ts).toISOString()+(Date.now()-ts>20*60000?' · 历史快照':''):' · 行情时间未知');
 }
 const quotes=c.contracts.map(x=>Date.parse(x.quoteAt)).filter(Number.isFinite);
 const latest=quotes.length?Math.max(...quotes):null;
 return optionFeedLabel(c)+' · '+(latest===null?'报价时间未知':'报价 '+optionAgeLabel(latest)+(Date.now()-latest>30*60000?' · 历史快照':''))+' · 采集 '+optionAgeLabel(c.asOf);
}
// Keep collapse preferences per board, including across data refreshes and reloads.
const strategyCollapse=new Map();
function strategyClosed(host,tone){
 const key=host.id+':'+tone;
 if(!strategyCollapse.has(key)){
  let closed=false;try{closed=localStorage.getItem('jt.strategy.closed.'+key)==='1'}catch{}
  strategyCollapse.set(key,closed);
 }
 return strategyCollapse.get(key);
}
function setStrategyClosed(host,tone,closed){
 const key=host.id+':'+tone;strategyCollapse.set(key,closed);
 try{localStorage.setItem('jt.strategy.closed.'+key,closed?'1':'0')}catch{}
}
const strategyGroupMeta={current:{open:'展开研究 ▾',closed:'收起研究 ▴',stage:''},bull:{open:'展开主线 ▾',closed:'收起主线 ▴',stage:'对应扩散/过热'},bear:{open:'展开回调 ▾',closed:'收起回调 ▴',stage:'对应分化/转弱'},neutral:{open:'展开低位 ▾',closed:'收起低位 ▴',stage:'对应退潮后低位修复'}};
function strategyGroup(host,tone,title,rule,body){
 const id=host.id+'-group-'+tone,closed=strategyClosed(host,tone),meta=strategyGroupMeta[tone]||{open:'展开详情 ▾',closed:'收起 ▴',stage:''};
 return '<div class="jr-strategy-group"><button type="button" class="jr-strategy-title jr-strategy-title-'+tone+'" data-strategy-collapse="'+tone+'" aria-controls="'+id+'" aria-expanded="'+(!closed)+'"><span class="jr-strategy-title-text">'+esc(title)+'</span>'+(meta.stage?'<span class="jr-strategy-stage">'+esc(meta.stage)+'</span>':'')+(rule?'<small>'+esc(rule)+'</small>':'')+'<span class="jr-strategy-pill" aria-hidden="true">'+(closed?meta.open:meta.closed)+'</span></button><div id="'+id+'" class="jr-strategy-group-body"'+(closed?' hidden':'')+'>'+body+'</div></div>';
}
function strategyCollapseClick(e){
 const host=e.currentTarget,b=e.target.closest('[data-strategy-collapse],[data-strategy-collapse-all]');
 if(!b||!host.contains(b))return;
 const apply=(button,closed)=>{
  setStrategyClosed(host,button.dataset.strategyCollapse,closed);
  button.setAttribute('aria-expanded',String(!closed));
  const pill=button.querySelector('.jr-strategy-pill'),meta=strategyGroupMeta[button.dataset.strategyCollapse];if(pill)pill.textContent=closed?(meta?.open||'展开详情 ▾'):(meta?.closed||'收起 ▴');
  const body=$(button.getAttribute('aria-controls'));if(body)body.hidden=closed;
 };
 if(b.hasAttribute('data-strategy-collapse-all')){
  const buttons=[...host.querySelectorAll('[data-strategy-collapse]')],closed=buttons.length>0&&buttons.every(button=>button.getAttribute('aria-expanded')==='true');
  buttons.forEach(button=>apply(button,closed));
 }else apply(b,b.getAttribute('aria-expanded')==='true');
 const all=host.querySelector('[data-strategy-collapse-all]');
 if(all){const btns=[...host.querySelectorAll('[data-strategy-collapse]')],open=btns.filter(b=>b.getAttribute('aria-expanded')==='true').length;all.textContent=(open===btns.length&&btns.length?'全部收起':'全部展开')+' · 已展开 '+open+'/'+btns.length}
}
// A malformed stats shape for one symbol must degrade that row's option
// fields to --, never abort the whole strategy render and freeze the pinned
// current-research group on the previous symbol.
function safeOptionStats(fn){try{return fn()}catch(e){console.error(e);return null}}
function renderStrategyBase(onlyMarket=false){
 const hosts=[$('jr-strategy')].filter(Boolean); // strategy cards render once (radar); structure workbench keeps contract research only
 for(const host of hosts){
 const live=host.id==='jr-strategy'?privateView():null,view=host.id==='jr-strategy'?marketView():d;
 // For existing research symbols, merge live quotes with confirmed daily structure.
 // Expanded symbols remain available in the rank and scanner until chart history exists.
 const stocks=live?Object.fromEntries(Object.entries(stockRows()).filter(([k])=>live.quotes[k]).map(([k,x])=>[k,{...x,price:live.quotes[k].price,change:live.quotes[k].changePct}])):view?stockRows():{};
 const rows=Object.entries(stocks).filter(([k,x])=>x.structureFresh&&ok(x.change)&&ok(x.price)&&ok(view?.qqq));
 const groupsForStrategy=[
 ['主线领涨 · 趋势跟踪','相对QQQ ≥2个百分点，正收益','bull',rows.filter(([k,x])=>x.change>0&&x.change-view.qqq>=2).sort((a,b)=>b[1].change-a[1].change)],
 ['回调观察 · 结构修复','收益≤-1%，RSI≤45','bear',rows.filter(([k,x])=>x.change<=-1&&ok(x.rsi)&&x.rsi<=45).sort((a,b)=>a[1].rsi-b[1].rsi)],
 ['低位观察 · 风险评估','已确认低位结构标签，不代表底部','neutral',rows.filter(([k,x])=>x.lowWatch&&ok(x.lowWatch.rangePosition)).sort((a,b)=>a[1].lowWatch.rangePosition-b[1].lowWatch.rangePosition)]];
 function oiStatusLabel(sum){if(!sum)return '';const m={ok:'OI '+(sum.oiDate||'--'),stale_cache:'OI 旧缓存 '+(sum.oiDate||'--'),partial_deadline:'OI 部分采集 '+(sum.oiDate||'--'),summary_cache_miss:'摘要未查询 OI · 工作台按需采集',unavailable:'OI 暂不可用',empty:'OI 无数据'};return m[sum.oiStatus]||(sum.oiDate?'OI '+sum.oiDate:'')}
 function atmSubLabel(v){const q={near_expiry:'近到期口径',wide_spread:'价差宽',high_iv:'IV偏高'};const flags=(v.atmQuality||[]).map(x=>q[x]).filter(Boolean);return (v.iv30Method==='nearest_atm_estimate_no_spot'?'样本 IV（无标的价）':'ATM IV')+(v.atmDays!=null?'('+v.atmDays+'天)':'')+' '+(ok(v.atmIv)?fmt(v.atmIv*100)+'%':'--')+' · 价差 '+(ok(v.atmSpreadPct)?fmt(v.atmSpreadPct,1)+'%':'--')+(flags.length?' · ⚠'+flags.join('/'):'')}
 function anomalyShort(a){if(!a)return '';return String(a.expiry||'').slice(2)+' $'+fmt(a.strike,2)+(a.type==='call'?'C':'P')}
 function row(k,x,tone,label){
  const c=optionCache.get(k),sum=summaryCache.get(k),o=safeOptionStats(()=>T?.strategyOptionStats(c)),iv30=safeOptionStats(()=>T?.optionIV30(c))||(sum&&Number.isFinite(sum.iv30)?{iv:sum.iv30}:null),changes=safeOptionStats(()=>T?.optionChanges(optionPrevious.get(k),c)),ref=c&&(c.collectionDateET||c.marketDate),current=ref&&ref===view?.date,tag=c?(current?'同日快照':'历史快照 '+ref):sum?'云端摘要 '+sum.collectionDateET:privateCloud?'摘要排队加载':'未登录 · 授权后可查看';
  // Public page with no authorized/imported options: collapse per-card
  // IV/ATM '--' and login prompts into the one unified note above.
  // Private cloud / local token / authorized / imported paths unchanged.
  const publicNoOptions=!privateCloud&&!privateLocalToken&&!c&&!sum&&!['observed','partial_or_failed'].includes(publicOptionStatus)&&!location.hostname.endsWith('.chatgpt.site');
  const rsi=ok(x.rsi)?cl(x.rsi,0,100):null,relative=ok(x.change)&&ok(view?.qqq)?x.change-view.qqq:null;
  const latest=changes?.rows?.[0],observed=latest?String(latest.expiry||'').slice(2)+' $'+fmt(latest.strike,2)+(latest.type==='call'?'C':'P'):null;
  const note=latest?(latest.freshTrade?'最近成交刷新':'报价变化')+' · '+observed:c?'已载入期权快照 · '+(c.contracts?.length??0)+' 份合约':sum?'云端摘要 · '+sum.contracts+' 份合约 · 报价年龄 '+(sum.quoteAgeSec==null?'--':Math.round(sum.quoteAgeSec/60)+'分钟'):privateCloud?(summaryStatus.get(k)==='loading'?'摘要加载中':summaryStatus.get(k)||'等待摘要加载'):'登录后查看期权摘要';
  // Snapshot observations are not order-flow alerts. Only recent, verified timestamps receive motion.
  const eventTs=latest&&(latest.freshTrade?latest.tradeAt:latest.quoteAt),eventMs=Date.parse(eventTs),ageMs=Date.now()-eventMs;
  const recent=!!latest&&Number.isFinite(eventMs)&&ageMs>=0&&ageMs<=30*60000;
    const stamp=Number.isFinite(eventMs)?new Intl.DateTimeFormat('zh-CN',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(eventMs))+' ET':'';
  const eventLabel=latest?(latest.freshTrade?'最近成交刷新':'报价变化'):'';
  const sizeKnown=latest?.freshTrade&&ok(latest.lastTradeSize)&&latest.lastTradeSize>0;
  const topAnomaly=c?c.anomalies?.[0]:sum?.topAnomaly;const ratio=latest?safeOptionStats(()=>T?.contractVolOI(c,latest)):(topAnomaly&&Number.isFinite(topAnomaly.volOi)?{value:topAnomaly.volOi,date:topAnomaly.oiDate,volumeDate:topAnomaly.volumeDate,kind:'delayed_volume_dated_oi'}:null),sampleRatio=ratio||latest||topAnomaly?null:o?.sample;
  const magnitude=ratio?(ratio.value>50?'>50x · OI极小':fmt(ratio.value,2)+'x'):ok(sampleRatio?.volOi)?fmt(sampleRatio.volOi,2)+'x':'--';
  const magnitudeMarkup='<div class="jr-event-magnitude '+(ratio?'trade':'muted')+'"><small>量/OI 延迟'+(sampleRatio?' · 样本 '+esc(String(sampleRatio.date||'').slice(5)||'--'):'')+(ratio?.kind==='completed_day'?' · '+esc(String(ratio.date||'').slice(5)||'--'):'')+'</small><div class="jr-event-number"><span class="jr-event-reticle" aria-hidden="true"><i></i></span><strong title="'+esc(ratio?'该合约成交量日期 '+(ratio.volumeDate||ratio.date)+' / OI 日期 '+ratio.date:sampleRatio?'成对样本成交量/同日OI · '+sampleRatio.pairs+'对 · '+sampleRatio.date:'该合约缺少同日有效成交量或持仓量')+'">'+esc(magnitude)+'</strong></div></div>';
  const oiMiss=!c&&sum&&['summary_cache_miss','unavailable','empty'].includes(sum.oiStatus);
  const eventMarkupRaw='<div class="jr-event '+(latest?(recent?'jr-event-fresh':'jr-event-history'):'jr-event-quiet')+'" data-event-kind="'+(latest?(latest.freshTrade?'trade':'quote'):topAnomaly?'anomaly':'none')+'"><div class="jr-event-content"><span class="jr-event-head"><i aria-hidden="true"></i><span>期权异动雷达</span></span>'+(latest?'<button type="button" class="jr-event-contract" data-strategy-symbol="'+esc(k)+'" data-strategy-options="1" data-event-contract="'+esc(latest.contract)+'" title="在K线上定位所选合约">'+esc(observed)+'</button><small class="jr-event-time">'+esc(recent?eventLabel:'历史 · '+eventLabel)+' · '+esc(stamp)+'</small><small>'+esc(optionAgeLabel(eventTs))+(sizeKnown?' · 最近一笔 '+fmt(latest.lastTradeSize,0)+' 张':'')+'</small>':topAnomaly?'<button type="button" class="jr-event-contract" data-strategy-symbol="'+esc(k)+'" data-strategy-options="1" data-event-contract="'+esc(topAnomaly.contract)+'" title="在工作台查看该异动合约">'+esc(anomalyShort(topAnomaly))+'</button><small>量能异动 · 延迟 · 量 '+(ok(topAnomaly.volume)?fmt(topAnomaly.volume,0):'--')+(ok(topAnomaly.oi)?' · OI '+fmt(topAnomaly.oi,0)+'（'+esc(topAnomaly.oiDate||'--')+'）':'')+'</small><small>'+esc(oiStatusLabel(c?{oiStatus:c.volumeOi?.oiStatus,oiDate:c.volumeOi?.oiDate}:sum)||'参与度观察 · 非资金流')+'</small>':'<b>'+esc(note)+'</b><small>'+esc(c?(c.volumeOi?.currentVolumeCoverage===0?'非采集日成交量 · 历史参考':changes?'未达到快照变化条件':'等待下一份可比快照'):oiMiss?'OI 暂缺 · 量/OI 待确认':'暂无期权快照')+'</small>')+'</div>'+magnitudeMarkup+'</div>';
  const dupGroups=(strategyMembership.get(k)||[]).filter(g=>g!==label);
  const dupNote=dupGroups.length?'<small>同时入选「'+esc(dupGroups.join(' / '))+'」：分组口径不同（见各组标题规则），同一标的在多组出现不重复计数</small>':'';
  const eventMarkup=publicNoOptions?'':eventMarkupRaw;

  const desc=tone==='bull'?'相对QQQ '+(ok(relative)?fmt(relative)+' pp':'--')+' · 趋势观察':tone==='bear'?'回调观察 · RSI '+fmt(rsi,1)+' · 核查基本面与支撑':'结构观察 · RSI '+fmt(rsi,1);
  return '<div class="jr-strategy-row jr-strategy-v6" data-strategy-row="'+esc(k)+'"><div class="jr-st-name"><button type="button" class="jr-strategy-symbol" data-strategy-symbol="'+esc(k)+'" title="点开 '+esc(k)+' 当前研究" style="background:none;border:none;padding:0;color:#7df9ff;font:inherit;font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:3px">'+esc(k)+'</button><small>'+esc(strategyNames[k]||'')+'</small></div><div class="jr-st-tag"><span class="jr-strategy-tag '+tone+'">'+esc(label)+'</span></div><div class="jr-st-price" aria-label="价格及涨跌"><b>'+ (ok(x.price)?'$'+fmt(x.price):'--')+'</b><strong class="'+color(x.change)+'">'+pct(x.change)+'</strong></div><div class="jr-st-relative" aria-label="相对QQQ"><b class="'+color(relative)+'">'+(ok(relative)?(relative>0?'+':'')+fmt(relative)+' pp':'--')+'</b><small>相对QQQ</small></div><div class="jr-st-rsi"><small>RSI</small><b>'+fmt(rsi,1)+'</b><span class="jr-st-meter" role="meter" aria-label="RSI" aria-valuemin="0" aria-valuemax="100" '+(rsi===null?'':'aria-valuenow="'+rsi+'"')+'><i style="width:'+(rsi??0)+'%"></i></span></div><div class="jr-st-iv">'+(publicNoOptions?'<small>期权 IV30 / ATM</small><b>见上方统一说明</b>':'<small>'+(sum?.iv30Method==='nearest_atm_estimate_no_spot'&&!c?'IV30 · 样本估算':'IV30 · 估算')+'</small><b>'+(ok(iv30?.iv)?fmt(iv30.iv*100)+'%':'--')+'</b><small>'+(c?('C/P '+(ok(o?.cp)?fmt(o.cp)+'x':ok(o?.sample?.cp)?fmt(o.sample.cp)+'x · 样本':'--')):sum?atmSubLabel(sum):'ATM --')+'</small>')+'</div><div class="jr-st-observation">'+eventMarkup+(publicNoOptions?'':'<small>'+esc(tag)+'</small><small class="jr-option-age">'+esc(optionSnapshotLabel(c,k))+'</small>')+'<small>'+esc(desc)+'</small>'+dupNote+'<small>'+esc(x.structureFresh?'结构日期 '+(x.date||'--'):'历史结构 / 待验证 · '+(x.date||'--'))+'</small></div><div class="jr-st-actions"><button type="button" class="jr-workbench-btn" data-strategy-symbol="'+esc(k)+'" data-strategy-options="1" title="'+(privateCloud||privateLocalToken?'打开 '+esc(k)+' 期权工作台':'登录后在本站打开 '+esc(k)+' 期权工作台')+'">工作台 '+(privateCloud||privateLocalToken?'↓':'↗')+'</button><button type="button" class="jr-leaps-btn" data-strategy-symbol="'+esc(k)+'" data-strategy-options="leaps">查LEAPS</button></div></div>'
 }
 const label={bull:'主线领涨',bear:'回调观察',neutral:'低位观察'};
  const pinned=selected?[selected,researchRow(selected)||{price:privateView()?.quotes?.[selected]?.price??null,change:privateView()?.quotes?.[selected]?.changePct??null,rsi:null,structureFresh:false}]:null;
  const categories=groupsForStrategy.map(([name,rule,tone,list])=>[name,rule,tone,list.filter(([k])=>k!==pinned?.[0])]);
  const strategyMembership=new Map();categories.forEach(([name,rule,tone,list])=>list.slice(0,12).forEach(([k])=>strategyMembership.set(k,[...(strategyMembership.get(k)||[]),label[tone]])));
  const publicNoOptionsAll=!privateCloud&&!privateLocalToken&&!optionCache.size&&!summaryCache.size&&!['observed','partial_or_failed'].includes(publicOptionStatus)&&!location.hostname.endsWith('.chatgpt.site');
  const tones=[...(pinned?['current']:[]),...categories.map(x=>x[2])],openCount=tones.filter(tone=>!strategyClosed(host,tone)).length;
  const markup='<div class="jr-strategy-meta jr-note">'+esc(live?live.label:effective())+' · 正股价日期 '+esc(view?.date||'--')+' · 日线结构应到日 '+esc(expectedStructureDay()||'--')+'（实际结构日期见标的；盘中价与组日线不混算）'+'</div><div class="jr-note" style="padding:0 2px 6px;line-height:1.5">'+(live?(live.scope==='public_authorized'?'正股：授权公开定时快照；':'正股：私人高频行情；')+'RSI及低位标签：确认日线；策略仅限已有结构的标的。':'正股数据源于公开快照；')+(publicNoOptionsAll?'公开版无期权数据：下方各卡只展示正股价格/RSI/结构，不逐卡重复 IV/ATM 缺失与登录提示。':'期权缺失项以 -- 表示。IV30 为平值估算，非实时资金流。')+'多维主题归类：同一标的可同时入选多组，卡内标注同时入选的组别与口径差异。</div><div class="jr-option-mode">'+esc(privateCloud?'授权工作台 · 按标的采集 Alpaca Indicative 期权，每分钟检查 · 参考报价及延迟成交。':privateLocalToken?'本机自动同步 · 常规交易时段约15分钟采集，页面每分钟检查 · 成交延迟15分钟；参考报价非原始交易所报价。':(publicOptionStatus==='observed'||publicOptionStatus==='partial_or_failed'?'授权公开期权 · 15分钟目标采集 · 参考报价及延迟成交 · 按实际时间与样本覆盖展示。':'公开版统一说明（全区一处）：登录授权后可在本站查看 IV30/ATM/期权异动摘要；未登录不展示私有行情，正股价格、RSI 与结构为公开口径。'))+'</div>'+
  '<div class="jr-strategy-toolbar"><span>策略分组 · '+tones.length+' 组 · 期权 '+new Set([...optionCache.keys(),...summaryCache.keys()]).size+' 只'+(privateCloud?'<span class="jr-summary-diag">'+summaryDiagText()+'</span>':'')+'</span><button type="button" data-option-transfer>'+ (privateCloud?'云端自动采集':privateLocalToken?'导出期权快照':'导入期权快照')+'</button><button type="button" data-strategy-collapse-all>'+ (openCount===tones.length&&tones.length?'全部收起':'全部展开')+' · 已展开 '+openCount+'/'+tones.length+'</button></div>'+
  (pinned?strategyGroup(host,'current','当前研究 · '+pinned[0]+' · 期权观察','',row(pinned[0],pinned[1],'neutral','当前研究')):'')+
  categories.map(([name,rule,tone,list])=>strategyGroup(host,tone,name+'（'+list.length+' 只）· 期权观察',rule+(list.length>12?' · 展示前12只':''),list.slice(0,12).map(([k,x])=>row(k,x,tone,label[tone])).join('')||empty('暂无符合条件的标的'))).join('');
  if(host.id==='jr-strategy')patchMarkup(host,markup);else host.innerHTML=markup;
 }
}
function renderStrategy(onlyMarket=false){observeSummaryRows();renderStrategyBase(onlyMarket);observeSummaryRows()}
function strategyClick(e){
 const optBtn=e.target.closest('[data-strategy-options]');
 if(optBtn&&!privateCloud&&!privateLocalToken&&!optionCache.has(optBtn.dataset.strategySymbol)){
  // Formal page: prominent workbench entry jumps straight to the private cloud
  // for this symbol; no private options data is shown on the formal page.
  openWorkbench(optBtn.dataset.strategySymbol,optBtn.dataset.strategyOptions);
  return;
 }
 const transfer=e.target.closest('[data-option-transfer]');
 if(transfer){if(privateCloud){requestSelectedOption();return}if(privateLocalToken)exportOptionBundle();else $('js-option-file').click();return}
 const b=e.target.closest('[data-strategy-symbol]');if(!b)return;
 chooseSymbol(b.dataset.strategySymbol,!!b.dataset.strategyOptions);if(selected!==b.dataset.strategySymbol)return;sr.classList.remove('section-collapsed');
 if(b.dataset.strategyOptions){
  $('js-option-horizon').value=b.dataset.strategyOptions==='leaps'?'leaps':'all';$('js-options').open=true;renderOptions();
  if(b.dataset.eventContract){
   pendingOptionContract={symbol:selected,contract:b.dataset.eventContract};
   $('js-option-side').value='all';renderOptions();drawChart();
   requestAnimationFrame(()=>$('js-options-body').scrollIntoView({block:'start'}));return
  }
  queueSummary(selected);
  requestAnimationFrame(()=>{$('js-options').open=true;$('js-options-body').scrollIntoView({block:'start'})});
 }
 else sr.scrollIntoView({block:'start'});
}
root.addEventListener('click',strategyClick);
$('js-option-strategy').addEventListener('click',strategyClick);
for(const host of [$('jr-strategy'),$('js-option-strategy')].filter(Boolean))host.addEventListener('click',strategyCollapseClick);
function renderMarket(onlyMarket=false){renderStrategy(onlyMarket);
 const v=marketView(),live=privateView(),gs=marketGroups(),best=gs.find(marketValid),a=v?.coverage||0,vix=d?.vix;
 const f=marketFreshness(),oldQuote=f.stale;
 const stamps=live?Object.values(live.quotes).map(x=>Date.parse(x.tradeAt)/1000).filter(ok):Object.values(stockRows()).map(x=>x.quoteTs).filter(ok);
 $('jr-status').textContent=(live?live.label:privateCloud&&privateCloudPhase!=='closed'?'授权行情暂不可用':effective())+' · 数据日期 '+(v?.date||'--')+' · 计算 '+(v?.updatedAt?time(Date.parse(v.updatedAt)/1000):'--')+' · 覆盖 '+a+'/'+(v?.universe||'--')+' · 预计日线 '+(d?.expectedDate||'--')+(stamps.length?' · 行情 '+time(Math.min(...stamps))+' 至 '+time(Math.max(...stamps)):'')+(live?(live.scope==='public_authorized'?' · 授权公开快照 · 采集距今 '+Math.max(0,Math.floor((Date.now()-Date.parse(live.updatedAt))/60000))+'分钟':' · 私人高频'):(privateCloud&&privateCloudPhase!=='closed'?' · 盘中排行隐藏，等待合格行情':' · 公开快照 · 非实时行情'))+(!live&&failed?' · 获取失败，保留上次快照':'');
 patchMarkup($('jr-kpis'),kpi('QQQ 同口径收益',pct(v?.qqq),color(v?.qqq))+kpi(live?'VIX 公开参考':'VIX 最近报价',fmt(vix?.price)+' · '+time(vix?.quoteTs))+kpi('股票池上涨广度',a?fmt(v.up/a*100,1)+'%':'--')+kpi('市场状态',f.regime||v?.state||'待采集','jr-gold')+kpi(live?'领先产业涨幅':'主线强度',best?(live?pct(best.change):fmt(best.score,1)+' /100'):'--','jr-gold'));
 $('jr-up').textContent=a?v.up:'--';$('jr-down').textContent=a?v.down:'--';$('jr-breadth').textContent=a?'平盘 '+v.flat+' · 覆盖 '+a+'/'+v.universe:'等待真实数据';
 const summaryText=!live&&best&&ok(best.score)?((v?.summary||'').startsWith('日线滞后；')?'日线滞后；':'')+best.name+'相对强度领先；'+(best.concentrated?'龙头集中或组内上涨广度不足，产业共振待验证':'领涨组内上涨广度 '+best.breadth+'%（组内有效成员上涨占比，非全市场参与度）；仍需结合日线结构'):(v?.summary||null);
 $('jr-summary').textContent=(oldQuote?'历史参考，不作为当前盘面：':'')+(summaryText||(privateCloud&&privateCloudPhase!=='closed'?'授权行情尚未通过新鲜度与覆盖校验，暂不展示盘中主线排名':'等待首次真实行情采集'))+(!live&&!privateRadarEnabled&&f.regime==='盘前待更新'?(publicRadarStatus==='not_configured'?' · 公开盘前数据待授权':' · 公开盘前数据尚未达到有效覆盖'):'');
 $('jr-premarket-link').hidden=privateRadarEnabled||!!live||f.regime!=='盘前待更新';
 $('jr-rank-title').textContent=(live?'产业平均涨跌幅排名 · 全部'+gs.length+'个方向':'产业相对强度 · 全部15个方向')+' · 点主线看成分股';
 $('jr-market-foot').textContent=live?'动效表达有效股票涨跌参与度；主线按同源平均涨跌幅排名，进度条为各组组内上涨广度（组内有效成员上涨占比，非全市场参与度）；不代表实际资金流。新增产业的完整日周线研究待接入。':'动效独立于行情；粒子和连线表达参与度及选中关系，不代表可观测资金流。评分为等权、相对收益、组内上涨广度、RVOL、持续性与5日趋势的可用因子加权；缺因子降级，不作完整分数比较；评分并列时按平均涨幅排序。数据非交易指令。';
 root.classList.toggle('jr-private-live',!!live);
 patchMarkup($('jr-ranks'),gs.map((g,i)=>{const move=live?(fastRankMoves.get(g.name)||0):0;return '<button type="button" class="jr-rank" data-sector="'+esc(g.name)+'" data-open-mainline="1" title="点开 '+esc(g.name)+' 成分股" aria-pressed="'+(selectedSector===g.name)+'"><b>'+esc((marketValid(g)?String(i+1).padStart(2,'0'):'--')+' '+g.name)+(move?' <span class="'+(move>0?'jr-green':'jr-red')+'">'+(move>0?'↑':'↓')+Math.abs(move)+'</span>':'')+'</b><b class="'+color(g.change)+'">'+pct(g.change)+'</b><span class="jr-bar"><i style="width:'+cl(marketRankValue(g)||0,0,100)+'%"></i></span><small>'+(live?'组内上涨广度 '+fmt(g.breadth,1)+'%':'评分 '+fmt(g.score,1)+' · 组内上涨广度 '+fmt(g.breadth,1)+'% · 有效权重 '+(g.weight??'--')+'%')+' · '+g.coverage+'/'+g.members.length+' · '+esc(g.leader||'--')+(g.concentrated?' · 龙头集中':'')+'</small></button>'}).join('')||empty());
 drawGalaxy(best);
}
function drawGalaxy(best){
 const svg=$('jr-galaxy');let s='<defs><radialGradient id="jr-core"><stop stop-color="#92703d" stop-opacity=".34"/><stop offset="1" stop-color="#92703d" stop-opacity=".04"/></radialGradient><filter id="jr-glow"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
 s+='<g transform="translate(40 30)"><g fill="none" stroke="#4a6a82" opacity=".4"><circle cx="150" cy="150" r="105"/><circle cx="150" cy="150" r="132"/><ellipse cx="150" cy="150" rx="132" ry="80" transform="rotate(37 150 150)"/><ellipse cx="150" cy="150" rx="132" ry="80" transform="rotate(-37 150 150)"/></g><g class="jr-orbit" fill="none" stroke="#e8bd78"><circle cx="150" cy="150" r="73" stroke-dasharray="38 12 4 10" stroke-width="2"/><circle cx="223" cy="150" r="3" fill="#ffe0a1" filter="url(#jr-glow)"/></g><g class="jr-reverse"><circle cx="150" cy="150" r="82" stroke="#7097ae" stroke-dasharray="3 7" fill="none"/><circle cx="68" cy="150" r="3" fill="#7fe2ed"/></g>'+(best?'<g class="jr-node" role="button" tabindex="0" data-galaxy="1" data-sector="'+esc(best.name)+'" aria-label="'+esc(best.name)+' 点开成分股" style="cursor:pointer">':'<g>')+'<circle cx="150" cy="150" r="65" fill="url(#jr-core)" stroke="#dcb575"/><circle cx="150" cy="150" r="61" fill="#0f1c2b" stroke="#b3925e" opacity=".95"/><text x="150" y="125" fill="#a5b9cb" font-size="10" text-anchor="middle">'+(marketFreshness().stale?'HISTORICAL LEADER':'LEADING SECTOR')+'</text><text x="150" y="146" fill="#f1e6d2" font-size="14" font-weight="700" text-anchor="middle">'+esc(best?.name||'等待数据')+'</text><text x="150" y="168" fill="'+(!ok(best?.change)?'#94a8bc':best.change>=0?'#55e5ad':'#ff8095')+'" font-size="20" font-weight="700" text-anchor="middle">'+pct(best?.change)+'</text><text x="150" y="184" fill="#a5b9cb" font-size="10" text-anchor="middle">'+esc(best?best.leader+' · '+(privateView()?'组内上涨 '+fmt(best.breadth,0)+'%':fmt(best.score,1)):'--')+'</text></g></g>';
 const top=marketGroups().filter(marketValid).slice(0,6);
 top.forEach((g,i)=>{const angle=(i*60-90)*Math.PI/180,x=190+Math.cos(angle)*138,y=180+Math.sin(angle)*135,c=g.change>=0?'#55e5ad':'#ff8095',active=g.name===selectedSector;
 s+='<path d="M190 180 Q'+(190+x)/2+' '+((180+y)/2-10)+' '+x+' '+y+'" stroke="'+c+'" opacity=".40" fill="none" class="jr-flow"/><g class="jr-node" role="button" tabindex="0" data-galaxy="1" data-sector="'+esc(g.name)+'" aria-label="'+esc(g.name)+'"><rect x="'+(x-45)+'" y="'+(y-17)+'" width="90" height="34" rx="6" fill="'+(active?'#333024':'#102237')+'" stroke="'+(active?'#eac381':'#49617a')+'"/><text x="'+x+'" y="'+(y-3)+'" font-size="10" fill="#d8e5f1" text-anchor="middle">'+esc(g.name)+'</text><text x="'+x+'" y="'+(y+10)+'" font-size="11" fill="'+c+'" font-weight="700" text-anchor="middle">'+pct(g.change)+'</text></g>';
 });patchMarkup(svg,s);
}
function matrixRows(){const g=groups().find(g=>g.name===selectedSector);let all=Object.entries(stockRows()).filter(([s])=>!g||g.members.includes(s));let q=$('js-search').value.trim().toUpperCase();return all.filter(([s,x])=>(!q||s.includes(q))&&(filter==='all'||filter==='missing'&&!x.structureFresh||x.structureFresh&&(filter==='bull'&&x.trend===1||filter==='bear'&&x.trend===-1||filter==='neutral'&&x.trend===0||filter==='mss'&&x.last?.kind==='MSS'||filter==='lowwatch'&&!!x.lowWatch)))}
function option(s,label){return '<option value="'+esc(s)+'">'+esc(label)+'</option>'}
function renderStructure(){
 const all=Object.entries(stockRows()),fresh=all.filter(([s,x])=>x.structureFresh),bull=fresh.filter(([s,x])=>x.trend===1).length,bear=fresh.filter(([s,x])=>x.trend===-1).length;
 $('js-status').textContent='确认日线目标 '+(expectedStructureDay()||'--')+' · 有效 '+fresh.length+'/'+all.length+' · 周线仅已完成周 · 1H/15M未接入 · 结构与盘中报价分别标注'+(failed?' · 快照读取异常，保留旧数据':'');
 $('js-kpis').innerHTML=kpi('扫描股票',all.length)+kpi('日线多头',bull,'jr-green')+kpi('日线空头',bear,'jr-red')+kpi('未确认',fresh.filter(([s,x])=>x.trend===0).length,'jr-gold')+kpi('缺失/滞后',all.filter(([s,x])=>!x.structureFresh||![1,0,-1].includes(x.trend)).length);
 $('js-sector').innerHTML=option('','全部产业')+groups().map(g=>option(g.name,g.name)).join('');$('js-sector').value=selectedSector;
 $('js-symbol').innerHTML=option('','选择股票')+all.map(([s])=>option(s,s)).join('')+(selected&&!stockRows()[selected]&&(observationMember(selected)||manualDetails.has(selected)||selectedDetail(selected))?option(selected,selected+' · 独立观察'):'');$('js-symbol').value=selected;
 const rows=matrixRows();
 $('js-matrix').innerHTML=rows.map(([s,x])=>{const t=x.structureFresh?x.trend:null,cls=t===1?'bull':t===-1?'bear':t===0?'neutral':'';
 return '<button class="'+cls+'" type="button" data-symbol="'+esc(s)+'" aria-pressed="'+(s===selected)+'"><b>'+esc(s)+'</b><small>'+esc(status(t))+' '+esc(x.structureFresh&&x.last?x.last.kind+(x.last.direction>0?' ↑':' ↓'):'')+'</small><span class="'+color(x.change)+'">'+pct(x.change)+'</span><small>RSI '+fmt(x.rsi,1)+(x.structureFresh?'':' · 滞后/缺失')+'</small>'+(x.structureFresh&&x.lowWatch?'<small class="jr-gold">'+esc(x.lowWatch.label)+' · '+fmt(x.lowWatch.rangePosition,1)+'%</small>':'')+'</button>'}).join('')||empty('当前筛选无股票');
 if(activeTab==='overview')drawField(all);
 $('js-table').innerHTML='<table class="jr-table"><thead><tr><th>股票</th><th>15M</th><th>1H</th><th>日线</th><th>周线</th><th>日线事件日期</th><th>综合结构</th></tr></thead><tbody>'+rows.map(([s,x])=>'<tr><td><button data-symbol="'+esc(s)+'">'+esc(s)+'</button></td><td>待接入</td><td>待接入</td><td class="'+color(x.structureFresh?x.trend:null)+'">'+esc(x.structureFresh?status(x.trend):'滞后/缺失')+'</td><td class="'+color(x.structureFresh?x.weekTrend:null)+'">'+esc(x.structureFresh?status(x.weekTrend):'滞后/缺失')+'</td><td>'+esc(x.last?.date||'--')+'</td><td>'+esc(!x.structureFresh?'未验证':x.trend&&x.trend===x.weekTrend?'日周共振':x.last?.kind==='MSS'?'结构转变观察':'方向待确认')+'</td></tr>').join('')+'</tbody></table>';
 $('js-health').innerHTML=groups().map(g=>{let h=g.health||{},n=g.members.length;return '<div class="jr-health"><span>'+esc(g.name)+'</span><div class="jr-healthbar">'+[['bull','#36c99b'],['neutral','#d1a963'],['bear','#d95f7c']].map(([k,c])=>'<i style="background:'+c+';width:'+((h[k]||0)/n*100)+'%"></i>').join('')+'</div><span>'+ (h.available||0)+'/'+n+' · 多 '+(h.bull||0)+'</span></div>'}).join('')||empty();
 if(activeTab==='rotation')drawHistory();if(activeTab==='signals')renderSignals();if(activeTab==='features')renderFeatures();if(activeTab==='chart')drawChart();
}
function drawField(all){
 const lanes=[{key:1,n:'多头结构',en:'BULLISH',tone:'jr-green'},{key:-1,n:'空头结构',en:'BEARISH',tone:'jr-red'},{key:0,n:'未确认',en:'NEUTRAL',tone:'jr-gold'},{key:null,n:'数据待确认',en:'UNVERIFIED',tone:'jr-muted'}];
 const grouped=lanes.map(l=>all.filter(([s,x])=>(x.structureFresh&&[1,0,-1].includes(x.trend)?x.trend:null)===l.key));
 const markup=lanes.map((l,j)=>'<section class="jr-field-lane '+l.tone+(l.key===1||l.key===-1?' jr-field-primary':' jr-field-secondary')+(grouped[j].length?'':' jr-field-empty-lane')+'" aria-label="'+l.n+'"><div class="jr-field-title"><div><b>'+l.n+'</b><small>'+l.en+'</small></div><strong>'+grouped[j].length+'</strong></div><div class="jr-field-chips">'+(grouped[j].map(([s])=>'<button type="button" data-symbol="'+esc(s)+'" aria-pressed="'+(s===selected)+'">'+esc(s)+'</button>').join('')||'<span class="jr-field-empty">暂无标的</span>')+'</div></section>').join('');
 const node=$('js-field');if(node.innerHTML!==markup)node.innerHTML=markup;
}
function drawHistory(){
 const h=(d?.history||[]).filter(x=>x.mode==='daily').slice(-40);
 if(h.length<2){$('js-history').innerHTML=empty('历史主线将在有效日线快照积累后显示（当前 '+h.length+' 条）');return}
 const names=groups().filter(g=>ok(g.score)).slice(0,5).map(g=>g.name),cs=['#e8c183','#55e5ad','#68b5ea','#d38cec','#ff8095'];
 const values=h.flatMap(x=>names.map(n=>x.sectors?.[n]).filter(ok)),max=Math.max(1,...values.map(Math.abs));
 let svg='<svg viewBox="0 0 760 220"><path d="M40 110 H725" stroke="#5c7286" stroke-dasharray="4 4"/>';
 names.forEach((n,k)=>{let prev=null;h.forEach((x,i)=>{let v=x.sectors?.[n];if(!ok(v)){prev=null;return}let p=[40+i*680/(h.length-1),110-v/max*83];if(prev)svg+='<path d="M'+prev.join(' ')+' L'+p.join(' ')+'" stroke="'+cs[k]+'" fill="none" stroke-width="2"/>';prev=p;});svg+='<text x="'+(45+k*139)+'" y="206" font-size="10" fill="'+cs[k]+'">'+esc(n)+'</text>'});
 svg+='<text x="40" y="14" fill="#91a8bd" font-size="11">相对 QQQ 收益差（百分点） · '+esc(h[0].date)+' — '+esc(h.at(-1).date)+'</text></svg>';
 $('js-history').innerHTML=svg+'<div class="jr-note">仅同口径日线历史；不混入盘中快照。最新领先 '+esc(h.at(-1).leader||'--')+' · 含固定当前股票池历史重算，不代表历史实际持仓。</div><div class="jr-tablewrap"><table class="jr-table"><thead><tr><th>产业</th><th>5日均相对收益差</th><th>10日</th><th>20日</th><th>阶段观察</th></tr></thead><tbody>'+groups().map(g=>{const l=g.lifecycle||{};const pend=(g.pendingMembers&&g.pendingMembers.length?g.pendingMembers:g.members.filter(s=>!stockRows()[s]?.date));const phase=(l.phase==='历史不足'&&pend.length)?'新成员待采集（'+pend.join('/')+' 待管线采集）':(l.phase==='新成员待采集'&&pend.length?'新成员待采集（'+pend.join('/')+' 待管线采集）':l.phase||'待确认');return '<tr><td>'+esc(g.name)+'</td><td>'+fmt(l.relativeMean5)+'</td><td>'+fmt(l.relativeMean10)+'</td><td>'+fmt(l.relativeMean20)+'</td><td class="'+(l.warning?'jr-red':'jr-muted')+'">'+esc(phase)+'</td></tr>'}).join('')+'</tbody></table></div><div class="jr-note">日均相对QQQ收益差（百分点）；固定股票池历史重算，非资金流、非回测。5日均值≤−0.3且此前5日≥+0.3时提示退潮观察。</div>';
}
function renderSignals(){
 const rows=Object.entries(stockRows()).filter(([s,x])=>x.structureFresh&&x.last).sort((a,b)=>b[1].last.date.localeCompare(a[1].last.date)).slice(0,20);
 $('js-signals').innerHTML='<div class="jr-summary">'+esc((d?.summary||'数据不足').replace('产业参与度','领涨组内上涨广度（组内有效成员上涨占比，非全市场参与度）'))+'</div><div class="jr-note">'+esc(groups().filter(g=>g.lifecycle?.warning).map(g=>g.name+' · 退潮观察').join(' / ')||'暂无符合规则的退潮观察')+'</div><table class="jr-table"><thead><tr><th>确认日</th><th>股票</th><th>结构事件</th><th>突破位</th><th>波段确认日</th></tr></thead><tbody>'+rows.map(([s,x])=>'<tr><td>'+esc(x.last.date)+'</td><td><button data-symbol="'+esc(s)+'">'+esc(s)+'</button></td><td class="'+color(x.last.direction)+'">'+esc(x.last.kind)+(x.last.direction>0?' ↑':' ↓')+'</td><td>'+fmt(x.last.price)+'</td><td>'+esc(x.last.confirmedAfter)+'</td></tr>').join('')+'</tbody></table>';
}
function renderFeatures(){
 let data=selectedDetail(selected),i=data?.indicators;
 const list=[['日线/周线 BOS/MSS',data?'已接入；核对日期':'待首次真实采集'],['K线缩放/拖拽/光标','已实现；鼠标拖拽，移动端用按钮'],['RSI/BOLL/ATR/MACD/MA20/50/200',i?'已计算；不足历史显示 --':'等待OHLCV'],['结构支撑/阻力/失效位','已实现；确认波段参考'],['供需区/Touching Zones','已确认波段候选区与独立触及计数；非原项目完整移植'],['GAP/FVG','已计算已完成日周线缺口与历史回补；未确认盘中不更新回补'],['财报事件标记','待数据接入'],['多周期15M/1H','待授权且完整的分钟OHLCV'],['主线历史/结构背离','记录与集中度、产业强个股弱提示'],['历史回测/胜率/滑点','待实现与验证'],['期权/LEAPS/GEX','未接入'],['AI/自动交易','无需AI Token；不自动交易']];
 $('js-features').innerHTML=list.map(([a,b])=>'<div><b>'+esc(a)+'</b><small>'+esc(b)+'</small></div>').join('');
}
const NS='http://www.w3.org/2000/svg';

const T=window.JTTechnical,techCache=new WeakMap(),optionCache=new Map(),optionPrevious=new Map();
// P1 snapshot observation: keep the last two indicative snapshots per symbol in
// sessionStorage so a refresh does not erase the comparison baseline. Compact
// rows only; quota/parse failures degrade to in-memory comparison.
let optionStoreMemory='{}';const OPTION_STORE_KEY='jt.options.snapshots.v1';
function compactChain(c){return c?{symbol:c.symbol,feed:c.feed,asOf:c.asOf,collectionDateET:c.collectionDateET||null,marketDate:c.marketDate||null,source:c.source,truncated:!!c.truncated,spot:c.spot??null,underlyingReference:c.underlyingReference||null,anomalies:c.anomalies||[],anomalyCount:c.anomalyCount||0,volumeOi:c.volumeOi||null,cache:c.cache||null,contracts:c.contracts.map(x=>({contract:x.contract,expiry:x.expiry,type:x.type,strike:x.strike,bid:x.bid??null,ask:x.ask??null,iv:x.iv??null,quoteAt:x.quoteAt||null,tradeAt:x.tradeAt||null,lastTradePrice:x.lastTradePrice??null,lastTradeSize:x.lastTradeSize??null,volume:x.volume??null,volumeDate:x.volumeDate||null,prevVolume:x.prevVolume??null,prevVolumeDate:x.prevVolumeDate||null,oi:x.oi??null,oiDate:x.oiDate||null}))}:null}
function readOptionStore(){try{const v=JSON.parse(optionStoreMemory||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch{return{}}}
function storedPair(symbol){const v=readOptionStore()[symbol];return v&&v.current?.symbol===symbol?v:null}
function saveOptionPair(symbol,previous,current){
 try{const store=readOptionStore();store[symbol]={previous:compactChain(previous),current:compactChain(current),savedAt:Date.now()};
 const keys=Object.keys(store).sort((a,b)=>(store[b].savedAt||0)-(store[a].savedAt||0));
 for(const k of keys.slice(3))delete store[k];
 optionStoreMemory=JSON.stringify(store);}catch{}
}
function announceOptionHealth(chain,error){
 const quoteTimes=(chain?.contracts||[]).map(x=>Date.parse(x.quoteAt)).filter(Number.isFinite);
 window.dispatchEvent(new CustomEvent('jt:options-health',{detail:{state:error?'error':'ok',symbol:chain?.symbol||selected||null,
  count:chain?.contracts?.length??null,asOf:chain?.asOf||null,
  quoteAt:quoteTimes.length?new Date(Math.max(...quoteTimes)).toISOString():null,
  truncated:chain?!!chain.truncated:null,error:error||null}}));
}
function ingestOptionChain(symbol,chain){
 if(!chain||chain.symbol!==symbol)return false;
 const memory=optionCache.get(symbol);
 if(memory&&Date.parse(chain.asOf)<=Date.parse(memory.asOf)){
  if(Date.parse(chain.asOf)===Date.parse(memory.asOf)&&chain.cache)memory.cache=chain.cache;
  const stored=storedPair(symbol);
  if(!optionPrevious.has(symbol)&&stored?.previous&&Date.parse(stored.previous.asOf)<Date.parse(memory.asOf))optionPrevious.set(symbol,stored.previous);
  return false;
 }
 const stored=storedPair(symbol);
 const previous=memory||(stored?.current&&Date.parse(stored.current.asOf)<Date.parse(chain.asOf)?stored.current:null);
 if(previous)optionPrevious.set(symbol,previous);else optionPrevious.delete(symbol);
 optionCache.set(symbol,chain);saveOptionPair(symbol,previous,chain);announceOptionHealth(chain);
 {const iv30=T?.optionIV30(chain);summaryCache.set(symbol,{symbol,feed:'indicative',contracts:chain.contracts.length,collectionDateET:chain.collectionDateET,iv30:iv30?.iv??null,atmIv:null,atmSpreadPct:null,atmExpiry:[...new Set(chain.contracts.map(x=>x.expiry))].sort()[0]||null,quoteAgeSec:null,oiStatus:chain.volumeOi?.oiStatus,oiDate:chain.volumeOi?.oiDate,oiCoverage:chain.volumeOi?.oiCoverage,currentVolumeCoverage:chain.volumeOi?.currentVolumeCoverage,asOf:chain.asOf,topAnomaly:chain.anomalies?.[0]||null,seededFromChain:true})}
 return true;
}
function tech(v,kind,asOf=null){
 if(!T||!v)return null;const b=(kind==='1W'?v.weekBars:v.bars)||[],ref=(kind==='1W'?detail?.stocks?.QQQ?.weekBars:detail?.stocks?.QQQ?.bars)||[];
 if(!b.length||!ref.length)return null;
 let cutoff=asOf||b.at(-1)[0];let list=b.filter(x=>x[0]<=cutoff);
 // Confirm weekly history against daily benchmark sessions, excluding incomplete weeks.
 let benchmark=ref;
 if(kind==='1W'){const daily=detail?.stocks?.QQQ?.bars||[],have=new Set((v.bars||[]).map(x=>x[0])),complete=new Set(ref.filter((x,i)=>i>0&&daily.filter(q=>q[0]>ref[i-1][0]&&q[0]<=x[0]).every(q=>have.has(q[0]))).map(x=>x[0]));list=list.filter(x=>complete.has(x[0]));}
 let cache=techCache.get(v);if(!cache){cache=new Map();techCache.set(v,cache)}
 let key=kind+'|'+cutoff+'|'+(detail?.attempt?.ts||'');
 if(!cache.has(key)){if(cache.size>=24)cache.delete(cache.keys().next().value);cache.set(key,T.analyse(list,benchmark))}
 return cache.get(key);
}
function referencePrice(symbol,v,asOf=null){
 const q=d?.quotes?.[symbol],now=Date.now()/1000,cur=d?.sessions?.find(x=>x.open<=now&&now<=x.close);
 if(!asOf&&cur&&q?.kind==='quote'&&ok(q.price)&&q.price>0&&ok(q.quoteTs)&&q.quoteTs>=cur.open&&q.quoteTs<=cur.close&&now-q.quoteTs>=-120&&now-q.quoteTs<=5400)return {price:q.price,label:'盘中报价 '+time(q.quoteTs)};
 const b=(v?.bars||[]).filter(x=>!asOf||x[0]<=asOf).at(-1);return {price:b?.[4],label:'确认收盘 '+(b?.[0]||'--')};
}
function activeRegions(x,price,kind){if(!x||!ok(price))return [];let n=T.nearest(x.gaps,price,kind);return [n.inside,n.below,n.above].filter(Boolean)}
function regionText(g){return g?.remaining?fmt(g.remaining[0])+'–'+fmt(g.remaining[1]):'--'}
function renderImbalance(v,x,day,week,price,priceLabel,history){
 const node=$('js-imbalance-summary'),table=$('js-imbalance-table');
 if(!x||!ok(price)){node.innerHTML=empty('缺口数据待确认');table.innerHTML='';return}
 const n=['GAP','FVG'].map(k=>[k,T.nearest(x.gaps,price,k)]);
 node.innerHTML='<div class="jr-note">关键价格区域 · '+esc(priceLabel)+'</div>'+n.map(([k,z])=>{let g=z.inside||z.below;return '<div class="jr-imbalance-row"><span>'+k+' '+(z.inside?'区间内':'最近下方')+'</span><b>'+esc(regionText(g))+'</b><small>'+ (g?'回补 '+fmt(g.fill,1)+'% · 距离 '+fmt(g.distance,2)+'%':'窗口内无有效区域')+'</small></div>'}).join('');

 const cf=T.confluence(day,week,price);if(cf.length)node.innerHTML+='<div class="jr-note jr-gold">最近共振 '+fmt(cf[0].low)+'–'+fmt(cf[0].high)+' · '+cf[0].families.length+' 类依据</div>';
 if(!$('js-imbalance-detail').open)return;
 const rows=n.flatMap(([k,z])=>[['区间内',z.inside],['下方',z.below],['上方',z.above]].filter(x=>x[1]).map(([loc,g])=>'<tr><td>'+k+' '+loc+'</td><td>'+esc(g.date)+'</td><td>'+fmt(g.low)+'–'+fmt(g.high)+'</td><td>'+fmt(g.mid)+'</td><td>'+regionText(g)+'</td><td>'+fmt(g.fill,1)+'%</td><td>'+fmt(g.direction===1?g.low:g.high)+'</td><td>'+fmt(g.distance,2)+'%</td></tr>')).join('');
 const recent=x.gaps.filter(g=>g.status==='filled'&&!g.uncertain).slice(-8).reverse();
 const zones=x.zones.filter(z=>!z.invalidatedAt&&!z.uncertain).sort((a,b)=>T.distance(price,a.low,a.high)-T.distance(price,b.low,b.high)).slice(0,4);
 table.innerHTML='<div class="jr-note">截至 '+esc(x.date)+' · 历史窗口 '+esc(x.start)+' · '+x.count+' 根；'+(x.complete?'相邻日期已验证':'存在缺失或疑似拆股断点；跨断点区域不作有效状态')+'。回补为后续确认K线触及比例，非逐笔成交覆盖；不代表必然反弹。</div><div class="jr-tablewrap"><table class="jr-table"><thead><tr><th>类型</th><th>形成</th><th>原区间</th><th>中轴</th><th>剩余</th><th>回补</th><th>全补价</th><th>距区间</th></tr></thead><tbody>'+rows+'</tbody></table></div><div class="jr-note">已完成回补（近8条）：'+(recent.map(g=>g.kind+' '+g.date+' → '+g.filledAt).join('；')||'无')+'</div><div class="jr-note">供需候选区：'+(zones.map(z=>(z.direction===1?'需求 ':'供给 ')+fmt(z.low)+'–'+fmt(z.high)+' · '+z.touches+' 次独立再触及').join('；')||'无')+'</div><div class="jr-note">日周技术共振（0.25×日ATR，至少2类独立依据）：'+(cf.slice(0,3).map(z=>fmt(z.low)+'–'+fmt(z.high)+' ['+z.labels.join('、')+']').join('；')||'无')+'</div>';
}
// No network inside the scanner; keep core ranking/coverage untouched.
function scanUniverseRows(scope,core,coreDetails,observations,manual){
 const result=new Map(),validSymbol=s=>typeof s==='string'&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
 if(scope!=='extended')for(const [s,row] of Object.entries(core||{}))if(validSymbol(s))result.set(s,{symbol:s,pool:'core',row,v:coreDetails?.[s]});
 if(scope!=='core')for(const items of Object.values(observations?.groups||{}))for(const x of Array.isArray(items)?items:[]){
  const s=x?.symbol;if(!validSymbol(s)||Object.hasOwn(core||{},s)||result.has(s))continue;
  result.set(s,{symbol:s,pool:'extended',row:{},v:manual.get(s)||observations.stocks?.[s]});
 }
 if(scope==='combined')for(const [s,v] of manual)if(validSymbol(s)&&!result.has(s))result.set(s,{symbol:s,pool:'manual',row:{},v});
 return [...result.values()];
}
function scanEligibility(item,due){
 const v=item.v;
 if(!due||!v||v.date!==due||!Array.isArray(v.bars)||v.bars.at(-1)?.[0]!==due)return false;
 if(item.pool==='core'&&!item.row.structureFresh)return false;
 if(item.pool==='manual'&&v.historyStatus!=='complete')return false;
 return !v.historyStatus||v.historyStatus==='complete';
}
function renderScanner(){
 const root=$('js-scanner');if(!root?.open)return;const el=$('js-scan-result');
 const due=window.jtDataCalendar?.expectedDay,scope=$('js-scan-pool').value,filter=$('js-scan-filter').value;
 if(!detail||!T||!due||expectedStructureDay()!==due){el.innerHTML=empty('交易日历或历史K线待确认 · 暂停当前期筛选');return;}
 const universe=scanUniverseRows(scope,stockRows(),detail.stocks,observationView,manualDetails),out=[];let covered=0,skipped=0;
 for(const item of universe){
  const {symbol:s,row,v}=item;if(!scanEligibility(item,due))continue;
  const day=tech(v,'1D'),week=tech(v,'1W'),p=day?.price,atr=day?.ind?.atr;
  if(!day?.complete||day.date!==due||!ok(p)||p<=0||!ok(atr)||atr<=0)continue;
  let candidates=[];
  if(filter==='gap'||filter==='fvg')candidates=activeRegions(day,p,filter.toUpperCase()).map(g=>({distance:g.distance,label:g.kind+' '+regionText(g)}));
  else if(filter==='confluence')candidates=T.confluence(day,week?.complete?week:null,p).map(g=>({distance:g.distance,label:fmt(g.low)+'–'+fmt(g.high)+' · '+g.families.length+' 类'}));
  else if(filter==='ma20w'){if(!week?.complete||!ok(week.ind.ma20)){skipped++;continue;}candidates=[{distance:T.distance(p,week.ind.ma20,week.ind.ma20),label:'MA20W '+fmt(week.ind.ma20)}];}
  else if(filter==='low'){if(!ok(day.ind.low52)){skipped++;continue;}candidates=[{distance:T.distance(p,day.ind.low52,day.ind.low52),label:'52周低 '+fmt(day.ind.low52)}];}
  else if(filter==='mss'){if(item.pool!=='core'||!row.lowWatch){skipped++;continue;}if(row.lowWatch.label==='低位MSS观察'&&day.structure.last?.kind==='MSS'&&day.structure.last.direction===1)candidates=[{distance:0,label:day.structure.last.date+' 看涨MSS'}];}
  else if(filter==='break'){if(!ok(day.ind.rvol)){skipped++;continue;}if(day.structure.last?.date===day.date&&day.structure.last.direction===1&&day.ind.rvol>=1.5)candidates=[{distance:0,label:'确认向上突破 · RVOL '+fmt(day.ind.rvol)}];}
  covered++;
  const z=candidates.filter(x=>ok(x.distance)&&x.distance<=atr*.5/p*100).sort((a,b)=>a.distance-b.distance)[0];
  if(z)out.push({s,p,pool:item.pool,trend:day.structure.trend,dist:z.distance,label:z.label});
 }
 const scopeName={core:'核心研究池',extended:'扩展观察池',combined:'核心 + 扩展 + 按需已查询'}[scope],poolName={core:'核心',extended:'扩展',manual:'按需'};
 out.sort((a,b)=>a.dist-b.dist||a.s.localeCompare(b.s));
 el.innerHTML='<div class="jr-note">'+esc(scopeName)+' · 确认收盘 '+esc(due)+' · 有效 '+covered+'/'+universe.length+' · 数据待验证 '+(universe.length-covered-skipped)+' · 条件不足 '+skipped+' · 命中 '+out.length+' · 非全美股扫描 / 非交易信号</div>'
 +(out.length?'<div class="jr-tablewrap"><table class="jr-table"><thead><tr><th>股票</th><th>来源</th><th>确认收盘</th><th>观察位置</th><th>距区域</th><th>结构</th></tr></thead><tbody>'+out.map(x=>'<tr><td><button data-scan-symbol="'+esc(x.s)+'">'+esc(x.s)+'</button></td><td>'+esc(poolName[x.pool])+'</td><td>'+fmt(x.p)+'</td><td>'+esc(x.label)+'</td><td>'+fmt(x.dist,2)+'%</td><td>'+esc(status(x.trend))+'</td></tr>').join('')+'</tbody></table></div>':empty(covered?'当前条件暂无命中':'没有可验证的筛选样本'));
}
// Private loopback or explicit HTTPS origin injected by the private server, never Pages.
const trustedPrivateOrigin=document.querySelector('meta[name="jt-private-origin"]')?.content;
const privateOrigin=(location.protocol==='http:'&&location.hostname==='127.0.0.1')||(location.protocol==='https:'&&location.hostname.endsWith('.ts.net')&&trustedPrivateOrigin===location.origin);
const privateLocalToken=(()=>{
 if(!privateOrigin)return null;
 const fresh=location.hash.match(/^#jt-private=([A-Za-z0-9_-]{40,60})$/)?.[1];
 try{if(fresh)sessionStorage.setItem('jt.private.session',fresh);const saved=sessionStorage.getItem('jt.private.session');return fresh||(/^[A-Za-z0-9_-]{40,60}$/.test(saved||'')?saved:null)}catch{return fresh||null}
})();
const privateCloud=window.JTAuth.active();
let universePool='core',universeRequest=0;
const directoryResults=new Map();
const universeNode=$('js-universe'),universeResult=$('js-universe-result');
function poolSearch(q){
 const query=q.trim().toUpperCase();
 if(universePool==='core')return Object.keys(stockRows()).filter(s=>s.includes(query)).slice(0,30).map(symbol=>({symbol,name:'核心研究'}));
 const map=new Map(Object.values(observationView.groups).flat().filter(x=>x&&typeof x.symbol==='string').map(x=>[x.symbol,x]));
 return [...map.values()].filter(x=>x.symbol.includes(query)).slice(0,30).map(x=>({symbol:x.symbol,name:x.reason||'扩展观察'}));
}
function showUniverseRows(rows){
 directoryResults.clear();
 universeResult.replaceChildren();
 if(!rows.length){universeResult.textContent='未找到符合条件的证券';return;}
 for(const r of rows){
  if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(r.symbol))continue;
  directoryResults.set(r.symbol,r);
  const button=document.createElement('button');button.type='button';button.dataset.universeSymbol=r.symbol;
  const b=document.createElement('b');b.textContent=r.symbol;
  const label=document.createElement('span');label.textContent=[r.name,r.exchange,r.kind==='ETF'?'ETF':''].filter(Boolean).join(' · ');
  button.append(b,label);universeResult.append(button);
 }
}
universeNode.addEventListener('click',async e=>{
 const p=e.target.closest('[data-pool]');if(p){universeRequest++;universePool=p.dataset.pool;universeNode.querySelectorAll('[data-pool]').forEach(b=>b.setAttribute('aria-pressed',String(b===p)));universeResult.replaceChildren();directoryResults.clear();
 $('js-universe-info').textContent=universePool==='all'?'上市证券目录只按需搜索；独立日线使用授权 IEX 数据，不参与核心评分。':universePool==='extended'?'已有扩展观察池独立研究，不参与核心评分。':'核心成员参与市场主线评分。';
 if(universePool==='all'&&!privateCloud){const a=document.createElement('a');a.href='#jt-login?section=sec-structure-intelligence';a.target='_self';a.rel='noopener noreferrer';a.textContent='登录工作台，查询美国上市证券 ↗';universeResult.append(a)}return;}
 const b=e.target.closest('[data-universe-symbol]');if(!b)return;
 const symbol=b.dataset.universeSymbol;if(!directoryResults.has(symbol))return;
 await selectUniverseSymbol(symbol);
});
async function selectUniverseSymbol(symbol){
 if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol||''))return;
 if(stockRows()[symbol]){openStructure(symbol);return;}
 const cached=selectedDetail(symbol),due=window.jtDataCalendar?.expectedDay;
 if(due&&cached?.date===due&&cached.bars?.at(-1)?.[0]===due){openStructure(symbol);return;}
 if(!privateCloud){universeResult.replaceChildren();const a=document.createElement('a');a.href='#jt-login?section=sec-structure-intelligence';a.target='_self';a.rel='noopener noreferrer';a.textContent='此标的日线待采集 · 登录工作台按需查询 ↗';universeResult.append(a);return;}

 const id=++universeRequest,selectionAtStart=selected;universeResult.textContent='正在读取 '+symbol+' 已完成日线…';
 try{
  const r=await window.JTAuth.fetch('/_private/universe/bars/'+encodeURIComponent(symbol),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(25000)});
  const v=await r.json();if(id!==universeRequest)return;
  if(!r.ok||v.status!=='ok'||v.symbol!==symbol||!Array.isArray(v.bars)||v.bars.length<2)throw Error(v.status==='rate_limited'?'请求受限，请稍后重试':'行情不可用或历史不足');
  // Use completed core benchmark weeks only; do not manufacture incomplete weekly bars.
  const reference=detail?.stocks?.QQQ?.weekBars||[],daily=detail?.stocks?.QQQ?.bars||[],map=new Map(v.bars.map(x=>[x[0],x])),weekBars=[];
  for(let i=1;i<reference.length;i++){const dates=daily.filter(x=>x[0]>reference[i-1][0]&&x[0]<=reference[i][0]).map(x=>x[0]);if(!dates.length||!dates.every(d=>map.has(d)))continue;const a=dates.map(d=>map.get(d));weekBars.push([reference[i][0],a[0][1],Math.max(...a.map(x=>x[2])),Math.min(...a.map(x=>x[3])),a.at(-1)[4],a.reduce((s,x)=>s+x[5],0)]);}
  const quality={complete:'交易日完整',lagging:'日线滞后',session_gap:'日线缺失 '+(v.missingSessionCount??'?')+' 个交易日',partial_calendar:'历史日历覆盖不足'}[v.historyStatus]||'完整性未验证';
  // Never feed a discontinuous or unverified series into technical indicators.
  if(v.historyStatus!=='complete'){universeResult.textContent=symbol+' · '+v.date+' · '+quality+' · 暂不计算技术指标';return;}
  if(manualDetails.size>=16&&!manualDetails.has(symbol))manualDetails.delete(manualDetails.keys().next().value);
  manualDetails.set(symbol,{date:v.date,source:v.source,bars:v.bars,weekBars,historyStatus:v.historyStatus});if(observationMember(symbol)){const stock=manualDetails.get(symbol),x=tech(stock,'1D');window.dispatchEvent(new CustomEvent('jt:observation-manual',{detail:{symbol,stock:{...stock,indicators:x?.ind,day:x?.structure}}}));}universeResult.textContent=symbol+' · '+v.date+' · '+v.source+' · '+quality;
  if(selected===selectionAtStart)openStructure(symbol);else renderScanner();
 }catch(err){if(id===universeRequest)universeResult.textContent=err.message||'行情读取失败';}
}
$('js-universe-form').addEventListener('submit',async e=>{
 e.preventDefault();const q=$('js-universe-query').value.trim(),id=++universeRequest;
 if(universePool!=='all'){showUniverseRows(poolSearch(q));return;}
 if(!privateCloud){universeResult.replaceChildren();const a=document.createElement('a');a.href='#jt-login?section=sec-structure-intelligence';a.textContent='请先登录工作台 ↗';a.target='_self';a.rel='noopener noreferrer';universeResult.append(a);return;}
 if(q.length<2){universeResult.textContent='至少输入两个字符';return;}
 universeResult.textContent='正在查询目录…';
 try{const r=await window.JTAuth.fetch('/_private/universe/search?q='+encodeURIComponent(q),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(25000)});const v=await r.json();if(id!==universeRequest)return;if(!r.ok||v.status!=='ok'||!Array.isArray(v.rows))throw Error('目录暂不可用，请稍后重试');showUniverseRows(v.rows);const info=document.createElement('small');info.textContent='目录 '+v.total+' 只证券 · '+v.source+' · '+v.asOf;universeResult.prepend(info);}
 catch(err){if(id===universeRequest)universeResult.textContent=err.message||'目录查询失败';}
});

const privateRadarEnabled=!!privateLocalToken||privateCloud;
if(privateCloud){const pl=$('jr-private-link');if(pl)pl.hidden=true;}
let publicOptionStatus='not_configured';const publicOptionSymbols=new Set();
if(privateLocalToken)history.replaceState(null,'',location.pathname+location.search);
if(privateRadarEnabled){
 const panel=document.createElement('details');panel.className='jr-fold jr-fast-radar';panel.open=false;
 panel.innerHTML='<summary>LIVE RADAR · 私人高频行情</summary><div class="jr-note" id="jr-fast-status">等待本机采集</div><div class="jr-fast-grid"><div><div class="jr-sub">01 / 11行业ETF</div><div id="jr-fast-sectors"></div></div><div><div class="jr-sub">核心产业</div><div id="jr-fast-themes"></div></div><div><div class="jr-sub">相对强弱扫描</div><div id="jr-fast-scanner"></div></div></div><div class="jr-note">盘前：IEX 成交或延迟 SIP 分钟线（不混合）；盘中：IEX。各自对比同源上一交易日收盘；行业相对 SPY，主题及扫描相对 QQQ。扫描仅限核心股票池，非全市场资金流；过期成交不参与计算。覆盖达标时原有星球、漏斗、产业星系和策略行情联动；日周线仍为已确认公开数据。</div>';
 $('jr-ranks').after(panel);
 let fastBusy=false,cloudNextPoll=0;
 const pctFast=v=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(2)+'%':'--';
 function fastRows(id,rows,format){const el=$(id),html=rows.map(format).join('');if(el.dataset.last!==html){el.innerHTML=html;el.dataset.last=html;}}
 const fastRow=(name,value,relative,meta='')=>'<div class="jr-fast-row"><span>'+esc(name)+' <small>'+esc(meta)+'</small></span><b class="'+color(value)+'">'+pctFast(value)+'</b><small class="'+color(relative)+'">'+pctFast(relative)+'</small></div>';
 async function syncFastRadar(){
  if(fastBusy||document.hidden)return;fastBusy=true;
  try{
   const r=await window.JTAuth.fetch('/_private/radar',{headers:privateLocalToken?{'X-JT-Private-Token':privateLocalToken}:{},cache:'no-store',credentials:privateCloud?'same-origin':'omit',signal:AbortSignal.timeout(privateCloud?20000:8000)});
   if(!r.ok)throw Error('local radar unavailable');
   const v=await r.json();if(v.schema!==1||!['iex','sip_delayed'].includes(v.feed))throw Error('schema');
    // An unavailable response claiming phase=closed is NOT proof the market is closed.
    if(privateCloud)privateCloudPhase=v.status==='outside_session'&&v.phase==='closed'?'closed':'active';
   if(privateCloud)cloudNextPoll=Date.now()+1000*Math.max(10,Math.min(900,v.retryAfterSec||v.intervalSec||60));
   const age=Math.max(0,(Date.now()-Date.parse(v.asOf))/1000),fresh=Number.isFinite(age)&&age<=Math.max(30,Number(v.intervalSec||10)*2+10);
   const phase=v.phase==='premarket'?'盘前':v.phase==='regular'?'盘中':'休市';
   const source=v.feed==='sip_delayed'?'SIP 延迟≥15分钟 · 分钟线':'IEX 单交易所成交';
   const status=!fresh?'采集滞后':({observed:phase+' · '+source,insufficient:phase+' · '+source+' · 覆盖不足',outside_session:'休市 · 历史收盘快照',unavailable:phase+' · 接口暂不可用',rate_limited:phase+' · API限流 · 自动退避 '+(v.retryAfterSec||0)+'秒'}[v.status]||'等待采集');
   $('jr-fast-status').textContent=status+' · 核心 '+v.coreCoverage+'/'+v.coreTotal+' · ETF '+v.sectorCoverage+'/'+v.sectorTotal+' · 目标 '+v.intervalSec+'秒 · 快照 '+(Number.isFinite(age)?Math.round(age)+'秒前':'--')+(Number.isFinite(v.tradeAgeSec)?' · 最旧有效行情 '+Math.round(v.tradeAgeSec)+'秒前':'');
   ingestFast(v);renderMarket(true);if(!raf)scene(lastFrame/1000);
   const valid=fresh&&['observed','insufficient'].includes(v.status);
   fastRows('jr-fast-sectors',valid?v.sectors:[],x=>fastRow(x.name+' '+x.symbol,x.changePct,x.relativePct));
   fastRows('jr-fast-themes',valid?v.themes:[],x=>fastRow(x.name,x.changePct,x.relativePct,x.coverage+'/'+x.total));
   fastRows('jr-fast-scanner',valid?v.scanner:[],x=>fastRow(x.symbol,x.changePct,x.relativePct));
  }catch(e){if(privateCloud)cloudNextPoll=Date.now()+30000;clearFast();renderMarket(true);if(!raf)scene(lastFrame/1000);$('jr-fast-status').textContent=privateCloud?'授权行情暂不可用 · 如登录过期请刷新页面':'私人高频服务暂不可用 · 公开快照仍保留';for(const id of ['jr-fast-sectors','jr-fast-themes','jr-fast-scanner'])fastRows(id,[],()=> '');}
  finally{fastBusy=false;}
 }
 refreshFast=syncFastRadar;
 if(privateCloud){
  setInterval(()=>{if(!document.hidden&&Date.now()>=cloudNextPoll)syncFastRadar()},1000);
 }else setInterval(syncFastRadar,10000);
 document.addEventListener('visibilitychange',syncFastRadar);syncFastRadar();
}
let privateSyncPromise=null,privateLastHealth=0,privateStatus='等待私人数据服务';
const optionProgress=new Map(),privateConfigured=new Set(),optionDemandStatus=new Map(),optionDemandAttempt=new Map();
const cloudOptionBusy=new Set();
const summaryCache=new Map(),summaryStatus=new Map(),summaryAttempt=new Map(),summaryFailures=new Map(),summaryQueue=[];let summaryActive=0,summaryObserver=null,summaryRenderTimer=null;const summaryDiag={queued:0,started:0,ok:0,failed:0,lastStatus:null,lastError:null};window.jtSummaryDiag=summaryDiag;
function summaryDiagText(){return ' · 摘要诊断 v53 已填'+summaryCache.size+'只 排队'+summaryDiag.queued+' 启动'+summaryDiag.started+' 成功'+summaryDiag.ok+' 失败'+summaryDiag.failed+(summaryDiag.lastStatus?' HTTP'+summaryDiag.lastStatus:'')+(summaryDiag.lastError?' '+summaryDiag.lastError:'')}
// Toolbar markup is built before observeSummaryRows queues in the same render,
// so counters on screen lagged one render (read as all-zero). Push updates
// straight to the diag spans on every queue/start/settle transition.
function updateSummaryDiag(){const t=summaryDiagText();document.querySelectorAll('.jr-summary-diag').forEach(el=>{if(el.textContent!==t)el.textContent=t})}
function queueSummary(symbol){
 if(!privateCloud||!symbol||summaryCache.has(symbol)||summaryStatus.get(symbol)==='loading')return;
 if(Date.now()-(summaryAttempt.get(symbol)||0)<300000)return;
 if(!summaryQueue.includes(symbol)){summaryQueue.push(symbol);summaryDiag.queued++;summaryStatus.set(symbol,'loading');updateSummaryDiag()}
 pumpSummaries();
}
function fetchTimeout(ms){const c=new AbortController();const t=setTimeout(()=>c.abort(),ms);return{signal:c.signal,done:()=>clearTimeout(t)}}
function patchSummaryRow(symbol,v){document.querySelectorAll('[data-strategy-row="'+symbol+'"]').forEach(rowEl=>{const iv=rowEl.querySelector('.jr-st-iv b');if(iv&&Number.isFinite(v.iv30))iv.textContent=fmt(v.iv30*100)+'%';const sub=rowEl.querySelector('.jr-st-iv small:last-child');if(sub){const q={near_expiry:'近到期口径',wide_spread:'价差宽',high_iv:'IV偏高'};const flags=(v.atmQuality||[]).map(x=>q[x]).filter(Boolean);sub.textContent=(v.iv30Method==='nearest_atm_estimate_no_spot'?'样本 IV（无标的价）':'ATM IV')+(v.atmDays!=null?'('+v.atmDays+'天)':'')+' '+(ok(v.atmIv)?fmt(v.atmIv*100)+'%':'--')+' · 价差 '+(ok(v.atmSpreadPct)?fmt(v.atmSpreadPct,1)+'%':'--')+(flags.length?' · ⚠'+flags.join('/'):'')};const note=rowEl.querySelector('.jr-event-content b');if(note)note.textContent='云端摘要 · '+v.contracts+' 份合约'})}
function fillExpiryFromSummary(v){const exp=$('js-option-expiry');if(!exp||optionCache.has(selected))return;const dates=v?.expiries?.length?v.expiries:(v?.atmExpiry?[v.atmExpiry]:[]);if(dates.length){exp.innerHTML=dates.map(x=>option(x,x+(x===v.atmExpiry?' · 摘要':''))).join('');const label=$('js-options-body')?.querySelector('[data-option-identity-expiry]');if(label)label.textContent='到期 '+exp.value+' · 摘要'}}
function pumpSummaries(){
 while(summaryActive<(cloudOptionBusy.size?1:3)&&summaryQueue.length){ // workbench chain first: summaries must not starve it

  const symbol=summaryQueue.shift();summaryActive++;summaryDiag.started++;updateSummaryDiag();summaryAttempt.set(symbol,Date.now());summaryStatus.set(symbol,'loading');
  const ft=fetchTimeout(60000);window.JTAuth.fetch('/_private/options-summary/'+encodeURIComponent(symbol),{credentials:'same-origin',cache:'no-store',signal:ft.signal})
   .then(async r=>{summaryDiag.lastStatus=r.status;const ct=r.headers.get('content-type')||'';if(!ct.includes('json'))throw Error('session_expired');if(!r.ok)throw Error((await r.json().catch(()=>({}))).status||'unavailable');return r.json()})
   .then(v=>{if(v.symbol!==symbol||v.feed!=='indicative')throw Error('mismatch');summaryFailures.delete(symbol);if(!optionCache.has(symbol))summaryCache.set(symbol,v);summaryStatus.delete(symbol);summaryDiag.ok++;updateSummaryDiag();if(!optionCache.has(symbol))patchSummaryRow(symbol,v);if(symbol===selected)fillExpiryFromSummary(v)})
   .catch(e=>{summaryDiag.failed++;updateSummaryDiag();summaryDiag.lastError=e.message||e.name;summaryAttempt.delete(symbol);const fails=(summaryFailures.get(symbol)||0)+1;summaryFailures.set(symbol,fails);const delay=Math.min(120000,30000*2**(fails-1))+([...symbol].reduce((a,c)=>a+c.charCodeAt(0),0)%10)*1000;const secs=Math.round(delay/1000);summaryStatus.set(symbol,e.message==='rate_limited'?'摘要请求受限 · '+secs+'秒后重试':(e.message==='timeout'||e.name==='TimeoutError'||e.name==='AbortError')?'摘要超时 · '+secs+'秒后重试':e.message==='provider_denied'?'摘要被拒绝 · '+secs+'秒后重试':e.message==='session_expired'?'登录过期 · 请刷新页面':'摘要暂不可用 · '+secs+'秒后重试');setTimeout(()=>{summaryStatus.delete(symbol);queueSummary(symbol)},delay)})
   .finally(()=>{ft.done();summaryActive--;clearTimeout(summaryRenderTimer);summaryRenderTimer=setTimeout(()=>{renderStrategy();renderOptions()},250);pumpSummaries()});
 }
}
function observeSummaryRows(){
 if(!privateCloud)return;
 // Queue every rendered row unconditionally: viewport/IntersectionObserver
 // gating left cards at 摘要排队加载 with zero requests issued when rows sat
 // below the fold or inside collapsed/hidden containers. Concurrency 3 +
 // 300s Worker cache bound the load; queueSummary dedups.
 const syms=new Set([...document.querySelectorAll('[data-strategy-row]')].map(el=>el.dataset.strategyRow));if(selected)syms.add(selected);
 // Rows may not be rendered yet (private view pending / d just loaded); queue
 // strategy-eligible symbols from data so filling does not wait on DOM rows.
 if(!syms.size)Object.entries(stockRows()).filter(([,x])=>x.structureFresh&&ok(x.change)&&ok(x.price)).slice(0,24).forEach(([k])=>syms.add(k));syms.forEach(s=>{if(!optionCache.has(s)&&!summaryCache.has(s))queueSummary(s)});summaryDiag.rows=syms.size;summaryDiag.privateCloud=privateCloud;
}
async function syncCloudOptions(force=false){
 const symbol=selected;
 if(!privateCloud||document.hidden||!symbol||cloudOptionBusy.has(symbol)||!$('js-options').open)return;
 // A fresh user selection must not be blocked by the 25s poll guard;
 // that left the contract table empty after switching symbols.
 if(!force&&Date.now()-(optionDemandAttempt.get(symbol)||0)<25000)return;
 optionDemandAttempt.set(symbol,Date.now());cloudOptionBusy.add(symbol);queueSummary(symbol);
 optionDemandStatus.set(symbol,'正在读取云端期权');renderOptions();
 try{
  const r=await window.JTAuth.fetch('/_private/options/'+encodeURIComponent(symbol),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(60000)});
  if(!r.ok){
   const reason=(await r.json().catch(()=>({}))).status;
   throw Error(({rate_limited:'行情请求受限',empty:'本次抽样无合约',not_configured:'云端行情未配置',provider_denied:'Alpaca 拒绝期权行情请求'})[reason]||(r.status===403?'私人会话未授权':'云端期权暂不可用'));
  }
  const chain=T.privateOptionChain(await r.json());
  if(chain.symbol!==symbol)throw Error('返回的期权标的不匹配');
  const latest=Math.max(0,...chain.contracts.flatMap(c=>[Date.parse(c.quoteAt)||0,Date.parse(c.tradeAt)||0]));
  chain.cloudMarketAt=latest;ingestOptionChain(symbol,chain);
  optionDemandStatus.delete(symbol);
 }catch(e){optionDemandAttempt.set(symbol,e.message==='行情请求受限'?Date.now()+35000:Date.now()-20000);optionDemandStatus.set(symbol,e.message==='Failed to fetch'?'云端期权连接失败':(e.name==='AbortError'||e.name==='TimeoutError')?'云端期权读取超时 · 自动重试':e.message);announceOptionHealth(optionCache.get(symbol)||{symbol,contracts:[]},e.message)}
 finally{cloudOptionBusy.delete(symbol);pumpSummaries();if(symbol===selected){renderOptions();renderStrategy()}}
}
if(privateCloud){setInterval(syncCloudOptions,30000);setInterval(()=>{if(!document.hidden){observeSummaryRows();pumpSummaries()}},15000)}
async function requestSelectedOption(force=false){
 if(privateCloud)return syncCloudOptions(force);
 if(!privateLocalToken||!selected||optionCache.has(selected)||!$('js-options').open)return;
 const symbol=selected;if(Date.now()-(optionDemandAttempt.get(symbol)||0)<60000)return;
 // Read existing authenticated snapshots before requesting new collection.
 if(privateSyncPromise||Date.now()-privateLastHealth>=5000)await syncPrivateOptions();
 if(selected!==symbol||optionCache.has(symbol)||!$('js-options').open||Date.now()-(optionDemandAttempt.get(symbol)||0)<60000)return;
 if(!window.jtPrivateHealth?.connected)return;
 optionDemandAttempt.set(symbol,Date.now());
 try{
  const r=await window.JTAuth.fetch('/_private/options/request/'+encodeURIComponent(symbol),{method:'POST',headers:{'X-JT-Private-Token':privateLocalToken},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw Error('request');
  const v=await r.json();optionDemandStatus.set(symbol,({queued:'已排队 · 等待采集',recent_attempt:'近期已尝试 · 等待快照',outside_session:'非交易时段',calendar_unavailable:'交易日历缺失或过期',cached:'休市 · 最近快照',closed_attempted:'休市初始化已尝试 · 等待开盘',budget_limit:'按需额度已达上限 · 可重启自定义名单',unsupported:'不在可采集股票池'})[v.status]||'采集状态待确认');
 }catch{optionDemandStatus.set(symbol,'本机服务不可用 · 请重新打开启动链接')}
 renderStrategy();
}
function syncPrivateOptions(){
 if(!privateLocalToken||document.hidden)return Promise.resolve();
 if(privateSyncPromise)return privateSyncPromise;
 privateSyncPromise=readPrivateOptions().finally(()=>{privateSyncPromise=null;privateLastHealth=Date.now()});
 return privateSyncPromise;
}
async function readPrivateOptions(){
 try{
  const headers={'X-JT-Private-Token':privateLocalToken},h=await window.JTAuth.fetch('/_private/health',{headers,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});
  if(!h.ok)throw Error('私人服务未授权或不可用');
  const status=await h.json();if(status.mode!=='private_loopback'||!Array.isArray(status.available))throw Error('私人服务格式无效');
  let changed=false,missed=0;
  optionProgress.clear();
  const labels={waiting:'等待本轮采集',collecting:'正在请求期权链',http_401:'401 · 请检查 Alpaca 密钥',http_403:'403 · 行情访问被拒',http_429:'429 · 请求受限',network:'行情网络连接失败',tls:'行情证书验证失败',empty:'本轮未返回有效合约',format:'期权数据格式异常',failed:'采集失败 · 查看终端'};
  for(const s of status.symbols||[]){
   const code=status.progress?.[s];
   if(status.pending?.includes(s))optionProgress.set(s,'已排队 · 等待采集');
   else if(Object.hasOwn(labels,code))optionProgress.set(s,labels[code]);
   else if(/^http_\d{3}$/.test(code))optionProgress.set(s,'行情请求失败 · HTTP '+code.slice(5));
   else if(status.status==='calendar_unavailable')optionProgress.set(s,'交易日历缺失或过期');
   else if(status.status==='outside_session')optionProgress.set(s,status.available.includes(s)?'休市 · 最近快照':(optionDemandStatus.get(s)||'休市 · 等待按需采集'));
  }
  privateConfigured.clear();for(const s of status.symbols||[])privateConfigured.add(s);
  // Authenticated local cache is independent of public radar availability.
  const available=[...new Set(status.available.filter(s=>typeof s==='string'&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(s)))];
  if(available.includes(selected))available.splice(available.indexOf(selected),1),available.unshift(selected);
  for(const symbol of available.slice(0,16)){
   const existing=optionCache.get(symbol),version=Date.parse(status.versions?.[symbol]);
   if(existing&&Number.isFinite(version)&&version<=Date.parse(existing.asOf))continue;
   try{
   const resp=await window.JTAuth.fetch('/_private/options/'+encodeURIComponent(symbol),{headers,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});
   if(!resp.ok){missed++;optionProgress.set(symbol,'本机读取失败 · HTTP '+resp.status);continue}
   const c=T.privateOptionChain(await resp.json());if(c.symbol!==symbol){missed++;continue}
   if(ingestOptionChain(symbol,c))changed=true;
   }catch(e){missed++;optionProgress.set(symbol,'期权快照读取或校验失败')}
  }
  privateStatus=({collected:'私人快照已采集',outside_session:'非交易时段 · 保留最近快照',partial_or_failed:'部分采集失败 · 保留最近有效快照',not_collected:'等待首次采集',calendar_unavailable:'交易日历缺失或过期 · 保留快照'})[status.status]||'私人服务状态未知';
  if(missed)privateStatus+=' · 部分快照读取失败';
  const configured=Array.isArray(status.symbols)?status.symbols.filter(x=>typeof x==='string').slice(0,16):status.available.slice(0,16);
  window.jtPrivateHealth={connected:true,service:privateStatus,publicSync:status.publicSync?.status||'disabled',publicChecked:status.publicSync?.lastChecked||null,rows:configured.map(symbol=>({symbol,asOf:optionCache.get(symbol)?.asOf||null,available:!!optionCache.get(symbol)}))};
  window.dispatchEvent(new Event('jt:private-health'));
  // Rendering failures must not be misreported as transport/auth failures.
  try{if(changed)renderMarket();else if(!$('js-options').open)renderStrategy()}catch(e){console.error(e)}
 }catch(e){optionProgress.clear();if(selected)optionProgress.set(selected,'请重新打开终端生成的本机链接');privateStatus='私人服务不可用 · 保留最近有效快照';window.jtPrivateHealth={...window.jtPrivateHealth,connected:false,service:privateStatus};window.dispatchEvent(new Event('jt:private-health'))}
 try{renderOptions()}catch(e){console.error(e)}
}
if(privateLocalToken){setInterval(syncPrivateOptions,60000);setInterval(()=>{if($('js-options').open&&!optionCache.has(selected))syncPrivateOptions()},5000);document.addEventListener('visibilitychange',syncPrivateOptions);setTimeout(syncPrivateOptions,1500);setInterval(()=>{if(!document.hidden&&$('js-options').open)requestSelectedOption()},15000)}
function renderOptions(){if(!$('js-options').open)return;const cached=optionCache.get(selected),c=cached?.symbol===selected?cached:null,head=$('js-options-body'),res=$('js-option-result'),exp=$('js-option-expiry'),prior=exp.value;
 const statusOpen=res.querySelector('.jr-option-banner')?.open;const oldSymbol=head.dataset.symbol,oldExpiry=head.dataset.expiry,oldScroller=res.querySelector('.jr-option-scroll'),oldStrike=oldScroller&&[...oldScroller.querySelectorAll('tr[data-chain-strike]')].find(r=>r.getBoundingClientRect().bottom>oldScroller.getBoundingClientRect().top+30)?.dataset.chainStrike,openFolds=oldSymbol===selected?new Set([...res.querySelectorAll('details[open]>summary')].map(x=>x.textContent.split(' · ')[0])):new Set(),scroll=oldSymbol===selected?res.querySelector('.jr-option-scroll')?.scrollTop||0:0;
 head.dataset.symbol=selected;
 const company=strategyNames[selected]||stockRows()[selected]?.name||selectedDetail(selected)?.name||Object.values(observationView.groups).flat().find(x=>x?.symbol===selected)?.name||'';
 const setExpiry=()=>{const e=head.querySelector('[data-option-identity-expiry]');if(e)e.textContent=exp.value?'到期 '+exp.value:'到期日待确认'};
 const stickyHeader=document.querySelector('header');head.style.setProperty('--jr-sticky-top',stickyHeader&&getComputedStyle(stickyHeader).position==='sticky'?stickyHeader.offsetHeight+'px':'0px');
try{renderStrategy()}catch(e){console.error(e)}head.innerHTML='<div class="jr-option-selected"><b>'+esc(selected||'选择股票')+'</b>'+(company&&company!==selected?'<strong>'+esc(company)+'</strong>':'')+'<span data-option-identity-expiry></span><span>'+esc(privateCloud?(optionDemandStatus.get(selected)||(c?.cloudMarketAt!=null?'云端期权':'期权快照')):privateLocalToken?privateStatus:c?'已载入本地合约快照':'暂无期权快照')+'</span><span class="jr-option-age">'+esc(optionSnapshotLabel(c))+'</span>'+(selected?'<a class="jr-option-link" target="_blank" rel="noopener" href="https://www.cboe.com/data/quotes/'+encodeURIComponent(selected)+'/options/">查看外部期权链 ↗</a>':'')+'</div>';
 $('js-option-filters').hidden=!c&&!privateRadarEnabled;

 if(!c){const sum=summaryCache.get(selected);exp.innerHTML=(sum?.expiries?.length?sum.expiries.map(x=>option(x,x+(x===sum.atmExpiry?' · 摘要':''))).join(''):sum?.atmExpiry?option(sum.atmExpiry,sum.atmExpiry+' · 摘要'):option('',privateCloud?'到期日加载中 · 正在采集':privateLocalToken?'等待本机采集':'等待导入快照'));res.innerHTML=empty(privateRadarEnabled?optionSnapshotLabel(null):'请在上方导入期权链 JSON · 仅在本页读取');setExpiry();return}
 const ref=c.collectionDateET||c.marketDate,h=$('js-option-horizon').value,side=$('js-option-side').value;let dates=[...new Set(c.contracts.map(x=>x.expiry))].sort().filter(x=>{const n=T.optionExpiryDays(x,ref);return h==='all'||(n!=null&&(h==='near'?n>=0&&n<=30:h==='mid'?n>30&&n<365:n>=365))});if(!dates.length){exp.innerHTML=option('','无可用到期日');res.innerHTML=empty('该到期范围暂无已采集的合约；不代表市场没有合约');setExpiry();return}exp.innerHTML=dates.map(x=>option(x,x)).join('');exp.value=dates.includes(prior)?prior:dates[0];
 let target=null,missingTarget=false;
 if(pendingOptionContract?.symbol===selected){
  target=c.contracts.find(x=>x.contract===pendingOptionContract.contract);
  if(target&&dates.includes(target.expiry)){exp.value=target.expiry;optionStrike=target.strike;optionShowAll=true;const observation=T.optionChanges(optionPrevious.get(selected),c)?.rows.find(x=>x.contract===target.contract);optionEvent=observation?.freshTrade&&observation.tradeAt?{contract:target.contract,ts:observation.tradeAt,date:T.optionTradeDate(observation.tradeAt)}:null;}
  else {missingTarget=true;optionStrike=null;optionEvent=null;}
 }
 head.dataset.expiry=exp.value;setExpiry();let z=T.optionSummary(c,exp.value),stale=ref!==d?.expectedDate&&ref!==d?.session?.date,rows=c.contracts.filter(x=>x.expiry===exp.value&&(side==='all'||side===x.type)),cov=T.optionCoverage(rows);
 const val=(x,n=2)=>ok(x)?fmt(x,n):'--';
 const midOf=x=>ok(x?.bid)&&ok(x?.ask)&&x.bid>0&&x.ask>=x.bid?(x.bid+x.ask)/2:null;
 const spreadOf=x=>{const m=midOf(x);return ok(m)&&m>0?((x.ask-x.bid)/m*100):null};
 const quoteAgeMin=(()=>{const ts=rows.map(x=>Date.parse(x.quoteAt)).filter(Number.isFinite);return ts.length?Math.max(0,Math.round((Date.now()-Math.max(...ts))/60000)):null})();
 const collectedET=new Intl.DateTimeFormat('zh-CN',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(c.asOf))+' ET';
 const ageText=quoteAgeMin==null?'--':quoteAgeMin>=60?Math.floor(quoteAgeMin/60)+'小时'+quoteAgeMin%60+'分钟':quoteAgeMin+'分钟';
 const isHistorical=stale||(quoteAgeMin!=null&&quoteAgeMin>30);
 const windowForExpiry=c.windows?.find(w=>{const days=T.optionExpiryDays(exp.value,ref);return days>=w.startDays&&days<=w.endDays});
 const banner=c.feed==='indicative'?'<details class="jr-option-banner"><summary><b>'+ (isHistorical?'历史报价':'延迟参考报价')+'</b><span>Alpaca Indicative · 非 OPRA 实时</span><span class="'+(isHistorical?'jr-option-warn':'')+'">'+(quoteAgeMin==null?'报价时间待确认':'最新报价年龄 '+ageText)+'</span><span>本到期 '+cov.n+' 份 · 部分抽样</span><span class="jr-option-status-hint">数据详情</span></summary><div class="jr-option-status-detail"><span>成交延迟约15分钟</span><span>采集 '+esc(collectedET)+'</span><span>全部 '+c.contracts.length+' 份合约'+(c.truncated?'（分页截断）':'（非全链）')+'</span><span>OI 日期 '+esc(c.volumeOi?.oiDate||'--')+'</span><span>本到期 OI 覆盖 '+cov.oi+'/'+cov.n+'</span>'+(windowForExpiry?.strikeRange?'<span>近期平值优先样本 $'+fmt(windowForExpiry.strikeRange.min)+'–$'+fmt(windowForExpiry.strikeRange.max)+'</span>':'')+(c.cache?'<span>缓存 '+(c.cache.state==='hit'?'命中 · '+esc(c.cache.ageSec)+'秒':'新采集')+' / '+esc(c.cache.ttlSec)+'秒</span>':'')+'</div></details>':'';
 const quoteDates=[...new Set(rows.map(x=>T.optionTradeDate(x.quoteAt)).filter(Boolean))].sort();
 const closeDate=quoteDates.at(-1),dv=selectedDetail(selected),dailyRef=detail?.stocks?.QQQ?.bars||[];
 const closeBar=closeDate&&closeDate<=expectedStructureDay()&&dailyRef.some(x=>x[0]===closeDate)?dv?.bars?.find(x=>x[0]===closeDate):null;
 const historicalSpot=!ok(c.spot)&&ok(closeBar?.[4])&&closeBar[4]>0?closeBar[4]:null;
 const historicalCandidate=ok(historicalSpot)?z.levels.filter(l=>[l.call,l.put].some(x=>T.optionTradeDate(x?.quoteAt)===closeDate)).reduce((a,x)=>!a||Math.abs(x.strike-historicalSpot)<Math.abs(a.strike-historicalSpot)?x:a,null)?.strike:null;
 const historicalAtm=ok(historicalCandidate)&&Math.abs(historicalCandidate/historicalSpot-1)<=.06?historicalCandidate:null;
 const atmLevel=z.levels.find(x=>x.strike===z.atm);
 const atmSpread=atmLevel?[atmLevel.call,atmLevel.put].filter(x=>{if(c.feed!=='indicative')return !!x;const u=c.underlyingReference,t=Date.parse(x?.quoteAt);return !!u&&ok(t)&&t<=Date.parse(c.asOf)&&t/1000>=u.sessionOpen&&t/1000<=u.sessionClose&&Math.abs(t-Date.parse(u.asOf))<=1800000}).map(spreadOf).filter(ok):[];
 const missingReason={unverified_spot:ok(historicalSpot)?(ok(historicalAtm)?'历史收盘参考，未验证同步标的价':'历史参考价附近未采集到执行价'):'缺少可信标的参考价',atm_not_sampled:'平值附近未被当前样本覆盖',unaligned_quote:'平值报价与标的时间未对齐'}[z.atmReason]||'供应商未返回有效 IV';
 const straddleReason=z.atmReason?missingReason:'缺少同执行价、同步有效 Call/Put 双边报价';
 const metric=(label,value,reason='')=>'<div class="jr-option-metric"><button type="button" data-option-help title="点击查看指标解释">'+esc(label)+' <span aria-hidden="true">ⓘ</span></button><b>'+esc(value)+'</b>'+(reason?'<small>'+esc(reason)+'</small>':'')+'</div>';
 const conclusion='<div class="jr-option-conclusion"><div class="jr-option-reference"><small>标的参考价 · UNDERLYING</small><b>'+(ok(c.spot)?'$'+fmt(c.spot):ok(historicalSpot)?'$'+fmt(historicalSpot):'--')+'</b><span>'+(ok(c.spot)?(c.underlyingReference?'IEX 同时段最近成交':'导入快照参考'):ok(historicalSpot)?'历史确认收盘 · '+closeDate:'标的参考价未验证')+'</span></div><div class="jr-option-core-metrics">'+metric('平值行权价 ATM',ok(z.atm)?fmt(z.atm):ok(historicalAtm)?fmt(historicalAtm):'--',ok(z.atm)?'样本内最接近参考价':ok(historicalAtm)?'历史收盘参考':missingReason)+metric('平值隐含波动率 IV',ok(z.iv)?fmt(z.iv*100)+'%':'--',ok(z.iv)?'':missingReason)+metric('跨式中价 Straddle',ok(z.straddle)?'±'+fmt(z.straddle):'--',ok(z.straddle)?'非预测':straddleReason)+metric('平值价差 Spread',atmSpread.length?fmt(Math.max(...atmSpread),1)+'%':'--',atmSpread.length?'买卖价差率':z.atmReason?missingReason:'缺少同步有效报价')+'</div></div>';
 let levels=z.levels.filter(x=>side==='all'||x[side]);
 const totalLevels=levels.length;
 if(!optionShowAll&&levels.length>15){
  const anchor=ok(z.atm)?levels.findIndex(x=>x.strike===z.atm):ok(historicalAtm)?levels.findIndex(x=>x.strike===historicalAtm):ok(c.spot)?levels.reduce((bi,x,i)=>Math.abs(x.strike-c.spot)<Math.abs(levels[bi].strike-c.spot)?i:bi,0):Math.floor(levels.length/2);
  const lo=Math.max(0,Math.min(anchor-7,levels.length-15));
  levels=levels.slice(lo,lo+15);
 }
 const cell=(x,tone)=>{if(!x)return '<td class="jr-chain-side '+tone+'">--</td>';
  const incompatible=ok(x.volume)&&ok(x.oi)&&c.feed==='indicative'&&!T.contractVolOI(c,x);
  return '<td class="jr-chain-side '+tone+'"><b>'+val(x.bid)+' / '+val(x.ask)+'</b><small>中价 '+val(midOf(x))+' · IV '+(ok(x.iv)?fmt(x.iv*100,1)+'%':'--')+'</small><small>价差 '+(ok(spreadOf(x))?fmt(spreadOf(x),1)+'%':'--')+'</small><div class="jr-chain-dated"><span>量 '+val(x.volume,0)+'<small>'+esc(x.volumeDate||(c.feed!=='indicative'?c.marketDate:null)||'--')+'</small></span><span>OI '+val(x.oi,0)+'<small>'+esc(x.oiDate||(c.feed!=='indicative'?c.oiDate:null)||'--')+'</small></span></div>'+(incompatible?'<small class="jr-option-warn">日期不匹配 · 不算量/OI</small>':'')+'</td>'};
 const coreTable='<div class="jr-option-chain-toolbar"><button type="button" class="jr-option-help" data-option-help>买价 / 卖价 Bid / Ask · 指标说明 ⓘ</button>'+(totalLevels>15?'<button type="button" class="jr-btn" data-option-showall aria-expanded="'+optionShowAll+'">'+(optionShowAll?'收起至参考附近 15 行':'展开全部 '+totalLevels+' 个执行价')+'</button>':'')+'</div><div class="jr-tablewrap jr-option-scroll"><table class="jr-table jr-option-core"><thead><tr><th class="jr-green">Call · 看涨</th><th>执行价</th><th class="jr-red">Put · 看跌</th></tr></thead><tbody>'+
  levels.map(level=>{const x=side==='all'?level:{strike:level.strike,[side]:level[side]};const isAtm=ok(z.atm)&&x.strike===z.atm,isHistorical=!isAtm&&ok(historicalAtm)&&x.strike===historicalAtm;
   return '<tr data-chain-strike="'+x.strike+'"'+(isAtm||isHistorical?' class="jr-option-atm"':'')+'>'+cell(x.call,'jr-chain-call')+'<td><button type="button" data-option-strike="'+String(x.strike)+'" aria-pressed="'+(optionStrike===x.strike)+'" title="在正股K线上标记行权价">'+fmt(x.strike)+(isAtm?' · ATM':isHistorical?' · 收盘参考':'')+'</button></td>'+cell(x.put,'jr-chain-put')+'</tr>'}).join('')+
  '</tbody></table></div>';
 const detailFold='<details class="jr-fold jr-option-detail"><summary>细节（覆盖率 / 指标 / 最近成交）</summary>'+
  '<div class="jr-note">'+esc(c.source)+' · '+esc(c.asOf)+' · OI日期 '+esc(c.volumeOi?.oiDate||c.oiDate||'--')+' · '+(c.scope==='full_expiry'?'所选到期日全链（导入方声明）':'部分合约，统计仅限已采集范围')+(c.truncated?' · 分页已截断':'')+'</div>'+
  '<div class="jr-option-quality">'+[['合约',cov.n],['双边报价',cov.quote],['成交时间',cov.trade],['IV覆盖',cov.iv],['累计量',cov.volume],['OI',cov.oi]].map(([k,v])=>'<div><small>'+esc(k)+'</small><b>'+(typeof v==='number'?v+'/'+cov.n:esc(v))+'</b></div>').join('')+'</div>'+
  '<div class="jr-metrics">'+[['平值平均 IV',ok(z.iv)?fmt(z.iv*100)+'%':'--'],['平值执行价',val(z.atm)],['ATM 跨式中价',ok(z.straddle)?'±'+fmt(z.straddle)+'（非预测）':'--'],['Call/Put 量',(ok(z.calls)&&ok(z.puts)?z.calls+' / '+z.puts+(z.volumeDate?' · '+z.volumeDate:''):'样本内 --')],['Call/Put 持仓量',(ok(z.callOI)&&ok(z.putOI)?z.callOI+' / '+z.putOI+(z.oiDate?' · '+z.oiDate:''):'--')],['OI 集中执行价',(z.callWall||z.putWall?('C '+(z.callWall??'--')+' / P '+(z.putWall??'--')):'--')]].map(([n,v])=>'<div><small>'+esc(n)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div>'+
  '<div class="jr-note">最近成交观察（最近一笔，不是累计成交量；未识别主动买卖方向）</div><div class="jr-tablewrap jr-option-scroll"><table class="jr-table"><thead><tr><th>合约</th><th>类型</th><th>行权价</th><th>最近成交价</th><th>最近一笔张数</th><th>成交时间</th><th>报价年龄</th></tr></thead><tbody>'+
  rows.filter(x=>x.tradeAt).sort((a,b)=>Date.parse(b.tradeAt)-Date.parse(a.tradeAt)).slice(0,20).map(x=>'<tr><td>'+esc(x.contract||'--')+'</td><td>'+esc(x.type)+'</td><td><button type="button" data-option-strike="'+String(x.strike)+'" data-option-contract="'+esc(x.contract||'')+'" data-option-trade-at="'+esc(x.tradeAt||'')+'" aria-pressed="'+(optionEvent?.contract===x.contract)+'">'+fmt(x.strike)+'</button></td><td>'+val(x.lastTradePrice)+'</td><td>'+val(x.lastTradeSize,0)+'</td><td>'+esc(x.tradeAt)+'</td><td>'+esc(optionAgeLabel(x.quoteAt))+'</td></tr>').join('')+
  '</tbody></table></div></details>';
 const targetNote=target?'<div class="jr-option-target" role="status">定位 '+esc(target.contract)+' · '+esc(target.type==='call'?'Call 看涨':'Put 看跌')+' · '+esc(target.expiry)+' · $'+fmt(target.strike)+'</div>':missingTarget?'<div class="jr-option-target jr-option-warn" role="status">所选合约 '+esc(pendingOptionContract.contract)+' 不在当前抽样；下方是参考链，不是该异动合约。</div>':'';
 const glossary='<details class="jr-fold jr-option-detail" id="js-option-glossary"><summary>指标说明 · Glossary</summary><div class="jr-note">IV 隐含波动率：由期权报价反推的年化波动率，不代表方向。ATM 平值：标的参考价附近的执行价；无验证标的价时仅显示历史参考。IV30：30天平值波动率估算；有两侧期限时按总方差插值。Bid/Ask 买价/卖价；中价=(Bid+Ask)/2；价差=(Ask−Bid)/中价。跨式中价=同执行价 Call 与 Put 中价之和，非预测。Volume 成交量：指定交易日累计张数；OI 未平仓量：日终存量；量/OI=同合约的成交量÷同日或经上一成交日核对的持仓量；日期不匹配不计算，非资金流。Call/Put 看涨/看跌成交量比仅限同日样本，不能推断方向。</div></details>';
 res.innerHTML=banner+targetNote+conclusion+coreTable+detailFold+glossary;
 const enriched=rows.filter(x=>x.datedOI||x.dailyVolume||ok(x.multiplier));
 if(enriched.length)res.innerHTML+='<div class="jr-option-changes"><div class="jr-sub">持仓与已完成日成交量 <span class="jr-sub-en">DATED METRICS</span></div><div class="jr-note">仅展示有独立来源及日期的合约数据；不同日期不直接计算比率。部分抽样，不代表全链累计值。</div><div class="jr-tablewrap"><table class="jr-table"><thead><tr><th>合约</th><th>OI</th><th>OI日期</th><th>日成交量</th><th>成交量日期</th><th>乘数</th></tr></thead><tbody>'+enriched.slice(0,300).map(x=>'<tr><td><button type="button" data-option-strike="'+String(x.strike)+'" data-option-contract="'+esc(x.contract||'')+'">'+esc(x.contract||x.type+' '+fmt(x.strike))+'</button></td><td>'+val(x.datedOI?.value,0)+'</td><td>'+esc(x.datedOI?.date||'--')+'</td><td>'+val(x.dailyVolume?.value,0)+'</td><td>'+esc(x.dailyVolume?.date||'--')+'</td><td>'+val(x.multiplier,0)+'</td></tr>').join('')+'</tbody></table></div></div>';
 const long=T.leapsResearch(c,exp.value,side);
 if(T.optionExpiryDays(exp.value,ref)>=365)res.innerHTML+='<div class="jr-option-changes"><div class="jr-sub">长期期权研究 <span class="jr-sub-en">LEAPS LAB</span></div><div class="jr-note">到期≥365天；报价中价不是实际可成交价格，Indicative 报价非原始 OPRA 报价。标的快照未验证时，不计算价内外或内在价值。非合约推荐。</div><div class="jr-tablewrap"><table class="jr-table"><thead><tr><th>合约 / 行权价</th><th>剩余天数</th><th>报价中价</th><th>价差%</th><th>行权价偏离标的%</th><th>内在价值</th><th>时间价值</th><th>IV / OI</th></tr></thead><tbody>'+long.slice(0,300).map(x=>'<tr><td><button type="button" data-option-strike="'+String(x.strike)+'" data-option-contract="'+esc(x.contract||'')+'" data-option-trade-at="'+esc(x.tradeAt||'')+'">'+esc(x.contract||x.type.toUpperCase()+' '+fmt(x.strike))+'</button></td><td>'+x.dte+'</td><td>'+val(x.mid)+'</td><td>'+val(x.spreadPct)+'</td><td>'+pct(x.moneyness)+'</td><td>'+val(x.intrinsic)+'</td><td>'+val(x.extrinsic)+'</td><td>'+(ok(x.iv)?fmt(x.iv*100)+'%':'--')+' / '+val(x.oi,0)+'</td></tr>').join('')+'</tbody></table></div></div>';
 const changes=T.optionChanges(optionPrevious.get(selected),c);
 const v=selectedDetail(selected),rp=referencePrice(selected,v),day=tech(v,'1D'),week=tech(v,'1W'),overlaps=offset===0&&period==='1D'&&v?.date===d?.expectedDate&&ref===d?.date&&!freshness().stale?T.optionZoneOverlap(changes,day,week,rp.price,ref):[];
 const shown=overlaps.filter(x=>x.expiry===exp.value&&(side==='all'||side===x.type));
 res.innerHTML+='<details class="jr-fold jr-option-detail"><summary>行权价与技术区域观察</summary><div class="jr-option-changes"><div class="jr-sub">行权价与技术区域观察 <span class="jr-sub-en">TECHNICAL OVERLAP</span></div><div class="jr-note">同日期快照、有效日线；变化合约行权价距已有多类技术区≤0.25×日ATR。仅价格位置重合，不是资金方向或预测信号。参考 '+esc(rp.label)+'</div>'+(!shown.length?empty('暂无符合条件的区域重合，或缺少同日期有效数据'):'<div class="jr-tablewrap"><table class="jr-table"><thead><tr><th>合约</th><th>技术区域</th><th>距离 ATR</th><th>依据</th></tr></thead><tbody>'+shown.slice(0,20).map(x=>'<tr><td><button type="button" data-option-strike="'+String(x.strike)+'" data-option-contract="'+esc(x.contract)+'" data-option-trade-at="'+esc(x.tradeAt||'')+'">'+esc(x.contract)+'</button></td><td>'+fmt(x.zoneLow)+'–'+fmt(x.zoneHigh)+'</td><td>'+fmt(x.distanceATR)+'</td><td>'+esc(x.labels.join(' / '))+'</td></tr>').join('')+'</tbody></table></div>')+'</div>';

 const anomalyRows=(c.anomalies||[]).filter(x=>x.expiry===exp.value&&(side==='all'||side===x.type));
 const flagName={strong_vol_oi:'强异动 量/OI≥1且量≥500',watch_vol_oi:'观察 量/OI≥0.5且量≥1000',volume_surge:'量比异动 今量≥昨量×2且量≥500',concentration:'集中度 单合约≥样本总量的10%且量≥500'};
 res.innerHTML+='<details class="jr-fold jr-option-detail"><summary>量/OI 异动观察'+(anomalyRows.length?' · '+anomalyRows.length+' 份':'')+'</summary><div class="jr-option-changes"><div class="jr-sub">量/OI 异动观察（延迟口径） <span class="jr-sub-en">VOLUME / OI ANOMALY</span></div><div class="jr-note">Alpaca Indicative · 成交延迟约15分钟 · 非 OPRA 实时；量为当日累计，OI 为日终口径'+(c.volumeOi?.oiDate?'（'+esc(c.volumeOi.oiDate)+'）':'')+'。阈值：强异动 量/OI≥1.0 且量≥500；观察 量/OI≥0.5 且量≥1000；量比 今量≥昨全天量×2 且量≥500；集中度 单合约≥样本总量10% 且量≥500。只说明参与度异常，不推断买入/卖出、开仓/平仓、机构方向或资金流。</div>'+(!anomalyRows.length?empty('本到期范围内暂无达到阈值的量/OI 异动，或量/OI 数据暂不可用'):'<div class="jr-tablewrap jr-option-scroll"><table class="jr-table"><thead><tr><th>合约</th><th>异动</th><th>量（延迟）</th><th>OI</th><th>量/OI</th><th>今/昨量</th><th>占样本量</th><th>IV</th></tr></thead><tbody>'+anomalyRows.slice(0,30).map(x=>'<tr><td><button type="button" data-option-strike="'+String(x.strike)+'" data-option-contract="'+esc(x.contract)+'">'+esc(x.contract)+'</button></td><td>'+esc((x.flags||[]).map(f=>flagName[f]||f).join(' · '))+'</td><td>'+val(x.volume,0)+'<small>'+esc(x.volumeDate||'--')+'</small></td><td>'+val(x.oi,0)+'<small>'+esc(x.oiDate||'--')+'</small></td><td>'+(ok(x.volOi)?(x.volOi>50?'>50x · OI极小':fmt(x.volOi,2)+'x'):'--')+'</td><td>'+(ok(x.prevRatio)?fmt(x.prevRatio,2)+'x':'--')+'</td><td>'+(ok(x.share)?fmt(x.share*100,1)+'%':'--')+'</td><td>'+(ok(x.iv)?fmt(x.iv*100,1)+'%':'--')+'</td></tr>').join('')+'</tbody></table></div>')+'</div></details>';
 const flagLabel={new_latest_trade:'最新成交刷新',mid_change:'中价变化',iv_change:'IV 变化',spread_widening:'价差变宽'};
 const changeRows=changes?changes.rows.filter(x=>x.expiry===exp.value&&(side==='all'||side===x.type)):[];
 const pp=v=>ok(v)?(v>0?'+':'')+fmt(v,1)+' 个百分点':'--';
 res.innerHTML+='<details class="jr-fold jr-option-detail"><summary>快照变化观察'+(changes?' · '+changeRows.length+' 份':'')+'</summary><div class="jr-option-changes"><div class="jr-sub">快照变化观察 <span class="jr-sub-en">SNAPSHOT CHANGES</span></div>'+(!changes?empty('等待同一标的下一份时间递增的 Indicative 快照；上一份已保留在本会话，刷新不丢'):'<div class="jr-note">'+esc(changes.previousAt)+' → '+esc(changes.currentAt)+' · 匹配 '+changes.matched+'/'+changes.currentCount+' 份 · 只观察 IV / 价差 / 中价 / 最新成交刷新，量/OI 异动见上方折叠；不推断资金流、扫单或开平仓。</div>'+(!changeRows.length?empty('本到期范围内暂无达到观察阈值的变化（IV ≥2 个百分点、价差变宽 ≥10 个百分点、中价 ≥10%）'):'<div class="jr-tablewrap jr-option-scroll"><table class="jr-table"><thead><tr><th>合约</th><th>观察</th><th>中价变化</th><th>IV 变化</th><th>价差变化</th></tr></thead><tbody>'+changeRows.slice(0,30).map(x=>'<tr><td><button type="button" data-option-strike="'+String(x.strike)+'" data-option-contract="'+esc(x.contract)+'" data-option-trade-at="'+esc(x.freshTrade?x.tradeAt||'':'')+'">'+esc(x.contract)+'</button></td><td>'+esc((x.flags||[x.flag]).map(f=>flagLabel[f]||f).join(' · '))+'</td><td>'+pct(x.midChangePct)+'</td><td>'+pp(x.ivChangePp)+'</td><td>'+pp(x.spreadChangePp)+'</td></tr>').join('')+'</tbody></table></div>'))+'</div></details>';
 if(statusOpen&&oldSymbol===selected&&res.querySelector('.jr-option-banner'))res.querySelector('.jr-option-banner').open=true;
 for(const fold of res.querySelectorAll('details'))if(openFolds.has(fold.querySelector('summary')?.textContent.split(' · ')[0]))fold.open=true;
 const scroller=res.querySelector('.jr-option-scroll');
 if(scroller){
  const targetStrike=target?.strike??(oldSymbol===selected&&oldExpiry===exp.value&&!optionFocusAtm?Number(oldStrike):null);
  const anchor=[...scroller.querySelectorAll('tr[data-chain-strike]')].find(r=>Number(r.dataset.chainStrike)===targetStrike)||scroller.querySelector('.jr-option-atm');
  if(anchor&&(target||optionFocusAtm||oldSymbol!==selected||oldExpiry!==exp.value||oldStrike))scroller.scrollTop=Math.max(0,scroller.scrollTop+anchor.getBoundingClientRect().top-scroller.getBoundingClientRect().top-scroller.clientHeight/2+anchor.offsetHeight/2);
  else scroller.scrollTop=oldSymbol===selected&&oldExpiry===exp.value?scroll:0;
 }
 optionFocusAtm=false;
}
$('js-imbalance-detail').addEventListener('toggle',()=>{if($('js-imbalance-detail').open)drawChart()});
$('js-scanner').addEventListener('toggle',renderScanner);$('js-scan-filter').onchange=renderScanner;$('js-scan-pool').onchange=renderScanner;
$('js-options').addEventListener('toggle',()=>{renderOptions();requestSelectedOption()});$('js-option-expiry').onchange=()=>{pendingOptionContract=null;optionShowAll=false;optionStrike=null;optionEvent=null;optionFocusAtm=true;renderOptions();drawChart()};$('js-option-horizon').onchange=()=>{pendingOptionContract=null;optionShowAll=false;optionStrike=null;optionEvent=null;optionFocusAtm=true;renderOptions();drawChart()};$('js-option-side').onchange=()=>{optionShowAll=false;renderOptions()};
$('js-option-result').addEventListener('click',e=>{if(e.target.closest('[data-option-help]')){const g=$('js-option-glossary');if(g){g.open=true;g.querySelector('summary')?.focus({preventScroll:true});g.scrollIntoView({block:'nearest'})}return}if(e.target.closest('[data-option-showall]')){optionShowAll=!optionShowAll;optionFocusAtm=true;renderOptions();const toggle=$('js-option-result').querySelector('[data-option-showall]');toggle?.focus({preventScroll:true});return}const b=e.target.closest('[data-option-strike]');if(!b)return;pendingOptionContract=null;const v=Number(b.dataset.optionStrike);const contract=b.dataset.optionContract,ts=b.dataset.optionTradeAt;const same=optionStrike===v&&((!contract&&!optionEvent)||(contract&&optionEvent?.contract===contract));optionStrike=same?null:v;optionEvent=!same&&contract&&ts?{contract,ts,date:T.optionTradeDate(ts)}:null;drawChart()});
$('js-option-clear').onclick=()=>{optionCache.delete(selected);optionPrevious.delete(selected);try{const store=readOptionStore();delete store[selected];optionStoreMemory=JSON.stringify(store)}catch{};optionStrike=null;optionEvent=null;$('js-option-error').textContent='';drawChart();renderMarket()};
async function exportOptionBundle(){
 if(!privateLocalToken)return;
 const note=$('js-option-error');
 try{
  const r=await window.JTAuth.fetch('/_private/options/export',{headers:{'X-JT-Private-Token':privateLocalToken},cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('本机期权服务不可用');
  const raw=await r.json();if(!raw.snapshots?.length)throw Error('尚无已采集期权，请检查本机采集状态');
  const blob=new Blob([JSON.stringify(raw)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='JT-options-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  note.textContent='已导出 '+new Set(raw.snapshots.map(x=>x.symbol)).size+' 只股票快照，仅供本人研究';
 }catch(e){note.textContent=String(e.message||e);$('js-options').open=true}
}
$('js-option-export').hidden=!privateLocalToken;
$('js-option-export').onclick=exportOptionBundle;
$('js-option-file').onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
  if(file.size>12000000)throw Error('文件超过12MB');
  const raw=JSON.parse(await file.text()),batch=raw?.schema==='jt-options-bundle-v1',rows=T.optionImportBatch(raw);
  if(!Object.keys(stockRows()).length)throw Error('股票池未加载，请稍后重试');
  const valid=rows.filter(c=>researchRow(c.symbol)),imported=new Set();
  if(!valid.length)throw Error('不在当前股票池');
  for(const c of valid){
   if(ingestOptionChain(c.symbol,c))imported.add(c.symbol);
  }
  if(!imported.size)throw Error('没有更新的期权快照');
  optionStrike=null;optionEvent=null;
  if(!batch){chooseSymbol(valid[0].symbol);$('js-options').open=true}
  renderMarket();renderOptions();
  $('js-option-error').textContent='已导入 '+imported.size+' 只股票期权快照'+(rows.length!==valid.length?' · 跳过股票池外快照':'')+' · 本会话保留上一份作变化观察';
 }catch(err){$('js-option-error').textContent=String(err.message||err);$('js-options').open=true}
 finally{e.target.value=''}
};

function drawChart(){
 const v=selectedDetail(selected),b=period==='1W'?v?.weekBars:v?.bars;
 const cursor=b?.length?b[Math.max(0,b.length-1-cl(offset,0,Math.max(0,b.length-25)))][0]:null,history=offset>0;
 const x=tech(v,period,history?cursor:null),day=tech(v,'1D',history||period==='1W'?cursor:null),week=tech(v,'1W',history||period==='1W'?cursor:null),st=x?.structure,ind=x?.ind;
 const rp=referencePrice(selected,v,history?cursor:null),price=rp.price;
 const refs=day?.ind;renderImbalance(v,x,day,week,price,rp.label,history);renderScanner();renderOptions();
 $('js-chartstatus').textContent=selected?selected+' · '+(period==='1W'?'已完成周线':'已完成日线')+' · '+(x?.date||'--')+(observationMember(selected)&&!stockRows()[selected]?' · 扩展观察 / 不参与核心评分':'')+(manualDetails.has(selected)&&v===manualDetails.get(selected)?' · 独立按需 · '+manualDetails.get(selected).source:'')+(history?' · 历史截面':'')+(v?.date!==expectedStructureDay()?' · 日线滞后/缺失':''):'选择股票';
 $('js-layers').innerHTML=Object.entries(layers).map(([k,on])=>'<label class="jr-check"><input type="checkbox" data-layer="'+k+'" '+(on?'checked':'')+'>'+k+'</label>').join('');
 document.querySelectorAll('[data-period]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.period===period)));
 const metric=(n,x)=>'<div><small>'+esc(n)+'</small><b>'+esc(x)+'</b></div>';
 $('js-metrics').innerHTML=Object.entries({RSI:ind?.rsi,ATR:ind?.atr,MA20:ind?.ma20,MA50:ind?.ma50,MA200:ind?.ma200,'BOLL上轨':ind?.bollUpper,'BOLL下轨':ind?.bollLower,MACD:ind?.macd,'MACD信号':ind?.macdSignal,'52周高':refs?.high52,'52周低':refs?.low52,RVOL:ind?.rvol,[period==='1W'?'5周收益':'5日收益']:ind?.ret5,'开盘跳空%':ind?.gap,'结构支撑':st?.support,'结构阻力':st?.resistance,'失效参考位':st?.invalidation}).map(([n,x])=>metric((['结构支撑','结构阻力','失效参考位'].includes(n)?'':n.startsWith('52周')?'':period==='1W'?'周线 ':'日线 ')+n,fmt(x)+((n==='5日收益'||n==='5周收益'||n==='开盘跳空%')&&ok(x)?'%':''))).join('');
 const bias=(n,ma)=>metric((period==='1W'?'周线 ':'日线 ')+'MA'+n+' 乖离率',ok(x?.price)&&ok(ma)&&ma>0?pct((x.price/ma-1)*100):'待确认（连续 '+(x?.continuous||0)+' 根）');
 $('js-metrics').innerHTML+=bias(20,ind?.ma20)+bias(50,ind?.ma50)+bias(200,ind?.ma200);
 const g=groups().find(g=>g.name===selectedSector&&g.members.includes(selected))||groups().find(g=>g.members.includes(selected));
 $('js-risk').textContent=st?'当前 '+status(st.trend)+' · 最近 '+(st.last?st.last.kind+' '+st.last.date:'无确认事件')+(g?' · '+g.name+'评分 '+fmt(g.score,1)+(ok(g.score)&&g.score>=75&&st.trend===-1?' · 产业强、个股结构弱，存在背离':''):''):'暂无已确认结构';
 const svg=$('js-chart');svg.replaceChildren();chartState=null;
 const el=(tag,attrs,t,parent=svg)=>{let e=document.createElementNS(NS,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));if(t!=null)e.textContent=t;parent.append(e);return e};
 if(!T||!b||b.length<2){el('text',{x:450,y:240,fill:'#93aabd','text-anchor':'middle','font-size':17},'暂无真实K线，不显示模拟走势');$('js-ohlc').textContent='OHLCV 待采集';return}
 span=cl(span,25,300);offset=cl(offset,0,Math.max(0,b.length-25));const end=b.length-offset,start=Math.max(0,end-span),a=b.slice(start,end),W=820,top=20,bot=312;
 let min=Math.min(...a.map(x=>x[3])),max=Math.max(...a.map(x=>x[2]));const margin=Math.max((max-min)*.08,max*.002);min-=margin;max+=margin;
 const X=i=>14+(i+.5)*W/a.length,Y=p=>top+(max-p)/(max-min)*(bot-top),bw=Math.max(1,W/a.length*.62),pendingLabels=[];
 const label=(text,x,y,c,priority,tip)=>pendingLabels.push({text,x,y,color:c,priority,tip,width:Math.ceil([...text].reduce((n,ch)=>n+(ch.charCodeAt(0)>255?11:6.5),0))+12,height:16});
 el('rect',{x:0,y:0,width:900,height:530,fill:'#0a1320'});
 for(let j=0;j<=6;j++){let y=top+(bot-top)*j/6;el('line',{x1:10,x2:840,y1:y,y2:y,stroke:'#26384c'});el('text',{x:849,y:y+4,fill:'#8ba1b7','font-size':11},fmt(max-(max-min)*j/6))}
 const cf=T.confluence(day,week,price);
 const shade=(z,name,priority,color)=>{const [lo,hi]=z.remaining||[z.low,z.high];if(hi<min||lo>max)return;let sx=z.date?a.findIndex(b=>b[0]>=z.date):0;if(sx<0)return;let x1=Math.max(12,X(sx)-bw/2),y1=Y(Math.min(max,hi)),y2=Y(Math.max(min,lo));const e=el('rect',{x:x1,y:y1,width:Math.max(0,840-x1),height:Math.max(1,y2-y1),fill:color,'fill-opacity':.09,stroke:color,'stroke-opacity':.5,'stroke-dasharray':'3 4'});el('title',{},name+' '+fmt(lo)+'–'+fmt(hi)+' '+(z.date||''),e);label(name+' '+fmt(lo)+'–'+fmt(hi),x1+4,(y1+y2)/2-8,color,priority,name+' '+fmt(lo)+'–'+fmt(hi))};
 for(const kind of ['GAP','FVG'])if(layers[kind])for(const z of activeRegions(x,price,kind).slice(0,2))shade(z,kind,60,z.direction===1?'#57d5a8':'#ec8196');
 if(layers['供需区'])for(const z of (x?.zones||[]).filter(z=>!z.invalidatedAt&&!z.uncertain).sort((a,b)=>T.distance(price,a.low,a.high)-T.distance(price,b.low,b.high)).slice(0,2))shade(z,z.direction===1?'需求区':'供给区',40,'#78add6');
 if(layers['共振区']&&cf.length)shade(cf[0],'共振',70,'#dfb36a');
 const av=(i,n)=>i+1>=n?b.slice(i-n+1,i+1).reduce((s,x)=>s+x[4],0)/n:null;
 const paths=(vals,c,dash)=>{let segments=[],seg=[];vals.forEach((v,i)=>{if(!ok(v)){if(seg.length)segments.push(seg);seg=[]}else seg.push(X(i)+','+Y(v))});if(seg.length)segments.push(seg);segments.forEach(q=>el('polyline',{points:q.join(' '),stroke:c,'stroke-width':1.2,'stroke-dasharray':dash||'',fill:'none'}))};
 if(layers.MA)[[20,'#dfb36a'],[50,'#5ea9dd'],[200,'#ba8ce9']].forEach(([n,c])=>paths(a.map((x,i)=>av(start+i,n)),c));
 if(layers.BOLL){for(let sign of [-1,1])paths(a.map((x,i)=>{let n=start+i,m=av(n,20);return m==null?null:m+sign*2*Math.sqrt(b.slice(n-19,n+1).reduce((s,z)=>s+(z[4]-m)**2,0)/20)}),'#7b98d7','3 3')}
 a.forEach((x,i)=>{let c=x[4]>=x[1]?'#45cfa0':'#e66c88';el('line',{x1:X(i),x2:X(i),y1:Y(x[2]),y2:Y(x[3]),stroke:c});el('rect',{x:X(i)-bw/2,y:Y(Math.max(x[1],x[4])),width:bw,height:Math.max(1,Math.abs(Y(x[1])-Y(x[4]))),fill:c})});
 if(layers.levels&&st)for(const z of T.mergeLevels(st))if(z.price>=min&&z.price<=max){el('line',{x1:12,x2:840,y1:Y(z.price),y2:Y(z.price),stroke:z.color,'stroke-dasharray':'5 5',opacity:.7});label(z.label,665,Y(z.price)-18,z.color,100,z.label)}
 for(const e of st?.events||[]){if(e.kind==='BOS'&&!layers.BOS||e.kind==='MSS'&&!layers.MSS||e.kind==='BREAK'&&!layers.BOS)continue;let i=a.findIndex(x=>x[0]===e.date),j=a.findIndex(x=>x[0]===e.pivotDate);if(i<0||e.price<min||e.price>max)continue;let y=Y(e.price),c=e.kind==='MSS'?'#e9bd78':e.direction>0?'#55e5ad':'#ff8095';el('line',{x1:X(Math.max(0,j)),x2:X(i),y1:y,y2:y,stroke:c,'stroke-dasharray':'4 3','stroke-width':1.4});el('circle',{cx:X(i),cy:y,r:3,fill:c});label(e.kind+(e.direction>0?' ↑':' ↓'),X(i)+5,y+(e.direction>0?-20:6),c,50+i/a.length*8,e.kind+' '+e.date+' · '+fmt(e.price));const marker=el('circle',{cx:X(i),cy:y,r:7,fill:'transparent',tabindex:0});el('title',{},e.kind+' '+e.date+' · '+fmt(e.price),marker)}
 if(ok(optionStrike)){if(optionStrike>=min&&optionStrike<=max){el('line',{x1:12,x2:840,y1:Y(optionStrike),y2:Y(optionStrike),stroke:'#e8c183','stroke-width':1.6,'stroke-dasharray':'7 4'});label('期权行权价 '+fmt(optionStrike),480,Y(optionStrike)-18,'#e8c183',110,'所选合约行权价，非预测支撑阻力');}else $('js-chartstatus').textContent+=' · 所选行权价 '+fmt(optionStrike)+' 超出当前图表范围';}
 if(optionEvent?.date){const i=period==='1D'?a.findIndex(x=>x[0]===optionEvent.date):-1;$('js-chartstatus').textContent+=' · 合约 '+optionEvent.contract+' · 成交 '+optionEvent.ts+(i<0?'（当前日线范围无对应交易日）':'（仅交易日定位）');if(i>=0){el('line',{x1:X(i),x2:X(i),y1:top,y2:bot,stroke:'#e8c183','stroke-dasharray':'3 4','stroke-width':1.5});label('期权成交日 '+optionEvent.date,X(i)+4,top+6,'#e8c183',115,optionEvent.contract+' '+optionEvent.ts+'；非分钟级定位');}}
 for(const q of T.labels(pendingLabels,840,top,bot)){const g=el('g',{class:'jr-chart-label',tabindex:0});el('rect',{x:q.x,y:q.y,width:q.w,height:q.h,rx:3,fill:'#0a1320','fill-opacity':.94,stroke:q.color,'stroke-opacity':.24},null,g);el('text',{x:q.x+5,y:q.y+11,fill:q.color,'font-size':10},q.text,g);el('title',{},q.tip||q.text,g)}
 const vmax=Math.max(1,...a.map(x=>x[5]));if(layers.volume){el('text',{x:10,y:332,fill:'#8ea6ba','font-size':10},'VOLUME');a.forEach((x,i)=>{let h=x[5]/vmax*51;el('rect',{x:X(i)-bw/2,y:386-h,width:bw,height:h,fill:x[4]>=x[1]?'#39b58b88':'#d35e7888'})})}
 if(layers.RSI){let u=null,dn=null,rs=[];for(let j=1;j<b.length;j++){let ch=b[j][4]-b[j-1][4];if(j===14){let dif=b.slice(0,15).map((x,k)=>k?x[4]-b[k-1][4]:0).slice(1);u=dif.reduce((s,x)=>s+Math.max(0,x),0)/14;dn=dif.reduce((s,x)=>s+Math.max(0,-x),0)/14}else if(j>14){u=(u*13+Math.max(ch,0))/14;dn=(dn*13+Math.max(-ch,0))/14}if(j>=14)rs[j]=u===0&&dn===0?50:dn===0?100:100-100/(1+u/dn)}
 const R=x=>450-x*.56;[30,70].forEach(n=>{el('line',{x1:10,x2:840,y1:R(n),y2:R(n),stroke:'#765c98','stroke-dasharray':'3 4'});el('text',{x:849,y:R(n)+3,fill:'#a69bbf','font-size':10},n)});el('polyline',{points:a.map((x,i)=>ok(rs[start+i])?X(i)+','+R(rs[start+i]):null).filter(Boolean).join(' '),stroke:'#b99cf0','stroke-width':1.3,fill:'none'});el('text',{x:10,y:397,fill:'#b99cf0','font-size':10},'RSI 14 (Wilder)')}
 if(layers.MACD){let e12=null,e26=null,sig=null,hist=[];b.forEach((x,i)=>{e12=e12==null?x[4]:e12+(x[4]-e12)*2/13;e26=e26==null?x[4]:e26+(x[4]-e26)*2/27;let m=e12-e26;sig=sig==null?m:sig+(m-sig)*2/10;hist[i]=m-sig});let mm=Math.max(.0001,...hist.slice(start,end).map(Math.abs));a.forEach((x,i)=>{let h=hist[start+i]/mm*20;el('rect',{x:X(i)-bw/2,y:482-Math.max(0,h),width:bw,height:Math.max(1,Math.abs(h)),fill:h>=0?'#42c99a':'#e36c86'})});el('text',{x:10,y:459,fill:'#90a8bf','font-size':10},'MACD histogram (EMA)')}
 for(let i=0;i<a.length;i+=Math.max(1,Math.ceil(a.length/6)))el('text',{x:X(i),y:520,fill:'#8ea4ba','font-size':10,'text-anchor':'middle'},a[i][0].slice(5));
 const cross=el('g',{visibility:'hidden',id:'js-cross'});el('line',{id:'js-cv',x1:0,x2:0,y1:10,y2:503,stroke:'#a7bed0','stroke-dasharray':'4 4'},null,cross);el('line',{id:'js-ch',x1:10,x2:840,y1:0,y2:0,stroke:'#a7bed0','stroke-dasharray':'4 4'},null,cross);
 chartState={a,X,W,offset,span};showOHLC(a.at(-1));
}
function showOHLC(x){if(!x)return;$('js-ohlc').textContent=x[0]+' · O '+fmt(x[1])+' H '+fmt(x[2])+' L '+fmt(x[3])+' C '+fmt(x[4])+' · V '+x[5].toLocaleString()}
let drag=null;
const chart=$('js-chart');
chart.addEventListener('pointerdown',e=>{if(!chartState)return;drag={x:e.clientX,offset};if(e.pointerType==='mouse')chart.setPointerCapture(e.pointerId)});
chart.addEventListener('pointermove',e=>{if(!chartState)return;const r=chart.getBoundingClientRect(),x=(e.clientX-r.left)*900/r.width,y=(e.clientY-r.top)*530/r.height;if(drag&&e.buttons&&e.pointerType==='mouse'&&Math.abs(e.clientX-drag.x)>9){offset=Math.max(0,drag.offset+Math.round((e.clientX-drag.x)/r.width*span));drawChart();return}let i=cl(Math.floor((x-14)*chartState.a.length/chartState.W),0,chartState.a.length-1),v=$('js-cv'),h=$('js-ch');$('js-cross')?.setAttribute('visibility','visible');v?.setAttribute('x1',chartState.X(i));v?.setAttribute('x2',chartState.X(i));h?.setAttribute('y1',cl(y,10,503));h?.setAttribute('y2',cl(y,10,503));showOHLC(chartState.a[i])});
chart.addEventListener('pointerup',()=>drag=null);chart.addEventListener('pointercancel',()=>drag=null);chart.addEventListener('pointerleave',()=>{$('js-cross')?.setAttribute('visibility','hidden');showOHLC(chartState?.a.at(-1))});
chart.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();span=cl(span+(e.deltaY>0?15:-15),25,300);drawChart()},{passive:false});
function renderAll(){if(deepWorkbench&&d&&(privateCloud||privateLocalToken)){const dw=deepWorkbench;deepWorkbench=null;openWorkbench(dw.symbol,dw.horizon)}if(!selected&&d){selected=groups().find(g=>g.leader)?.leader||Object.keys(stockRows())[0]||'';if(selected)announceSymbol('initial')}renderMarket();renderStructure();if(!raf)scene(lastFrame/1000);window.jtRadarBreadthState={snapshot:d,fetchFailed:failed};window.dispatchEvent?.(new Event('jt:radar-snapshot'));if(privateLocalToken)syncPrivateOptions();if(privateCloud)syncCloudOptions()}
async function load(path){const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);try{let q=await fetch('./data/'+path+'?v='+Math.floor(Date.now()/60000),{signal:c.signal,cache:'no-cache'});if(!q.ok)throw Error('HTTP');return await q.json()}finally{clearTimeout(t)}}
async function syncPublicOptions(){
 if(privateRadarEnabled)return;
 try{
  const p=await load('public_options.json');
  if(p?.schema!==1||p.scope!=='public_authorized_options'||!Array.isArray(p.snapshots)||p.snapshots.length>20)throw Error('期权来源未确认');
  publicOptionStatus=p.status;publicOptionSymbols.clear();for(const s of p.symbols||[])publicOptionSymbols.add(s);
  if(!['observed','partial_or_failed'].includes(p.status)||!p.snapshots.length)return;
  const rows=T.optionImportBatch({schema:'jt-options-bundle-v1',scope:'personal_import',snapshots:p.snapshots});
  for(const c of rows){
   if(!stockRows()[c.symbol])continue;
   ingestOptionChain(c.symbol,c);
  }
 }catch{publicOptionStatus='unavailable'}
}
async function refresh(){if(busy)return;busy=true;$('jr-refresh').disabled=true;try{const v=await load('market_radar.json');if(v.schema!==1)throw Error('schema');if(!d||!d.updatedAt||Date.parse(v.updatedAt)>=Date.parse(d.updatedAt))d=v;failed=false;if(!privateRadarEnabled){try{const p=await load('public_market_radar.json');if(p.schema!==1||p.scope!=='public_authorized')throw Error('public radar schema');publicRadarStatus=p.status;ingestFast(p)}catch{publicRadarStatus='not_configured';clearFast()}await syncPublicOptions()}if((activeTab==='chart'||activeTab==='features')&&(!detail||lastDetail!==d.detailVersion)){try{const q=await load('market_structure_detail.json');if(q.schema!==1)throw Error('detail schema');if(d.detailVersion&&q.attempt?.ts!==d.detailVersion)throw Error('snapshot version mismatch');detail=q;lastDetail=d.detailVersion}catch{failed=true}}}catch{failed=true}finally{busy=false;$('jr-refresh').disabled=false;renderAll()}}
root.addEventListener('focusout',()=>{if(privateRadarEnabled)requestAnimationFrame(()=>renderMarket(true))});
root.addEventListener('click',e=>{const g=e.target.closest('[data-sector]');if(g){chooseSector(g.dataset.sector);if(g.dataset.galaxy||g.dataset.openMainline)window.dispatchEvent(new CustomEvent('jt:open-mainline',{detail:{name:g.dataset.sector}}));return}});
root.addEventListener('keydown',e=>{const g=e.target.closest('g[data-sector]');if(g&&(e.key==='Enter'||e.key===' ')){e.preventDefault();chooseSector(g.dataset.sector);if(g.dataset.galaxy)window.dispatchEvent(new CustomEvent('jt:open-mainline',{detail:{name:g.dataset.sector}}))}});
sr.addEventListener('click',e=>{const scanned=e.target.closest('[data-scan-symbol]');if(scanned){openStructure(scanned.dataset.scanSymbol);return;}const s=e.target.closest('[data-symbol]');if(s){chooseSymbol(s.dataset.symbol);return}const p=e.target.closest('[data-period]');if(p){period=p.dataset.period;offset=0;drawChart()}});
sr.addEventListener('keydown',e=>{const s=e.target.closest('g[data-symbol]');if(s&&(e.key==='Enter'||e.key===' ')){e.preventDefault();chooseSymbol(s.dataset.symbol)}});
$('js-sector').onchange=e=>chooseSector(e.target.value);$('js-filter').onchange=e=>{filter=e.target.value;renderStructure()};$('js-search').oninput=()=>renderStructure();$('js-symbol').onchange=e=>chooseSymbol(e.target.value,!manualDetails.has(e.target.value));
$('js-layers').onchange=e=>{if(e.target.dataset.layer){layers[e.target.dataset.layer]=e.target.checked;drawChart()}};
$('js-prev').onclick=()=>{offset+=Math.round(span*.6);drawChart()};$('js-next').onclick=()=>{offset=Math.max(0,offset-Math.round(span*.6));drawChart()};$('js-in').onclick=()=>{span-=15;drawChart()};$('js-out').onclick=()=>{span+=15;drawChart()};$('js-reset').onclick=()=>{span=100;offset=0;drawChart()};
function fullscreen(el){if(document.fullscreenElement){document.exitFullscreen?.();return}if(el.requestFullscreen)el.requestFullscreen().catch(()=>{});else{el.scrollIntoView({block:'start'});}}
$('jr-full').onclick=()=>fullscreen(root);$('js-full').onclick=()=>fullscreen(sr);root.classList.add('jr-focus');sr.classList.add('jr-focus');
$('jr-refresh').onclick=()=>{refresh();refreshFast()};
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
let motionOverride=null;
const wantsMotion=()=>motionOverride===null?!motionPreference.matches:motionOverride;
const glob=$('jr-globe'),vortex=$('jr-vortex');
function context(c){try{return c?.getContext('2d')||null}catch{return null}}
const gc=context(glob),vc=context(vortex),canvasReady=!!(gc&&vc);
for(const [canvas,fallback] of [[glob,$('jr-globe-fallback')],[vortex,$('jr-vortex-fallback')]]){canvas.hidden=!canvasReady;fallback.hidden=canvasReady}

const points=Array.from({length:280},(_,i)=>{let y=1-2*(i+.5)/280,p=i*2.39996323,r=Math.sqrt(1-y*y);return [r*Math.cos(p),y,r*Math.sin(p)]});
const star=Array.from({length:70},(_,i)=>[i*137%480,i*79%480,.4+i%3*.3]);
let raf=0,lastFrame=0;
function scene(t){
 if(!gc||!vc)return;
 const view=marketView(),ratio=view?.coverage?view.up/view.coverage:null,down=view?.coverage?view.down/view.coverage:null;
 const a=t*.22,ca=Math.cos(a),sa=Math.sin(a),R=157,C=240;
 gc.clearRect(0,0,480,480);let glow=gc.createRadialGradient(C,C,40,C,C,226);glow.addColorStop(0,'#1a73922b');glow.addColorStop(.75,'#3296bc16');glow.addColorStop(1,'#3296bc00');gc.fillStyle=glow;gc.fillRect(0,0,480,480);
 star.forEach(([x,y,r])=>{gc.fillStyle='#6cc6df38';gc.beginPath();gc.arc(x,y,r,0,Math.PI*2);gc.fill()});
 const project=([x,y,z])=>{let xx=x*ca+z*sa,zz=z*ca-x*sa,yy=y*.94-zz*.34;return [C+xx*R,C+yy*R,(zz*.94+y*.34+1)/2]};
 gc.strokeStyle='#4b9bb64b';gc.lineWidth=1;gc.beginPath();gc.arc(C,C,R,0,Math.PI*2);gc.stroke();
 for(let j=0;j<8;j++){gc.beginPath();for(let i=0;i<=64;i++){let k=i*Math.PI/32,q=j*Math.PI/8,p=project([Math.cos(q)*Math.sin(k),Math.cos(k),Math.sin(q)*Math.sin(k)]);i?gc.lineTo(p[0],p[1]):gc.moveTo(p[0],p[1])}gc.stroke()}
 for(let j=-2;j<=2;j++){let y=j*.32,r=Math.sqrt(1-y*y);gc.beginPath();for(let i=0;i<=64;i++){let k=i*Math.PI/32,p=project([r*Math.cos(k),y,r*Math.sin(k)]);i?gc.lineTo(p[0],p[1]):gc.moveTo(p[0],p[1])}gc.stroke()}
 points.map((p,i)=>[...project(p),i]).sort((x,y)=>x[2]-y[2]).forEach(([x,y,z,i])=>{let f=(i*137%280)/280,c=ratio==null?'104,156,183':f<ratio?'77,240,177':f<ratio+down?'255,110,139':'154,174,192';gc.fillStyle='rgba('+c+','+(.15+z*.75)+')';gc.beginPath();gc.arc(x,y,.8+z*1.8,0,Math.PI*2);gc.fill()});
 gc.save();gc.translate(C,C);gc.rotate(t*.6);gc.beginPath();gc.moveTo(0,0);gc.arc(0,0,R,-.7,0);gc.closePath();gc.fillStyle='#44d6f026';gc.fill();gc.strokeStyle='#70e3f5';gc.beginPath();gc.moveTo(0,0);gc.lineTo(R,0);gc.stroke();gc.restore();
 gc.save();gc.translate(C,C);gc.rotate(-.4);for(let k=0;k<2;k++){gc.strokeStyle='#58a2bd66';gc.setLineDash(k?[3,7]:[]);gc.beginPath();gc.ellipse(0,0,185+k*20,72+k*9,t*.13,0,Math.PI*2);gc.stroke()}gc.restore();gc.setLineDash([]);
 vc.clearRect(0,0,460,480);const cx=230,cy=240;const state=marketFreshness().regime||view?.state||'等待数据',accent=state==='主线进攻'?'#55e5ad':state==='防御收缩'?'#ff8095':'#e8c183';
 for(let side of [-1,1]){const c=side<0?'#50e5b4':'#4bbcf5';for(let j=0;j<13;j++){let p=j/12,r=32+145*p**1.4,y=cy+side*(32+p*145);vc.strokeStyle=c+(j%3===0?'a0':'45');vc.beginPath();vc.ellipse(cx,y,r,r*.23,0,0,Math.PI*2);vc.stroke()}for(let j=0;j<11;j++){let th=j*2*Math.PI/11;vc.beginPath();for(let i=0;i<13;i++){let p=i/12,r=32+145*p**1.4,x=cx+Math.cos(th)*r,y=cy+side*(32+p*145)+Math.sin(th)*r*.23;i?vc.lineTo(x,y):vc.moveTo(x,y)}vc.strokeStyle=c+'42';vc.stroke()}for(let i=0;i<32;i++){let p=(t*(.19+(side<0?(ratio||0):(down||0))*.35)+i*.137)%1;if(side<0)p=1-p;let r=32+145*p**1.4,th=t*1.8+i*2.4;vc.fillStyle=c;vc.globalAlpha=Math.sin(Math.PI*p)*.85;vc.beginPath();vc.arc(cx+Math.cos(th)*r,cy+side*(32+p*145)+Math.sin(th)*r*.23,1.4+i%3*.4,0,Math.PI*2);vc.fill()}vc.globalAlpha=1}
 vc.fillStyle='#0c1926';vc.strokeStyle=accent;vc.lineWidth=2;vc.shadowColor=accent;vc.shadowBlur=10+6*Math.sin(t*2);vc.fillRect(58,207,344,66);vc.strokeRect(58,207,344,66);vc.shadowBlur=0;vc.textAlign='center';vc.font='12px system-ui';vc.fillStyle='#9cb1c5';vc.fillText('MARKET REGIME',cx,226);vc.fillStyle=accent;vc.font='bold 24px system-ui';vc.fillText(state,cx,255);vc.font='13px system-ui';vc.fillStyle='#62e4b5';vc.fillText('RISK ON / 风险偏好',cx,31);vc.fillStyle='#71cfff';vc.fillText('RISK OFF / 风险收缩',cx,462);
}
function animate(ms){raf=0;if(document.hidden||!visible||!wantsMotion()||!canvasReady)return;if(ms-lastFrame>=32){scene(ms/1000);lastFrame=ms}raf=requestAnimationFrame(animate)}
function syncMotion(){
 const allowed=wantsMotion(),paused=!allowed||!visible||document.hidden;
 root.classList.toggle('jr-force-motion',motionOverride===true);sr.classList.toggle('jr-force-motion',motionOverride===true);
 root.classList.toggle('jr-paused',paused);sr.classList.toggle('jr-paused',document.hidden||!allowed);
 $('jr-motion').textContent=allowed?'暂停动效':'启用动效';$('jr-motion').setAttribute('aria-pressed',String(!allowed));
 $('jr-motion-state').textContent=!canvasReady?'静态显示 · 星系仍可交互':!allowed?'静态显示 · 可启用动效':!visible||document.hidden?'离屏暂停 · 返回自动恢复':'动效运行中';
 if(paused||!canvasReady){if(raf)cancelAnimationFrame(raf);raf=0;scene(lastFrame/1000)}else if(!raf){scene(lastFrame/1000);raf=requestAnimationFrame(animate)}
}
$('jr-motion').onclick=()=>{motionOverride=!wantsMotion();syncMotion()};
if(motionPreference.addEventListener)motionPreference.addEventListener('change',syncMotion);else motionPreference.addListener?.(syncMotion);
if('IntersectionObserver'in window)new IntersectionObserver(e=>{visible=e[0].isIntersecting;syncMotion()},{rootMargin:'100px'}).observe(root);
document.addEventListener('visibilitychange',()=>{syncMotion();if(!document.hidden)refresh()});
setInterval(()=>{if(!document.hidden)refresh()},60000);renderAll();syncMotion();refresh();
})();

});
