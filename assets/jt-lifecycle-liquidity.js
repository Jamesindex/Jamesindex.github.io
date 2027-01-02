window.JTAuth.ready.then(()=>{
(()=>{'use strict';
// 主线生命周期 + 流动性层（Jen 2026-12-18 批准预览后上线）
// 数据：data/market_radar.json（groups[].lifecycle 相对强度 5/10/20 日均值、score、breadth）
//       data/market_quotes.json（HYOAS / DXY / VIX，含 asOfDate 与 52 周位置）
// 缺失项显示 -- 并降权，不填模拟值；日频项标注数据日期，不冒充实时。
const lifeEl=document.getElementById('jt-lifecycle'),liqEl=document.getElementById('jt-liquidity');
if(!lifeEl&&!liqEl)return;
const ok=Number.isFinite,cl=(x,a,b)=>Math.max(a,Math.min(b,x));
const esc=x=>String(x??'--').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sgn=x=>!ok(x)?'--':(x>0?'+':'')+x.toFixed(2);
const style=document.createElement('style');
style.textContent=`
.jtll-card{background:#161d25;border:1px solid #2a3642;border-radius:12px;padding:16px;color:#e8eef2}
.jtll-flat{background:transparent;border:none;border-radius:0;padding:0}
.jtll-en{color:#63b3c2;font-size:11px;letter-spacing:.12em}
.jtll-card h3{font-size:16px;margin:2px 0 0;font-weight:700}
.jtll-meta{color:#8fa3b0;font-size:11px;margin-top:4px}
.jtll-concl{border-left:3px solid #63b3c2;background:#18222c;padding:10px 12px;border-radius:6px;margin:12px 0;font-size:14px;line-height:1.6}
.jtll-stages{display:flex;gap:6px;margin:10px 0}
.jtll-stages button{flex:1;text-align:center;padding:6px 0;border:1px solid #2a3642;border-radius:20px;font-size:12px;color:#8fa3b0;background:none;cursor:pointer;font-family:inherit;transition:background .15s,color .15s,border-color .15s}
.jtll-stages button:hover{border-color:#63b3c2;color:#e8eef2}
.jtll-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
.jtll-toggle{flex:none;background:none;border:1px solid #63b3c2;color:#63b3c2;border-radius:16px;padding:4px 12px;font-size:12px;cursor:pointer;font-family:inherit}
.jtll-empty{color:#8fa3b0;font-size:13px;padding:12px 0;border-top:1px solid #232e39}
.jtll-stages .on{color:#0e141a;background:#63b3c2;font-weight:700;border-color:#63b3c2}
.jtll-stages button small{display:block;font-size:10px;margin-top:1px;opacity:.85}
.jtll-stages button:focus-visible,.jtll-toggle:focus-visible{outline:2px solid #63b3c2;outline-offset:2px}
.jtll-toggle.on{background:#63b3c2;color:#0e141a;font-weight:700}
.jtll-status{color:#8fa3b0;font-size:11px;margin:-2px 0 8px}
.jtll-row{display:grid;grid-template-columns:150px 52px 1fr 34px;gap:10px;align-items:center;padding:9px 0;border-top:1px solid #232e39}
@media(max-width:759px){
.jtll-row{grid-template-columns:minmax(0,1fr) auto;gap:6px 10px}
.jtll-row .jtll-bar{order:3}
.jtll-row>b{order:4;text-align:right;min-width:34px}
.jtll-rel{order:5}
.jtll-stocks{order:6}
.jtll-stages{flex-wrap:wrap}.jtll-stages button{flex:1 1 30%;font-size:12px;min-height:44px;padding:7px 0}
.jtll-toggle{min-height:40px;padding:8px 16px}
.jtll-namebtn{min-height:40px;padding:8px 10px 8px 0;display:inline-flex;align-items:center;gap:4px}
.jtll-leaderbtn{min-height:40px;padding:8px 10px;display:inline-flex;align-items:center;background:#12262e;border:1px solid #2c4a5a;border-radius:999px}
.jtll-mbtn{min-height:40px;padding:8px 14px;font-size:12px}
.jtll-more{min-height:40px;padding:8px 16px;font-size:12px}
.jtll-chip{min-height:48px}
.jtll-dbtns button,.jtll-dbtns a{min-height:40px;display:inline-flex;align-items:center}
.jtll-card summary{min-height:40px;display:flex;align-items:center;gap:8px}
}
.jtll-name{font-size:14px}.jtll-namebtn{background:none;border:none;padding:0;color:#e8eef2;font:inherit;font-weight:700;cursor:pointer;text-align:left}.jtll-namebtn:hover{color:#7df9ff}.jtll-namebtn i{font-style:normal;color:#22d3ee;font-size:11px}.jtll-leaderbtn{background:none;border:none;padding:0;color:#7df9ff;font:inherit;font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:2px}.jtll-name small{display:block;color:#8fa3b0;font-size:11px;margin-top:2px}
.jtll-pill{text-align:center;font-size:12px;padding:3px 0;border-radius:12px;border:1px solid}
.jtll-good{color:#3ddc84;border-color:#3ddc84}.jtll-hot{color:#ffb454;border-color:#ffb454}
.jtll-mid{color:#63b3c2;border-color:#63b3c2}.jtll-bad{color:#ff6b6b;border-color:#ff6b6b}.jtll-weak{color:#ffb454;border-color:#ffb454}.jtll-split{color:#c792ea;border-color:#c792ea}
.jtll-bar{height:6px;background:#232e39;border-radius:3px}.jtll-bar i{display:block;height:100%;background:#63b3c2;border-radius:3px}
.jtll-rel{grid-column:1/-1;color:#8fa3b0;font-size:11px;font-family:ui-monospace,monospace}
.jtll-compact{padding:12px 16px}.jtll-compact .jtll-concl{margin:8px 0 4px;padding:8px 12px}.jtll-score-inline{font-size:26px;font-family:ui-monospace,monospace;font-weight:700}.jtll-score-inline small{font-size:12px;color:#8fa3b0}.jtll-liq-detail summary{cursor:pointer;color:#63b3c2;font-size:12px;padding:6px 0}
.jtll-big{font-size:40px;font-family:ui-monospace,monospace}.jtll-big small{font-size:13px;color:#8fa3b0}
.jtll-meter{height:8px;border-radius:4px;background:linear-gradient(90deg,#ff6b6b,#ffb454,#3ddc84);position:relative;margin:10px 0 4px}
.jtll-meter i{position:absolute;top:-4px;width:3px;height:16px;background:#fff}
.jtll-ind{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-top:1px solid #232e39;font-size:13px}
.jtll-ind small{display:block;color:#8fa3b0;font-size:11px;margin-top:2px}
.jtll-val{font-family:ui-monospace,monospace;text-align:right;white-space:nowrap}
.jtll-up{color:#3ddc84}.jtll-down{color:#ff6b6b}.jtll-warn{color:#ffb454}
.jtll-card details{margin-top:14px;color:#8fa3b0;font-size:12px;line-height:1.7}
.jtll-card summary{cursor:pointer;color:#63b3c2}
.jtll-fail{color:#ff6b6b;font-size:13px;padding:12px 0}
.jtll-rel{display:flex;justify-content:space-between;align-items:center;gap:8px}
.jtll-mbtn{flex:none;background:#17303c;border:1px solid #4d93a6;color:#bfeaf2;border-radius:999px;padding:3px 10px;font-size:11px;cursor:pointer;font-family:inherit}
.jtll-mbtn.on{background:linear-gradient(180deg,#2ddbf5,#12b5d6);color:#06222b;font-weight:700;border-color:transparent}
.jtll-stocks{grid-column:1/-1;background:#0e1620;border:1px solid #22384c;border-left:3px solid #22d3ee;border-radius:10px;padding:10px}
.jtll-cap{color:#8fa3b0;font-size:11px;margin-bottom:8px}
.jtll-chips{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
@media(max-width:560px){.jtll-chips{grid-template-columns:repeat(2,1fr)}}
.jtll-chip{text-align:left;background:#141e2a;border:1px solid #2c4356;border-radius:9px;padding:7px 9px;color:#e8eef2;cursor:pointer;font-family:inherit}
.jtll-pool-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}.jtll-pool-tab{background:transparent;color:#8fa3b0;border:0;border-bottom:2px solid transparent;padding:8px 10px;min-height:40px;font:inherit;font-size:12px;cursor:pointer}.jtll-pool-tab.on{color:#8cdae2;border-bottom-color:#63b3c2}.jtll-pool-tab:focus-visible{outline:2px solid #63b3c2;outline-offset:2px}
.jtll-chip:hover,.jtll-chip.sel{border-color:#22d3ee;box-shadow:0 0 0 1px rgba(34,211,238,.35)}
.jtll-chip b{font-size:13px}.jtll-chip em{font-style:normal;font-size:10px;color:#9fd3de;border:1px solid #2c4a5a;border-radius:4px;padding:0 4px;margin-left:4px}
.jtll-chip small{display:block;color:#8fa3b0;font-size:11px;margin-top:2px;font-family:ui-monospace,monospace}
.jtll-more{margin-top:8px;background:none;border:1px solid #2c4356;color:#9fd3de;border-radius:999px;padding:4px 12px;font-size:11px;cursor:pointer;font-family:inherit}
.jtll-detail{margin-top:10px;background:#101a26;border:1px solid #2c4356;border-radius:10px;padding:11px}
.jtll-row{scroll-margin-top:84px}.jtll-row.flash{outline:1px solid #22d3ee;outline-offset:-1px;border-radius:8px}
.jtll-detail h4{margin:0 0 8px;font-size:16px}.jtll-detail h4 small{color:#8fa3b0;font-size:11px;font-weight:400}
.jtll-kpis{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:#8fa3b0}
.jtll-kpis b{color:#e8eef2;font-family:ui-monospace,monospace}
.jtll-dbtns{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.jtll-dbtns a,.jtll-dbtns button{background:linear-gradient(180deg,#2ddbf5,#12b5d6);color:#06222b;border:none;border-radius:999px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;text-decoration:none;font-family:inherit}
.jtll-dbtns button{background:#17303c;color:#bfeaf2;border:1px solid #4d93a6}
.jtll-dbtns .jtll-structure{background:linear-gradient(180deg,#2ddbf5,#12b5d6);color:#06222b;border:1px solid transparent;border-radius:999px;padding:9px 18px;min-height:40px;font-size:13px;font-weight:800;cursor:pointer;text-decoration:none;font-family:inherit;box-shadow:0 0 12px rgba(34,211,238,.4);display:inline-flex;align-items:center}
.jtll-dbtns .jtll-structure:hover{filter:brightness(1.1)}
.jtll-dbtns .jtll-workbench{background:#17303c;color:#7df9ff;border:1px solid #4d93a6;border-radius:999px;padding:9px 16px;min-height:40px;font-size:13px;font-weight:700;cursor:pointer;text-decoration:none;font-family:inherit;display:inline-flex;align-items:center}
.jtll-dbtns .jtll-structure:focus-visible,.jtll-dbtns .jtll-workbench:focus-visible{outline:2px solid #7df9ff;outline-offset:2px}`;
document.head.appendChild(style);

// 持续性 0–100（渐近式，Jen 2026-12-18 批准预览）：50 + 符号一致性(5/10/20日权重15/10/5)
//   + 5日幅度渐近项 ±20·(1-e^-0.47|x|)：越强越接近 100/0 但不硬封顶，强弱仍可分辨
//   （全正时 5日 +2.23→93、+3.03→95、+6→99；旧式上限 ±15 使满分只有 95、两条封顶分不出强弱）
function persistence(lc){
  if(!lc||!ok(lc.relativeMean5)||!ok(lc.relativeMean10)||!ok(lc.relativeMean20))return null;
  const s=x=>x>0?1:x<0?-1:0;
  const mag=20*s(lc.relativeMean5)*(1-Math.exp(-0.47*Math.abs(lc.relativeMean5)));
  return Math.round(cl(50+15*s(lc.relativeMean5)+10*s(lc.relativeMean10)+5*s(lc.relativeMean20)
    +mag,0,100));
}
// 阶段六档（相对强度口径，Jen 2026-12-19 批准）：萌芽/扩散/过热/分化/转弱/退潮
//   萌芽=5日相对刚转正(<0.5)且10日未强；扩散=5日相对≥0.5；过热=强度≥89且5日相对>2
//   分化=此前强势（10日相对≥0.5）但5日相对已冷却到<0.5且未转负（动量分化，未走弱）
//   转弱=5日相对转负但未确认退潮（只是跑输基准，不等于价格下跌，如科技巨头没怎么跌却被标退潮）
//   退潮（真退潮单独一档）=雷达退潮观察触发（5日均值≤-0.3且此前5日≥+0.3的急转）
//     或5日相对≤-0.5且10日同负（幅度与持续性双确认）
function stage(g){
  const lc=g.lifecycle;if(!lc||!ok(lc.relativeMean5)||!ok(lc.relativeMean10))return null;
  if(ok(g.score)&&g.score>=89&&lc.relativeMean5>2)return'过热';
  if(lc.warning||(lc.relativeMean5<=-0.5&&lc.relativeMean10<0))return'退潮';
  if(lc.relativeMean5<0)return'转弱';
  if(lc.relativeMean5>=0.5)return'扩散';
  if(lc.relativeMean10>=0.5)return'分化';
  return'萌芽';
}
// 折叠与阶段筛选状态（Jen 2026-12-18：生命周期可折叠、阶段条可点筛选）；刷新重渲染不重置
// 折叠持久化统一策略（第四批）：与大区 sections、全球17卡一致，localStorage 记住
// 生命周期展开状态与选中阶段，刷新不忘；成分股展开为临时浏览状态，不持久化。
const lifeStore={get(){try{return JSON.parse(localStorage.getItem('jt_workspace_lifecycle'))||{};}catch(e){return{};}},
  set(v){try{localStorage.setItem('jt_workspace_lifecycle',JSON.stringify(v));}catch(e){}}};
const lifeSavedRaw=lifeStore.get();const lifeSaved=lifeSavedRaw&&lifeSavedRaw.v===2?lifeSavedRaw:{};
const lifeState={open:lifeSaved.open===true,filter:lifeSaved.filter||null,filterExplicit:false,group:null,ticker:null,showAll:false,pendingJump:null};
function saveLife(){lifeStore.set({v:2,open:lifeState.open,filter:lifeState.filter});}
let lastRadar=null;
// jt-observation-pool-v1
const OBS_CONFIG={"AI 云计算":[{"symbol":"DOCN","reason":"开发者云平台","reference":"https://www.digitalocean.com/"},{"symbol":"AKAM","reason":"分布式云与边缘计算","reference":"https://www.akamai.com/cloud"}],"AI 算力芯片":[{"symbol":"QCOM","reason":"端侧 AI 芯片","reference":"https://www.qualcomm.com/"},{"symbol":"NXPI","reason":"嵌入式与边缘 AI","reference":"https://www.nxp.com/"}],"存储与硬盘":[{"symbol":"NTAP","reason":"企业数据存储","reference":"https://www.netapp.com/"},{"symbol":"SIMO","reason":"NAND 闪存控制器","reference":"https://www.siliconmotion.com/company/overview"}],"光通信与网络":[{"symbol":"AAOI","reason":"光器件与光模块","reference":"https://ao-inc.com/"},{"symbol":"CIEN","reason":"光网络与互联","reference":"https://www.ciena.com/about"}],"半导体设备":[{"symbol":"TER","reason":"半导体测试设备","reference":"https://www.teradyne.com/semiconductor-testing/"},{"symbol":"ONTO","reason":"半导体检测与量测","reference":"https://ontoinnovation.com/"}],"AI 电力能源":[{"symbol":"TLN","reason":"独立发电商","reference":"https://www.talenenergy.com/about-us/"},{"symbol":"NRG","reason":"电力与能源服务","reference":"https://www.nrg.com/"}],"数据中心配套":[{"symbol":"NVT","reason":"电气连接与液冷配套","reference":"https://www.nvent.com/"},{"symbol":"TT","reason":"数据中心制冷","reference":"https://www.trane.com/commercial/north-america/us/en/markets/data-centers/products.html"}],"企业软件":[{"symbol":"MDB","reason":"数据库平台","reference":"https://www.mongodb.com/company"},{"symbol":"DDOG","reason":"云可观测性平台","reference":"https://www.datadoghq.com/monitoring/cloud-observability/"}],"网络安全":[{"symbol":"FTNT","reason":"网络安全平台","reference":"https://www.fortinet.com/"},{"symbol":"S","reason":"终端与云安全","reference":"https://www.sentinelone.com/platform/"}],"科技巨头":[{"symbol":"SAP","reason":"企业应用与云软件同行","reference":"https://www.sap.com/about/company.html"},{"symbol":"NFLX","reason":"大型流媒体科技同行","reference":"https://ir.netflix.net/"}],"量子计算":[{"symbol":"QUBT","reason":"光子与量子计算相关","reference":"https://www.qci-us.com/investor-relations"}],"医疗健康":[{"symbol":"TMO","reason":"生命科学工具与服务","reference":"https://www.thermofisher.com/"},{"symbol":"MRK","reason":"制药与医疗","reference":"https://www.merck.com/"}],"必需消费":[{"symbol":"CL","reason":"日化与口腔护理","reference":"https://www.colgatepalmolive.com/"},{"symbol":"MDLZ","reason":"食品与零食","reference":"https://www.mondelezinternational.com/"}],"金融资本":[{"symbol":"BAC","reason":"银行与金融服务","reference":"https://www.bankofamerica.com/"},{"symbol":"C","reason":"银行与金融服务","reference":"https://www.citigroup.com/"}],"贵金属":[{"symbol":"WPM","reason":"贵金属流协议业务","reference":"https://www.wheatonpm.com/"},{"symbol":"FNV","reason":"贵金属特许权与流协议","reference":"https://www.franco-nevada.com/"}]};
let obsData=null,obsAttempted=false,obsRetryAt=0;
const manualObs=new Map();
window.addEventListener("jt:observation-manual",e=>{const {symbol,stock}=e.detail||{};if(!Object.values(OBS_CONFIG).some(items=>items.some(x=>x.symbol===symbol))||stock?.historyStatus!=="complete")return;if(manualObs.size>=16&&!manualObs.has(symbol))manualObs.delete(manualObs.keys().next().value);manualObs.set(symbol,stock);if(lastRadar)renderLifecycle(lastRadar);});
const memberModes=Object.create(null);
const obsItems=g=>{const core=new Set((lastRadar?.groups||[g]).flatMap(x=>x.members||[]));return(OBS_CONFIG[g.name]||[]).filter(x=>!core.has(x.symbol));};
const isExtended=g=>memberModes[g.name]==='observation';
if(lifeEl)lifeEl.addEventListener('click',e=>{
  const pool=e.target.closest('[data-jtll-pool]');
  if(pool){const name=pool.getAttribute('data-jtll-group');memberModes[name]=pool.getAttribute('data-jtll-pool');lifeState.ticker=null;lifeState.showAll=false;if(lastRadar)renderLifecycle(lastRadar);return;}
  const wb=e.target.closest('[data-jtll-workbench]');
  if(wb){window.dispatchEvent(new CustomEvent('jt:open-workbench',{detail:{symbol:wb.getAttribute('data-jtll-workbench')}}));return;}
  const stc=e.target.closest('[data-jtll-structure]');
  if(stc){window.dispatchEvent(new CustomEvent('jt:open-structure',{detail:{symbol:stc.getAttribute('data-jtll-structure')}}));return;}
  const st=e.target.closest('[data-jtll-stage]'),tg=e.target.closest('[data-jtll-toggle]'),
    mb=e.target.closest('[data-jtll-members]'),chip=e.target.closest('[data-jtll-ticker]'),lead=e.target.closest('[data-jtll-leader]'),
    more=e.target.closest('[data-jtll-more]'),close=e.target.closest('[data-jtll-close]');
  if(st){const v=st.getAttribute('data-jtll-stage');lifeState.filterExplicit=true;
    // 点谁看谁（Jen 2026-12-19 定稿）：点已展开阶段收起列表，再点展开；切换其他阶段不变
    if(lifeState.filter!==v){lifeState.filter=v;lifeState.group=null;lifeState.ticker=null;lifeState.showAll=false;lifeState.open=true;}
    else lifeState.open=!lifeState.open;}
  else if(tg){lifeState.open=!lifeState.open;}
  else if(lead){const gn=lead.getAttribute('data-jtll-group'),tk=lead.getAttribute('data-jtll-leader');
    // 点龙头代码（Jen 2026-12-19）：直接展开成分股并打开该股详情；再点收起详情
    if(lifeState.group===gn&&lifeState.ticker===tk)lifeState.ticker=null;
    else{lifeState.group=gn;memberModes[gn]='core';lifeState.ticker=tk;lifeState.showAll=false;}
    lifeState.open=true;}
  else if(mb){const v=mb.getAttribute('data-jtll-members');
    lifeState.group=lifeState.group===v?null:v;lifeState.ticker=null;lifeState.showAll=false;}
  else if(chip){lifeState.group=chip.getAttribute('data-jtll-group');
    const v=chip.getAttribute('data-jtll-ticker');
    lifeState.ticker=lifeState.ticker===v?null:v;
    if(lifeState.ticker&&memberModes[lifeState.group]==='observation'){
      window.dispatchEvent(new CustomEvent('jt:open-observation',{detail:{symbol:lifeState.ticker,group:lifeState.group}}));
    }}
  else if(more){lifeState.showAll=!lifeState.showAll;}
  else if(close){lifeState.ticker=null;}
  else return;
  saveLife();
  if(lastRadar)renderLifecycle(lastRadar);
});
// 星系点跳生命周期（Jen 2026-12-19）：展开该主线成分股并滚动到生命周期
function scrollToMainlineRow(name){
  // 跳转落点是该主线行本身（成分股已展开），不是模块顶部：移动端行在下方时
  // 只滚到模块头会让成分股落在屏幕外，看起来像没打开。
  const row=lifeEl.querySelector('.jtll-row.flash')||lifeEl;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    row.scrollIntoView({behavior:'smooth',block:'start'});
  }));
}
window.addEventListener('jt:open-mainline',e=>{
  const name=e.detail?.name;if(!name||!lifeEl)return;
  lifeState.open=true;lifeState.group=name;lifeState.ticker=null;lifeState.showAll=false;
  const gg=lastRadar&&(lastRadar.groups||[]).find(g=>g.name===name);
  if(gg&&stage(gg)){lifeState.filter=stage(gg);lifeState.pendingJump=null;}
  else lifeState.pendingJump=name; // 雷达数据未到：先记下，数据渲染时切到该主线阶段再滚
  saveLife();
  if(lastRadar){renderLifecycle(lastRadar);scrollToMainlineRow(name);}
  else lifeEl.scrollIntoView({behavior:'smooth',block:'start'});
});
const pillCls={'过热':'jtll-hot','扩散':'jtll-good','萌芽':'jtll-mid','分化':'jtll-split','转弱':'jtll-weak','退潮':'jtll-bad'};

// 成分股三层（Jen 2026-12-19 批准：原地展开，默认 8 只、可展开全部；个股先看多周期结构，期权工作台次级）
// 排序：龙头（雷达 leader）第一，其余按 5 日收益降序；跟随=其后 2 只，补涨=其余（观察标签，非推荐）
function memberRows(g,stocks){
  const ms=(g.members||[]).map(t=>({t,d:(stocks||{})[t]||{}}));
  ms.sort((a,b)=>(b.t===g.leader)-(a.t===g.leader)||((b.d.ret5??-999)-(a.d.ret5??-999)));
  // 无日线日期=新成员尚未被管线采集（非历史不足），不给跟随/补涨角色标签
  return ms.map((m,i)=>({...m,pending:!m.d.date,role:!m.d.date?'新成员·待采集':m.t===g.leader?'龙头':i<=2?'跟随':'补涨'}));
}
const etTime=ts=>new Intl.DateTimeFormat('zh-CN',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(ts*1000))+' ET';
// 成分股现价时间与组日线时间分开标注：盘中价标美东报价时刻，日线价标收盘日期
function priceTime(m){return ok(m.d.quoteTs)?'盘中价 '+etTime(m.d.quoteTs):m.d.date?'日线收盘 '+m.d.date:'待管线采集';}
function pendingOf(g,radar){return (g.pendingMembers&&g.pendingMembers.length?g.pendingMembers:(g.members||[]).filter(s=>!(radar.stocks||{})[s]?.date));}
function pct(x){return ok(x)?'<span class="'+(x>=0?'jtll-up':'jtll-down')+'">'+sgn(x)+'%</span>':'--';}
function stocksPanel(g,st,radar){
  const extended=isExtended(g),items=obsItems(g);
  const all=extended?items.map(item=>{
    const v=manualObs.get(item.symbol)||obsData?.stocks?.[item.symbol],b=v?.bars||[],ind=v?.indicators||{},fresh=!!v?.date&&v.date===(radar.expectedDate||radar.date);
    return {t:item.symbol,pending:!v?.date,role:'扩展观察',reason:item.reason,reference:item.reference,
      d:{date:v?.date,price:b.at(-1)?.[4],change:b.length>1&&b.at(-2)[4]>0?(b.at(-1)[4]/b.at(-2)[4]-1)*100:null,ret5:ind.ret5,rsi:ind.rsi,rvol:ind.rvol,structureFresh:fresh,week52Position:ok(ind.high52)&&ok(ind.low52)&&ind.high52>ind.low52?cl(100*(b.at(-1)[4]-ind.low52)/(ind.high52-ind.low52),0,100):null}};
  }):memberRows(g,radar.stocks);
  const shown=lifeState.showAll?all:all.slice(0,8);
  const sel=all.find(m=>m.t===lifeState.ticker);
  const tab=(mode,label,on)=>'<button type="button" class="jtll-pool-tab'+(on?' on':'')+'" data-jtll-pool="'+mode+'" data-jtll-group="'+esc(g.name)+'" aria-pressed="'+on+'">'+label+'</button>';
  let h='<div class="jtll-stocks"><div class="jtll-pool-tabs" role="group" aria-label="成员范围">'
    +tab('core','核心成员 '+(g.members||[]).length,!extended)+tab('observation','扩展观察 '+items.length,extended)+'</div><div class="jtll-cap">'
    +(extended?'仅对应本主线 · 不参与核心评分/阶段/广度 · 独立已完成日线；目标 '+esc(radar.expectedDate||radar.date||'--')+' · '+(obsAttempted?(obsData?'采集数据已读取':'采集文件暂不可用'):'等待采集文件'):'核心成员 '+all.length+' 只 · 龙头第一、其余按 5 日收益排 · 组日线/结构数据日 '+esc(radar.expectedDate||radar.date||'--')+' · 成分股现价：'+(radar.mode==='intraday'?'盘中报价（每只标注美东时间）':'日线收盘（每只标注日期）')+' · 5日/RSI 为组日线口径 · 点代码看详情')+'</div>'
    +(extended&&!items.length?'<div class="jtll-cap">本主线暂无额外观察成员。</div>':'')
    +'<div class="jtll-chips">'+shown.map(m=>'<button type="button" class="jtll-chip'+(lifeState.ticker===m.t?' sel':'')
      +'" data-jtll-group="'+esc(g.name)+'" data-jtll-ticker="'+esc(m.t)+'" aria-expanded="'+(lifeState.ticker===m.t)+'"><b>'+esc(m.t)+'</b><em>'+m.role+'</em>'
      +'<small>'+(m.pending&&!ok(m.d.price)?(extended?'待独立采集':'待管线采集'):(ok(m.d.price)?m.d.price.toFixed(2):'--')+' '+pct(m.d.change)+' · 5日 '+pct(m.d.ret5))+' · '+esc(priceTime(m))+(extended&&m.d.date&&!m.d.structureFresh?' · 日线滞后':'')+'</small>'+(extended?'<small>'+esc(m.reason)+'</small>':'')+'</button>').join('')+'</div>';
  if(all.length>8)h+='<button type="button" class="jtll-more" data-jtll-more>'+(lifeState.showAll?'收起至 8 只 ▴':'展开全部 '+all.length+' 只 ▾')+'</button>';
  if(sel){const d=sel.d,priv=window.JTAuth.active()||location.hostname==='127.0.0.1'||location.hostname==='localhost'||!!document.querySelector('meta[name="jt-private-origin"]');
    h+='<div class="jtll-detail"><h4>'+esc(sel.t)+' <small>'+esc(g.name)+' · '+sel.role+' · 所属主线阶段 '+esc(st||'待采集')+' · 组日线 '+esc(radar.expectedDate||radar.date||'--')+' · 现价 '+esc(priceTime(sel))+'</small></h4>'
      +(extended?'<div class="jtll-cap">扩展观察 · '+esc(sel.reason)+' · 不自动继承主线阶段、不参与核心评分。<a href="'+esc(sel.reference)+'" target="_blank" rel="noopener noreferrer">业务依据</a>'+(sel.pending?' · 待独立日线采集':!d.structureFresh?' · 历史日线已滞后':' · 已完成日线')+'</div>':sel.pending?'<div class="jtll-cap">核心成员待原管线采集。</div>':'')
      +'<div class="jtll-kpis"><span>现价（'+esc(priceTime(sel))+'） <b>'+(ok(d.price)?d.price.toFixed(2):'--')+'</b></span><span>当日 '+pct(d.change)+'</span>'
      +'<span>5日 '+pct(d.ret5)+'</span><span>RSI <b>'+(ok(d.rsi)?d.rsi.toFixed(0):'--')+'</b></span>'
      +'<span>量比 <b>'+(ok(d.rvol)?d.rvol.toFixed(2)+'x':'--')+'</b></span><span title="52周区间位置：0=52周低点，100=52周高点；按确认日线收盘计算，盘中不乱跳">52周分 <b>'+(ok(d.week52Position)?Math.round(d.week52Position):'--')+'</b></span><span>期权 IV30 <b>'+(priv?'工作台查看':'私人云查看')+'</b></span></div>'
      +'<div class="jtll-dbtns"><button type="button" class="jtll-structure" data-jtll-structure="'+esc(sel.t)+'" title="先看 '+esc(sel.t)+' 多周期结构（专业K线/周期共振）">多周期结构 ↓</button>'
      +(priv?'<button type="button" class="jtll-workbench" data-jtll-workbench="'+esc(sel.t)+'" title="打开 '+esc(sel.t)+' 期权工作台">期权工作台 ↓</button>':'<a class="jtll-workbench" href="#jt-login?symbol='+encodeURIComponent(sel.t)+'&workbench=1#sec-structure-intelligence" target="_self" rel="noopener" title="登录工作台打开 '+esc(sel.t)+' 期权工作台">登录工作台 ↗</a>')
      +'<button type="button" data-jtll-close>收起个股</button></div></div>';}
  return h+'</div>';
}
function renderLifecycle(radar){
  if(!lifeEl)return;
  lastRadar=radar;
  // 全部主线按阶段分组展示（Jen 2026-12-19 核心整改）：评分低不得隐藏主线，
  // 转弱/退潮阶段恰恰要看低分主线；无评分主线排最后但同样可见（强度显示 --）
  const groups=(radar.groups||[]).slice().sort((a,b)=>(ok(b.score)-ok(a.score))||((b.score??0)-(a.score??0)));
  if(!groups.length){lifeEl.innerHTML='<div class="jtll-card"><div class="jtll-fail">数据拉取失败 · 主线生命周期暂无可用雷达数据</div></div>';return;}
  const rows=groups.map(g=>({g,st:stage(g),p:persistence(g.lifecycle)}));
  const counts={};rows.forEach(r=>{if(r.st)counts[r.st]=(counts[r.st]||0)+1;});
  const order=['萌芽','扩散','过热','分化','转弱','退潮'];
  // Conclusion must match the counts: a tie is named as a tie, and only a
  // strict majority is '以X为主'; a mere plurality is '相对最多'.
  const maxCount=Math.max(0,...order.map(s=>counts[s]||0));
  const leaders=order.filter(s=>(counts[s]||0)===maxCount&&maxCount>0);
  const dominant=leaders[0]||order[0];
  const stagedTotal=rows.length-rows.filter(r=>!r.st).length;
  const hot=rows.filter(r=>r.st==='过热').map(r=>r.g.name);
  const ebb=rows.filter(r=>r.st==='退潮').map(r=>r.g.name);
  const weak=rows.filter(r=>r.st==='转弱').map(r=>r.g.name);
  const split=rows.filter(r=>r.st==='分化').map(r=>r.g.name);
  let concl='结论：全部 '+rows.length+' 条主线（'+order.map(s=>s+' '+(counts[s]||0)).join(' · ')+'）；'
    +(leaders.length>1?'<b>'+esc(leaders.join('与'))+'</b>并列最多（各 '+maxCount+' 条），并非单一阶段为主'
      :maxCount>stagedTotal/2?'以<b>'+esc(dominant)+'</b>为主（'+maxCount+'/'+stagedTotal+' 条已定阶段）'
      :'相对最多为<b>'+esc(dominant)+'</b>（'+maxCount+' 条，未过半）');
  if(hot.length)concl+='；'+esc(hot.join('/'))+' 已进入过热区（强度≥89、5日相对强度陡峭），后续看持续性分数是否回落——回落先于价格转弱，是退潮预警';
  if(split.length)concl+='；'+esc(split.join('/'))+' 进入分化（此前强势、5日动量冷却但未转负）';
  if(weak.length)concl+='；'+esc(weak.join('/'))+' 处于转弱（跑输基准、未确认退潮，不等于下跌）';
  if(ebb.length)concl+='；'+esc(ebb.join('/'))+' 已确认退潮（急转或5日相对≤-0.5且10日同负）';
  const pendingRows=rows.filter(r=>!r.st);
  if(pendingRows.length)concl+='；另有 '+pendingRows.length+' 条主线暂未定阶段：'+esc(pendingRows.map(r=>r.g.name+'（新成员 '+pendingOf(r.g,radar).join('/')+' 待管线采集，非历史不足）').join('、'));
  concl+='。';
  // 始终只展开一个阶段（Jen 2026-12-19：点谁看谁、不显示全部）；首次默认多数阶段
  if(lifeState.pendingJump){
    const pg=rows.find(r=>r.g.name===lifeState.pendingJump);
    if(pg){if(pg.st)lifeState.filter=pg.st;lifeState.group=pg.g.name;lifeState.open=true;saveLife();}
    const jumpName=lifeState.pendingJump;lifeState.pendingJump=null;
    requestAnimationFrame(()=>scrollToMainlineRow(jumpName));
  }
  if(!lifeState.filter||!order.includes(lifeState.filter))lifeState.filter=dominant;
  // Default/persisted selection of an empty stage (e.g. 过热 0) opens a
  // populated stage instead; an explicit in-session click on an empty
  // stage still shows its labelled empty state.
  if(!lifeState.filterExplicit&&!(counts[lifeState.filter]>0)&&maxCount>0)lifeState.filter=dominant;
  const shown=rows.filter(r=>r.st===lifeState.filter);
  const status=!lifeState.open?'已折叠 · 当前选中「'+lifeState.filter+'」· 点阶段展开该阶段'
    :'已展开「'+lifeState.filter+'」'+shown.length+' 条'+(pendingRows.length?' · 另有 '+pendingRows.length+' 条待采集主线在下方':'')+' · 再点该阶段收起 · 点其他阶段切换';
  lifeEl.innerHTML='<div class="jtll-card"><div class="jtll-head"><div><h3>主线生命周期 <span class="jt-title-en">MAINLINE LIFECYCLE</span></h3>'
    +'<div class="jtll-meta">雷达数据日 '+esc(radar.date||'--')+' · 全部 '+rows.length+' 条主线（已定阶段 '+(rows.length-pendingRows.length)+' · 待采集 '+pendingRows.length+'）· 按强度排序 · 持续性为当日口径 · 点主线名看成分股、点龙头代码看详情</div></div>'
    +'<button type="button" class="jtll-toggle'+(lifeState.open?' on':'')+'" data-jtll-toggle aria-expanded="'+lifeState.open+'">'+(lifeState.open?'收起生命周期 ▴':'展开生命周期 ▾')+'</button></div>'
    +'<div class="jtll-concl">'+concl+'</div>'
    +'<div class="jtll-stages">'+order.map(s=>{const sel=lifeState.filter===s;
      return '<button type="button" data-jtll-stage="'+s+'" aria-pressed="'+sel+'" aria-expanded="'+(sel&&lifeState.open)+'" class="'+(sel?'on':'')+'" title="'+(sel?(lifeState.open?'再点收起「'+s+'」':'点此展开「'+s+'」'):'点此展开「'+s+'」')+'">'+s+' '+(counts[s]||0)+'<small>'+(sel?(lifeState.open?'已展开 · 再点收起 ▴':'已选中 · 已折叠'):(counts[s]||0)?'展开 ▾':'暂无 · 点此确认')+'</small></button>';}).join('')+'</div>'
    +'<div class="jtll-status" aria-live="polite">'+status+'</div>'
    +(lifeState.open?(shown.length?shown.map(({g,st,p})=>{
      const lc=g.lifecycle||{};
      return '<div class="jtll-row'+(lifeState.group===g.name?' flash':'')+'"><div class="jtll-name"><button type="button" class="jtll-namebtn" data-jtll-members="'+esc(g.name)+'" aria-expanded="'+(lifeState.group===g.name)+'" title="点开成分股">'+esc(g.name)+' <i>'+(lifeState.group===g.name?'▴':'▾')+'</i></button><small>龙头 '+(g.leader?'<button type="button" class="jtll-leaderbtn" data-jtll-group="'+esc(g.name)+'" data-jtll-leader="'+esc(g.leader)+'" title="点开 '+esc(g.leader)+' 详情">'+esc(g.leader)+'</button>':'--')+' · 强度 '+(ok(g.score)?Math.round(g.score):'--')+'</small></div>'
        +'<span class="jtll-pill '+(pillCls[st]||'jtll-mid')+'">'+esc(st||'--')+'</span>'
        +'<div class="jtll-bar"><i style="width:'+(p??0)+'%"></i></div><b>'+(p??'--')+'</b>'
        +'<div class="jtll-rel"><span>相对强度 5日 '+sgn(lc.relativeMean5)+' · 10日 '+sgn(lc.relativeMean10)+' · 20日 '+sgn(lc.relativeMean20)+(ok(g.breadth)?' · 组内上涨广度 '+g.breadth.toFixed(0)+'%（组内有效成员上涨占比）':'')+(pendingOf(g,radar).length?' · 新成员 '+esc(pendingOf(g,radar).join('/'))+' 待管线采集':'')+'</span>'
        +'<button type="button" class="jtll-mbtn'+(lifeState.group===g.name?' on':'')+'" data-jtll-members="'+esc(g.name)+'" aria-expanded="'+(lifeState.group===g.name)+'">成分股 '+(g.members||[]).length+'只 '+(lifeState.group===g.name?'▴':'▾')+'</button></div>'
        +(lifeState.group===g.name?stocksPanel(g,st,radar):'')+'</div>';
    }).join('') :'<div class="jtll-empty">全部 '+rows.length+' 条主线中暂无「'+esc(lifeState.filter)+'」阶段主线 · 点其他阶段查看</div>')
    +(pendingRows.length?pendingRows.map(({g})=>{const pend=pendingOf(g,radar);
      return '<div class="jtll-row'+(lifeState.group===g.name?' flash':'')+'"><div class="jtll-name"><button type="button" class="jtll-namebtn" data-jtll-members="'+esc(g.name)+'" aria-expanded="'+(lifeState.group===g.name)+'" title="点开成分股">'+esc(g.name)+' <i>'+(lifeState.group===g.name?'▴':'▾')+'</i></button><small>龙头 -- · 强度 -- · 覆盖 '+(g.coverage??'--')+'/'+(g.members||[]).length+'</small></div>'
        +'<span class="jtll-pill jtll-mid">待采集</span>'
        +'<div class="jtll-bar"><i style="width:0%"></i></div><b>--</b>'
        +'<div class="jtll-rel"><span>暂未定阶段：新成员 '+esc(pend.join('/'))+' 待管线采集（本站日线尚未采集，非历史不足）；采集完成后自动纳入组评分与生命周期</span>'
        +'<button type="button" class="jtll-mbtn'+(lifeState.group===g.name?' on':'')+'" data-jtll-members="'+esc(g.name)+'" aria-expanded="'+(lifeState.group===g.name)+'">成分股 '+(g.members||[]).length+'只 '+(lifeState.group===g.name?'▴':'▾')+'</button></div>'
        +(lifeState.group===g.name?stocksPanel(g,null,radar):'')+'</div>';}).join(''):'')
    +'<details class="jtll-stage-detail"><summary>阶段与持续性口径 <span class="jt-sub-en">STAGE & PERSISTENCE</span></summary>阶段由相对强度 5/10/20 日均值与主线强度判定：萌芽＝5日相对强度刚转正（&lt;0.5）且10日未强；扩散＝5日相对强度≥0.5；过热＝强度≥89 且5日相对强度&gt;2（拥挤）；分化＝此前强势（10日相对强度≥0.5）但5日相对强度冷却到&lt;0.5 且未转负；转弱＝5日相对强度转负但未确认退潮（只是跑输基准，不等于价格下跌）；退潮＝真退潮单独判定：雷达退潮观察触发（5日均值≤-0.3 且此前5日≥+0.3 的急转）或5日相对强度≤-0.5 且10日同负。持续性 0–100（渐近式）：50 + 5/10/20 日相对强度符号一致性（权重 15/10/5）+ 5日幅度渐近项（上限 ±20，越强越接近 100 但不硬封顶，强弱仍可分辨；到顶不等于价格到顶、更不是必跌，只是趋势一致性接近量满）。数据缺失显示 --，不填模拟值。新成员待管线采集的主线暂未定阶段并单独列出，原因标待采集而非历史不足；组内上涨广度为组内有效成员上涨占比，不是全市场参与度。</details>':'')+'</div>';
}

function renderLiquidity(radar,quotes){
  if(!liqEl)return;
  const q=quotes.quotes||{},hy=q.HYOAS,dxy=q.DXY,vix=q.VIX;
  const breadth=(ok(radar.up)&&ok(radar.coverage)&&radar.coverage>0)?radar.up/radar.coverage*100:null;
  // 五项等权，缺失降权：信用(利差水平反向) / 美元(52周位置反向) / VIX(水平反向) / 参与度(上涨广度) / 成交参与(待接入)
  const parts=[];
  if(hy&&ok(hy.price))parts.push(cl(100-(hy.price-2.5)/(6-2.5)*100,0,100));
  if(dxy&&ok(dxy.week52Position))parts.push(cl(100-dxy.week52Position,0,100));
  if(vix&&ok(vix.price))parts.push(cl((40-vix.price)/(40-12)*100,0,100));
  if(ok(breadth))parts.push(cl(breadth,0,100));
  const score=parts.length?Math.round(parts.reduce((a,b)=>a+b,0)/parts.length):null;
  const label=score==null?'--':score<40?'偏紧':score<=60?'中性':'偏宽松';
  const bits=[];
  if(hy&&ok(hy.changeBps))bits.push('信用利差'+(hy.changeBps<0?'边际放松':hy.changeBps>0?'边际走阔':'持平'));
  if(ok(breadth))bits.push('股票池参与度'+(breadth>=80?'极强':breadth>=55?'偏强':breadth>=45?'中性':'偏弱'));
  if(dxy&&ok(dxy.week52Position)&&dxy.week52Position>=85)bits.push('美元处 52 周高位');
  if(vix&&ok(vix.price)&&vix.price>=20)bits.push('VIX 仍在 20 上方');
  const concl='结论：流动性<b>'+label+'</b>'+(bits.length?'——'+bits.join('、'):'')
    +(score!=null&&score<=60?'，金融条件并未全面宽松。':'。');
  const ind=(name,sub,val)=>'<div class="jtll-ind"><div>'+name+'<small>'+sub+'</small></div><div class="jtll-val">'+val+'</div></div>';
  liqEl.innerHTML='<div class="jtll-card jtll-compact jtll-flat"><div class="jtll-head" style="justify-content:flex-end"><div class="jtll-score-inline">'+(score??'--')+'<small> /100 '+label+'</small></div></div>'
    +'<div class="jtll-concl">'+concl+'</div>'
    +'<div class="jtll-liq-detail"><div class="jtll-meta" style="font-size:12px;color:#63b3c2;font-weight:700">流动性指标与综合分口径 · 已接入 '+parts.length+'/5 项</div>'
    +'<div class="jtll-meter"><i style="left:'+(score??0)+'%"></i></div><div class="jtll-meta">0 紧缩 — 100 宽松 · 综合分由下方指标等权计算 · 缺失项降权不补模拟值</div>'
    +ind('信用利差','高收益债 OAS · 日频 · '+esc(hy?.asOfDate||'--'),
      hy&&ok(hy.price)?hy.price.toFixed(2)+'% '+(ok(hy.changeBps)?'<span class="'+(hy.changeBps<=0?'jtll-up':'jtll-down')+'">'+sgn(hy.changeBps)+'bp '+(hy.changeBps<0?'放松':hy.changeBps>0?'走阔':'持平')+'</span>':''):'--')
    +ind('美元指数','DXY · 52周区间位置 '+(dxy&&ok(dxy.week52Position)?Math.round(dxy.week52Position):'--')+'（高位=偏紧）· '+esc(dxy?.asOfDate||'--'),
      dxy&&ok(dxy.price)?dxy.price.toFixed(2)+' '+(ok(dxy.changePct)?'<span class="'+(dxy.changePct>=0?'jtll-up':'jtll-down')+'">'+sgn(dxy.changePct)+'%</span>':''):'--')
    +ind('波动率','VIX · Yahoo报价 · '+esc(vix?.asOfDate||'--')+'（与六因子 FRED VIXCLS 日频口径/日期不同）',
      vix&&ok(vix.price)?vix.price.toFixed(2)+(vix.price>=20?' <span class="jtll-warn">仍偏高</span>':''):'--')
    +ind('股票池参与度','雷达股票池上涨 '+(ok(radar.up)?radar.up:'--')+'/'+(ok(radar.coverage)?radar.coverage:'--')+' · '+esc(radar.date||'--'),
      ok(breadth)?'<span class="'+(breadth>=55?'jtll-up':breadth<45?'jtll-down':'')+'">广度 '+breadth.toFixed(1)+'%</span>':'--')
    +ind('成交参与','量比/换手综合 · 待接入真实量能序列','-- 待接入')
    +'<div class="jtll-meta">五项等权：信用利差水平（2.5%→100 分、6%→0 分，反向）、美元 52 周区间位置（反向）、VIX 水平（12→100 分、40→0 分，反向）、股票池参与度（雷达股票池上涨广度）、成交参与（待接入）。任一项缺失则标注缺失并降权，不用模拟值补齐；日频项标注数据日期，不冒充实时。下方 17 张卡为证据层。</div></div></div>';
}

async function load(path){
  const r=await fetch('./data/'+path+'?v='+Math.floor(Date.now()/60000),{cache:'no-cache'});
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}
async function refreshObservations(){
  if(Date.now()<obsRetryAt)return;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
    const local=location.hostname==='127.0.0.1'||location.hostname==='localhost'||!!document.querySelector('meta[name="jt-private-origin"]');
    const r=await fetch(local?'/_observations':'./data/mainline_observations.json?v='+Math.floor(Date.now()/60000),{cache:'no-cache',signal:controller.signal});
    if(!r.ok){if(r.status===404)obsRetryAt=Date.now()+3600000;throw Error('Observation data unavailable');}
    const v=await r.json();
    if(v.schema!==1||v.scope!=='public_daily_observation'||!v.stocks||typeof v.stocks!=='object')throw Error('Observation schema');
    if(!obsData||Date.parse(v.updatedAt)>=Date.parse(obsData.updatedAt))obsData=v;
    window.dispatchEvent(new CustomEvent('jt:observation-data',{detail:{groups:OBS_CONFIG,stocks:obsData.stocks,expectedDate:obsData.expectedDate}}));
  }catch(e){/* Keep a dated prior snapshot, never mark it fresh. */}
  finally{obsAttempted=true;clearTimeout(timer);if(lastRadar)renderLifecycle(lastRadar);}
}
window.dispatchEvent(new CustomEvent('jt:observation-data',{detail:{groups:OBS_CONFIG,stocks:{},expectedDate:null}}));
refreshObservations();
setInterval(refreshObservations,5*60*1000);
async function refresh(){
  try{
    const [radar,quotes]=await Promise.all([load('market_radar.json'),load('market_quotes.json')]);
    renderLifecycle(radar);renderLiquidity(radar,quotes);
  }catch(e){
    const fail='<div class="jtll-card"><div class="jtll-fail">数据拉取失败 · 生命周期/流动性数据暂不可用</div></div>';
    if(lifeEl)lifeEl.innerHTML=fail;
    if(liqEl)liqEl.innerHTML=fail;
  }
}
refresh();
setInterval(refresh,5*60*1000);
})();

});
