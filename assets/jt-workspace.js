(function workspace(){
  'use strict';
  const $=id=>document.getElementById(id),main=$('jtWorkspace');
  if(!main)return;
  const storage={get(k,d){try{return JSON.parse(localStorage.getItem('jt_workspace_'+k))??d;}catch(e){return d;}},set(k,v){try{localStorage.setItem('jt_workspace_'+k,JSON.stringify(v));}catch(e){}}};
  const icons={overview:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',radar:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l7-7"/><circle cx="12" cy="12" r="1"/>',street:'<path d="M3 10l9-6 9 6M5 10h14M6 10v8m6-8v8m6-8v8M3 20h18"/>',macro:'<path d="M3 16l5-6 5 3 8-8M17 5h4v4"/>',globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',structure:'<path d="M4 19V9m5 10V5m6 14v-7m5 7V3"/>',stock:'<path d="M6 3v5m0 7v6m-3-13h6v7H3zm15-5v6m0 7v5m-3-12h6v7h-6z"/>',shield:'<path d="M12 3l8 4v6c0 4-8 8-8 8s-8-4-8-8V7zM8 12l3 3 5-5"/>',pod:'<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 13h4v7H5a1 1 0 0 1-1-1zm12 0h4v6a1 1 0 0 1-1 1h-3z"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',focus:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',density:'<path d="M4 5h16M4 9h16M4 13h16M4 17h16"/>',collapse:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-11l-3 3 3 3"/>'};
  const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[k]||icons.menu}</svg>`;
  // One primary category per research task. Secondary links are revealed only
  // for the active desktop category, or explicitly expanded in mobile More.
  const groups=[
    {entry:['overview','市场总览','zone-risk'],children:[['核心行情','sec-live-quotes'],['市场情报','jt-intelligence']]},
    {entry:['globe','全球市场','zone-cross'],children:[['全球股指与 MAG7','sec-global-indices'],['大宗商品与数字资产','sec-gold'],['跨资产联动','sec-linkage-risk']]},
    {entry:['macro','宏观风控','zone-macro'],children:[['六因子风险','sec-crash-monitor'],['利率与收益率曲线','sec-treasury'],['宏观政策','sec-macro-anchor'],['散户配置','sec-aaii']]},
    {entry:['structure','量化研究','zone-radar'],children:[['主线雷达','sec-market-radar'],['市场广度','sec-breadth'],['多周期结构与期权','sec-structure-intelligence'],['图表工具','sec-chart']]},
    {entry:['pod','投研中心','sec-research'],children:[['机构共识','inst'],['收盘研判与播客','sec-podcast']]},
  ];
  const healthEntry=['shield','数据与设置','sec-data-health'];
  const entries=[...groups.map(g=>g.entry),healthEntry];
  const groupFor=id=>groups.find(g=>g.entry[2]===id||g.children.some(c=>c[1]===id))?.entry[2]||({'zone-structure':'zone-radar','zone-podcast':'sec-research','zone-health':'sec-data-health'}[id]||id);
  // Keep the sidebar's reading order identical to the five primary categories.
  const order=['zone-risk','sec-overview','sec-live-quotes','jt-intelligence',
    'zone-cross','sec-global','sec-global-indices','sec-mag7','sec-gold','sec-linkage-risk',
    'zone-macro','sec-crash-monitor','sec-treasury','sec-macro-anchor','sec-aaii',
    'zone-radar','sec-market-radar','jt-lifecycle','sec-breadth','zone-structure','sec-structure-intelligence','sec-chart',
    'zone-podcast','inst','sec-podcast','zone-health','sec-data-health'];
  const readTargets=[...groups.flatMap(g=>[g.entry[2],...g.children.map(c=>c[1])]),healthEntry[2]];
  const link=([k,t,id])=>`<a class="jt-nav-link" href="#${id}" data-jt-target="${id}" title="${t}">${icon(k)}<span>${t}</span></a>`;
  const sublinks=g=>g.children.map(([t,id])=>`<a class="jt-nav-child" href="#${id}" data-jt-target="${id}">${t}</a>`).join('');
  const side=document.createElement('aside');side.className='jt-side';side.setAttribute('aria-label','桌面工作台导航');
  side.innerHTML=`<div class="jt-side-brand"><div class="jt-side-logo">JT</div><div><b>JAMES TERMINAL</b><small>RESEARCH WORKSTATION V5</small></div></div>${groups.map(g=>`<div class="jt-nav-group" data-jt-group="${g.entry[2]}">${link(g.entry)}<div class="jt-nav-sub" hidden>${sublinks(g)}</div></div>`).join('')}<div class="jt-side-tools">${link(healthEntry)}<button class="jt-control" data-jt-action="collapse" title="折叠侧栏">${icon('collapse')}<span>折叠侧栏</span></button><button class="jt-control" data-jt-action="focus" title="沉浸式监控">${icon('focus')}<span>全屏监控</span></button><button class="jt-control" data-jt-action="density" title="切换紧凑布局">${icon('density')}<span>紧凑布局</span></button></div>`;
  const mobile=document.createElement('nav');mobile.className='jt-mobile-nav';mobile.setAttribute('aria-label','移动终端导航');
  mobile.innerHTML=groups.slice(0,4).map(({entry:[k,t,id]},i)=>`<a href="#${id}" data-jt-target="${id}" title="${t}">${icon(k)}<span>${['总览','市场','风控','量化'][i]}</span></a>`).join('')+`<button type="button" data-jt-action="more" aria-controls="jtMobileMenu" aria-expanded="false">${icon('menu')}<span>更多</span></button>`;
  const menu=document.createElement('div');menu.className='jt-mobile-menu';menu.id='jtMobileMenu';menu.hidden=true;menu.innerHTML=groups.map(g=>`<details class="jt-nav-mobile-group" data-jt-mobile-group="${g.entry[2]}"><summary>${icon(g.entry[0])}${g.entry[1]}</summary><div class="jt-nav-sub">${link(g.entry)}${sublinks(g)}</div></details>`).join('')+link(healthEntry)+`<button class="jt-control" data-jt-action="focus">${icon('focus')}<span>沉浸监控</span></button><button class="jt-control" data-jt-action="density">${icon('density')}<span>切换布局密度</span></button>`;
  const exit=document.createElement('button');exit.className='jt-control jt-focus-exit';exit.dataset.jtAction='focus';exit.innerHTML=icon('focus')+'<span>退出监控</span>';
  document.body.append(side,mobile,menu,exit);
  const body=document.body;
  body.classList.toggle('jt-side-small',storage.get('small',false));
  body.classList.toggle('jt-dense',storage.get('dense',false));
  function paintDensity(){const on=body.classList.contains('jt-dense');document.querySelectorAll('[data-jt-action="density"]').forEach(b=>{b.setAttribute('aria-pressed',String(on));b.classList.toggle('is-on',on);const label=b.querySelector('span');if(label)label.textContent=on?'紧凑布局 · 开':'紧凑布局';});}
  // Fold-state versioning: pre-v2 saved states (incl. the global panel
  // double-layer lock) are invalidated once; defaults re-apply cleanly.
  if(storage.get('foldVersion',0)!==2){for(const k of ['sections','globalFold','magOpen','lifecycle'])try{localStorage.removeItem('jt_workspace_'+k);}catch(e){}storage.set('foldVersion',2);}
  const saved=storage.get('sections_v3',{});
  const collapsible=()=>Array.from(main.querySelectorAll(':scope > section')).filter(e=>e.querySelector(':scope > .section-body'));
  for(const sec of collapsible())if(sec.id!=='sec-global'&&typeof saved[sec.id]==='boolean')sec.classList.toggle('section-collapsed',saved[sec.id]);
  function saveSections(){const out=Object.fromEntries(collapsible().map(e=>[e.id,e.classList.contains('section-collapsed')]));const grid=$('jt-liquidity');if(grid)out['sec-global']=grid.classList.contains('jt-global-folded');const research=$('sec-research');if(research)out['sec-research']=research.classList.contains('section-collapsed');const mag7=$('sec-mag7');if(mag7)out['sec-mag7']=mag7.classList.contains('section-collapsed');storage.set('sections_v3',out);window.updateTopFoldSwitch?.();}
  function setMenu(open){menu.hidden=!open;mobile.querySelector('button').setAttribute('aria-expanded',String(open));if(open){const group=groupFor(lastHighlight);menu.querySelectorAll('[data-jt-mobile-group]').forEach(d=>{d.open=d.dataset.jtMobileGroup===group;});}}
  function setFocus(on){body.classList.toggle('jt-focus',on);setMenu(false);if(on&&document.documentElement.requestFullscreen){try{const p=document.documentElement.requestFullscreen();if(p?.catch)p.catch(()=>{});}catch(e){}}else if(!on&&document.fullscreenElement&&document.exitFullscreen){document.exitFullscreen().catch(()=>{});}}
  document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)body.classList.remove('jt-focus');});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){setMenu(false);if(body.classList.contains('jt-focus'))setFocus(false);}});
  function openTarget(id){if(id==='zone-podcast')id='sec-research';const target=$(id);let changed=false;for(let el=target;el&&el!==main;el=el.parentElement){if(el.classList?.contains('section-collapsed')){el.classList.remove('section-collapsed');changed=true;}if(el.tagName==='DETAILS'&&!el.open){el.open=true;changed=true;}}if(changed)saveSections();setMenu(false);}
  document.addEventListener('click',e=>{
    const control=e.target.closest('[data-jt-action]');
    if(control){const k=control.dataset.jtAction;if(k==='collapse')storage.set('small',body.classList.toggle('jt-side-small'));else if(k==='density'){const on=body.classList.toggle('jt-dense');storage.set('dense',on);paintDensity();}else if(k==='focus')setFocus(!body.classList.contains('jt-focus'));else if(k==='more')setMenu(menu.hidden);return;}
    const nav=e.target.closest('[data-jt-target]');if(nav){openTarget(nav.dataset.jtTarget);highlight(nav.dataset.jtTarget);}
    else if(!menu.hidden&&!menu.contains(e.target))setMenu(false);
  });
  let lastHighlight='';function highlight(id){if(id===lastHighlight)return;lastHighlight=id;const group=groupFor(id);document.querySelectorAll('[data-jt-group]').forEach(e=>{e.querySelector('.jt-nav-sub').hidden=e.dataset.jtGroup!==group;});document.querySelectorAll('[data-jt-target]').forEach(e=>{const exact=e.dataset.jtTarget===id;const category=!e.classList.contains('jt-nav-child')&&e.dataset.jtTarget===group;e.classList.toggle('is-active',exact||category);if(exact||(category&&e.closest('.jt-mobile-nav,.jt-command-nav'))){e.setAttribute('aria-current','location');}else e.removeAttribute('aria-current');});mobile.querySelector('button').classList.toggle('is-active',[healthEntry[2],groups[4].entry[2]].includes(group));}
  function hash(){const id=location.hash.slice(1);if(id){openTarget(id);highlight(id);}}
  window.addEventListener('hashchange',hash);hash();
  // Scroll-spy reading line: a section counts as current once its top
  // reaches the upper ~42% of the viewport (the old fixed 130px line left
  // the sidebar stuck on the previous zone, e.g. 投研中心, while the
  // 数据状态监测 section already filled most of the screen). At page
  // bottom the last entry always wins, since the final section may never
  // scroll up to the line.
  function updateHighlight(){const line=Math.max(160,Math.min(window.innerHeight*0.42,420));let active='zone-risk',top=-Infinity;for(const id of readTargets){const el=$(id);if(!el||!el.getClientRects().length)continue;const y=el.getBoundingClientRect().top;if(y<=line&&y>=top){active=id;top=y;}}if(window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-4)active='sec-data-health';highlight(active);}
  let scrollPending=false;window.addEventListener('scroll',()=>{if(scrollPending)return;scrollPending=true;requestAnimationFrame(()=>{scrollPending=false;updateHighlight();});},{passive:true});
  window.addEventListener('resize',updateHighlight,{passive:true});
  // One deterministic DOM move; retain original nodes, IDs, listeners and source fallbacks.
  const zone=(id,n,cn)=>{let el=$(id);if(!el){el=document.createElement('div');el.id=id;main.append(el)}el.className='jt-command-label jt-v4-zone';el.replaceChildren();const a=document.createElement('span'),b=document.createElement('span');a.textContent=cn;b.textContent=n;b.className='jt-title-en';el.append(a,b);return el};
  zone('zone-risk','MARKET OVERVIEW','市场总览');
  zone('zone-radar','MARKET RADAR','主线 · 广度 · 共振');
  zone('zone-structure','STRUCTURE INTELLIGENCE','量化结构');
  zone('zone-macro','MACRO & RISK','宏观风险');
  zone('zone-cross','GLOBAL MARKET MONITOR','全球市场监测');
  const oldLinkage=$('zone-linkage');if(oldLinkage)oldLinkage.remove();
  zone('zone-podcast','RESEARCH CENTER','投研中心');
  const healthZone=zone('zone-health','','');healthZone.className='jt-zone-anchor';healthZone.replaceChildren();
  // 全球市场监测层级：旧大类标题移除；比特币已静态并入大宗商品与数字资产
  // 一个小类（仪表/实时/价差/近5日同区直展，无内层折叠，采集/刷新不变）
  const oldTools=$('zone-tools');if(oldTools)oldTools.remove();
  const footer=main.querySelector(':scope > footer');
  for(const id of order){const el=$(id);if(el&&footer)main.insertBefore(el,footer)}
  const chart=$('sec-chart'),pod=$('sec-podcast'),discipline=$('sec-discipline');
  // 投研中心单类折叠：大标题+副标题可折叠，内部小类不再层层折叠，顺序保留
  const researchZone=$('zone-podcast'),instSec=$('inst');
  if(researchZone&&instSec&&pod&&!$('sec-research')){
    const wrap=document.createElement('section');wrap.id='sec-research';wrap.className='space-y-3';
    const head=document.createElement('div');head.className='jt-fold-head flex items-center justify-between cursor-pointer select-none';head.setAttribute('role','button');head.setAttribute('tabindex','0');head.setAttribute('aria-expanded','true');
    head.innerHTML='<div class="jt-global-titlewrap"><h3 class="text-base sm:text-lg font-bold text-white">投研中心 <span class="jt-title-en">RESEARCH CENTER</span></h3><span class="jt-global-note">机构共识 · 收盘研判 · 收盘播客 · 历史档案</span></div><span class="jt-fold-pill" aria-hidden="true">收起投研 ▴</span>';
    const bodyEl=document.createElement('div');bodyEl.className='section-body space-y-3';
    researchZone.replaceWith(wrap);wrap.append(head,bodyEl);bodyEl.append(instSec,pod);
    /* podcast mobile fix: research/podcast default expanded, ignore stale collapsed */const paintResearch=()=>{const c=wrap.classList.contains('section-collapsed');head.setAttribute('aria-expanded',String(!c));head.querySelector('.jt-fold-pill').textContent=c?'展开投研 ▾':'收起投研 ▴';};paintResearch();new MutationObserver(paintResearch).observe(wrap,{attributes:true,attributeFilter:['class']});head.addEventListener('click',()=>{wrap.classList.toggle('section-collapsed');saveSections();});
    const instFold=instSec.querySelector('.jt-inst-fold');if(instFold){instFold.open=true;/* 机构共识同级折叠开关保留（Jen 2026-12-19）：summary 可点，胶囊展开共识/收起共识 */}
    /* 收盘播客同级折叠开关保留（Jen 2026-12-19）：toggleSection + decorateFold 加展开播客/收起播客胶囊 */
    pod.classList.remove('section-collapsed');
    /* 研报/研判/档案同级折叠保留（Jen 2026-12-19）：summary 真开合，四按钮联动 */
    const more=$('jtRdMoreBtn');if(more)more.remove();const moreWrap=$('jtRdMore');if(moreWrap)moreWrap.classList.add('jt-rd-more-open');
  }
  // Compact first view; details are still reachable by navigation and original IDs.
  if($('jt-data-health'))$('jt-data-health').classList.add('jt-v4-health-primary');
  const risk=$('sec-crash-monitor');if(risk&&!Object.prototype.hasOwnProperty.call(saved,'sec-crash-monitor'))risk.classList.add('section-collapsed');
  const globalGrid=$('jt-liquidity');
  // Global 17 fold lives on the section title row (pill 展开面板/收起面板)
  // and toggles only the 17 cards; liquidity conclusion stays visible.
  // No separate mobile fold bar (that duplicated the title pill).
  const globalSec=$('sec-global');if(globalSec)globalSec.classList.remove('section-collapsed');
  if(globalGrid){const folded=typeof saved['sec-global']==='boolean'?saved['sec-global']:(window.matchMedia('(max-width:759px)').matches&&storage.get('globalFold_v2',true));globalGrid.classList.toggle('jt-global-folded',!!folded);}
  paintDensity();
  const oldNav=main.querySelector('.jt-command-nav');if(oldNav)oldNav.innerHTML=entries.map(link).join('');
  hash();
  if($('decisionLog')&&$('jt-link-discipline'))$('jt-link-discipline').append($('decisionLog'));
  // Transform the existing sector rows, retaining all legacy data update hooks.
  const breadth=$('sec-breadth'),corr=$('sec-correlation');
  function paintBreadth(){if(!breadth)return;const rows=breadth.querySelector('.space-y-1\\.5');if(!rows)return;rows.classList.add('jt-breadth-tiles');for(const row of rows.children){const v=parseFloat(row.lastElementChild?.textContent);const a=Number.isFinite(v)?Math.min(Math.abs(v)/12,.9):0;row.style.setProperty('--jt-tile',!Number.isFinite(v)?'#172331':v>=0?`rgba(29,125,91,${.18+a*.5})`:`rgba(153,55,69,${.18+a*.5})`);row.style.setProperty('--jt-tile-border',v>=0?'#286650':v<0?'#68414c':'#314456');row.title=`${row.firstElementChild?.textContent||''} · 相对MA50 ${row.lastElementChild?.textContent||'缺失'}`;}}
  if(breadth){paintBreadth();new MutationObserver(paintBreadth).observe(breadth,{subtree:true,childList:true,characterData:true});}
  const readout=document.createElement('div');readout.className='jt-corr-readout';readout.textContent='选择单元格查看资产联动';
  if(corr){const table=corr.querySelector('table');if(table){const legend=document.createElement('div');legend.className='jt-corr-legend';legend.innerHTML='<span>−1 负相关</span><i></i><span>+1 正相关</span>';table.parentElement.after(legend,readout);function paint(){for(const [i,tr] of Array.from(table.rows).entries()){if(!i)continue;for(const [j,td] of Array.from(tr.cells).entries()){if(!j)continue;const v=parseFloat(td.textContent);td.classList.add('jt-corr-cell');td.tabIndex=0;td.style.setProperty('--jt-corr-bg',!Number.isFinite(v)?'#172331':i===j?'#174e48':v>=0?`rgba(179,76,66,${.18+Math.abs(v)*.65})`:`rgba(49,112,177,${.18+Math.abs(v)*.65})`);td.title=`${tr.cells[0].textContent.trim()} / ${table.rows[0].cells[j].textContent.trim()}：${td.textContent.trim()}`;}}}paint();new MutationObserver(paint).observe(table,{subtree:true,childList:true,characterData:true});function select(td){if(!td?.classList.contains('jt-corr-cell'))return;table.querySelectorAll('.jt-corr-hit').forEach(e=>e.classList.remove('jt-corr-hit'));const j=td.cellIndex;Array.from(td.parentElement.cells).forEach(e=>e.classList.add('jt-corr-hit'));Array.from(table.rows).forEach(r=>r.cells[j]?.classList.add('jt-corr-hit'));readout.textContent=td.title;}for(const event of ['pointerover','focusin','click'])table.addEventListener(event,e=>select(e.target.closest('td')));}}
  // MAG7: preserve the original gauges in an expandable panel; use real market cap only when all seven are available.
  let lastMag=[],caps=storage.get('caps',null),capLoading=false;
  const mag7Sec=$('sec-mag7'),indicesBody=$('sec-global-indices')?.querySelector(':scope > .section-body');if(mag7Sec&&indicesBody){mag7Sec.classList.add('jt-inner-section');indicesBody.append(mag7Sec);if(saved['sec-mag7']===true)mag7Sec.classList.add('section-collapsed');}
  const mag=$('grid-mag7'),magWrap=document.createElement('div');magWrap.id='jtMagHeat';
  if(mag){const details=document.createElement('details');details.className='jt-mag-original';details.open=storage.get('magOpen_v2',false);const summary=document.createElement('summary');summary.className='jt-fold-summary';const paintSummary=()=>{summary.innerHTML='<span class="jt-fold-title">价格区间与行情</span><small class="jt-title-en">PRICE RANGE &amp; QUOTES</small><small class="jt-title-note">52周价格区间 · 完整报价</small><span class="jt-fold-pill">'+(details.open?'收起行情 ▴':'展开行情 ▾')+'</span>';};paintSummary();mag.before(magWrap,details);details.append(summary,mag);details.addEventListener('toggle',()=>{storage.set('magOpen_v2',details.open);paintSummary();});}
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const quoteTime=x=>Number.isFinite(x.quoteTs)&&x.quoteTs>0?new Intl.DateTimeFormat('zh-CN',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(x.quoteTs*1000))+' ET':(x.quoteDate||'');
  const quoteLabel=x=>x.price==='--'?'等待行情':x.quoteKind==='close'?'收盘价':x.quoteKind==='quote'?(Date.now()/1000-x.quoteTs>180?'最近报价':'最新报价'):'报价时间待确认';
  function renderMag(items){
    if(!mag||!Array.isArray(items))return;lastMag=items;
    const weighted=items.every(x=>Number(caps?.values?.[x.ticker])>0),sum=weighted?items.reduce((n,x)=>n+Number(caps.values[x.ticker]),0):0;
    magWrap.innerHTML=`<div class="jt-mag-toolbar"><span>MAG 7 · ${weighted?'市值面积（近似）':'等面积'} · 美元</span><span>红跌 · 绿涨 · 灰色缺失</span><button type="button" class="jt-mag-refresh">↻ 刷新行情</button></div><div class="jt-mag-map ${weighted?'is-weighted':'is-equal'}">${items.map(x=>{
      const v=String(x.change||'--'),pct=v==='--'?NaN:parseFloat(v),a=Number.isFinite(pct)?Math.min(Math.abs(pct)/5,1):0,valid=Number.isFinite(pct)&&x.price!=='--';
      const bg=!valid?'#192b3b':pct>=0?`rgba(28,120,88,${.28+a*.5})`:`rgba(156,55,68,${.28+a*.5})`,border=!valid?'#31485b':pct>=0?'#327358':'#78414e',basis=weighted?Math.max(12,Number(caps.values[x.ticker])/sum*100):25;
      return `<button type="button" class="jt-mag-tile" data-jt-mag="${esc(x.ticker)}" style="--jt-mag-bg:${bg};--jt-mag-border:${border};--jt-mag-basis:${basis}%" title="${esc(x.title)} · ${esc(x.rangeText)}"><div class="jt-mag-top"><b>${esc(x.ticker)}</b><small>${esc(x.title)}</small></div><div class="jt-mag-quote"><strong>${esc(x.price||'--')}</strong><span style="color:${!valid?'#9fb3c5':pct>=0?'#80efd0':'#ffa2ad'}">${valid?esc(v):'--'}</span></div><small>${esc(quoteLabel(x))} · ${esc(quoteTime(x))}</small></button>`;
    }).join('')}</div><div class="jt-mag-status">${getActiveFinnhubKey()?'以实际报价时间为准':'报价可能延迟 · 以标注时间为准'}</div>`;
    magWrap.querySelectorAll('[data-jt-mag]').forEach(e=>e.onclick=()=>{const x=items.find(x=>x.ticker===e.dataset.jtMag);if(x&&typeof openSymbolChart==='function')openSymbolChart(x.tvSymbol,x.title);});
    magWrap.querySelector('.jt-mag-refresh').onclick=()=>refreshMag(true);
    if(!capLoading&&(!caps||Date.now()-caps.at>86400000)){capLoading=true;loadCaps(items);}
  }
  let quoteBusy=false;
  function applyQuote(item,q){
    if(!q||!Number.isFinite(q.price)||q.price<=0||!Number.isFinite(q.changePct)||!Number.isFinite(q.quoteTs)||q.quoteTs<=0||q.quoteTs>Date.now()/1000+120||q.quoteTs<(item.quoteTs||0))return false;
    item.price='$'+q.price.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
    item.change=(q.changePct>=0?'+':'')+q.changePct.toFixed(2)+'%';item.quoteTs=q.quoteTs;item.quoteKind=q.kind;item.source=q.source;
    if(Number.isFinite(q.week52Position)){item.score=Math.round(Math.max(0,Math.min(100,q.week52Position)));item.rangeText='52周 $'+Number(q.week52Low).toLocaleString('en-US',{maximumFractionDigits:2})+'–$'+Number(q.week52High).toLocaleString('en-US',{maximumFractionDigits:2})+' · 截至 '+(q.week52AsOf||'');}
    else item.rangeText=(Number.isFinite(item.score)?'':'52周位置缺失 · ')+(q.kind==='close'?'日收盘':'最近报价')+' · '+quoteTime(item);
    return true;
  }
  async function fetchWithLimit(url,headers){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    try{const r=await fetch(url,{cache:'no-store',signal:controller.signal,headers});if(!r.ok)throw Error('HTTP '+r.status);return await r.json();}finally{clearTimeout(timer);}
  }
  async function refreshMag(manual=false){
    if(quoteBusy||!lastMag.length||(!manual&&document.hidden))return;
    quoteBusy=true;const items=lastMag;
    try{
      const key=getActiveFinnhubKey();
      const jobs=[];
      // Raw branch data can update independently of a GitHub Pages rebuild.
      const server=async()=>{for(const url of ['https://raw.githubusercontent.com/Jamesindex/Jamesindex.github.io/main/data/mag7.json','./data/mag7.json','./events.json']){try{const d=await fetchWithLimit(url);const quotes=d?.quotes||d?.mag7?.quotes;if(quotes&&Object.keys(quotes).length){for(const item of items)applyQuote(item,quotes[item.ticker]);if(items.every(x=>x.quoteTs))return;}}catch(e){}}};
      jobs.push(server());
      if(key)jobs.push(Promise.all(items.map(async item=>{try{
        const q=await fetchWithLimit('https://finnhub.io/api/v1/quote?symbol='+encodeURIComponent(item.ticker)+'&token='+encodeURIComponent(key));const pct=Number.isFinite(q.dp)?q.dp:q.pc>0?(q.c/q.pc-1)*100:NaN;
        applyQuote(item,{price:q.c,changePct:pct,quoteTs:q.t,kind:'quote',source:'Finnhub'});
      }catch(e){}})));
      await Promise.all(jobs);
      // Keep existing browser Nasdaq close fallback, but only if neither live nor server data exists.
      await Promise.all(items.filter(x=>x.price==='--').map(async item=>{try{
        const from=new Date(Date.now()-21*864e5).toISOString().slice(0,10);
        const d=await fetchWithLimit('https://api.nasdaq.com/api/quote/'+encodeURIComponent(item.ticker)+'/historical?assetclass=stocks&fromdate='+from+'&limit=5');
        const rows=d?.data?.tradesTable?.rows;
        if(!Array.isArray(rows)||rows.length<2)return;
        const p=Number(String(rows[0].close).replace(/[$,]/g,'')),prev=Number(String(rows[1].close).replace(/[$,]/g,''));
        if(!(p>0&&prev>0)||item.quoteTs)return;
        item.price='$'+p.toFixed(2);item.change=((p/prev-1)*100>=0?'+':'')+((p/prev-1)*100).toFixed(2)+'%';item.quoteKind='close';item.quoteDate=rows[0].date;item.source='Nasdaq';item.rangeText=rows[0].date+' 日收盘';
      }catch(e){}}));
      renderMag(items);
      if(typeof buildCardHTML==='function')mag.innerHTML=items.map((item,i)=>buildCardHTML(item,i,'mag')).join('');
    }finally{quoteBusy=false;}
  }

  async function loadCaps(items){try{const values={};await Promise.all(items.map(async x=>{try{const r=await fetch(`https://api.nasdaq.com/api/quote/${encodeURIComponent(x.ticker)}/summary?assetclass=stocks`);if(!r.ok)return;const d=await r.json();const raw=d?.data?.summaryData?.MarketCap?.value;const v=Number(String(raw??'').replace(/[$, ]/g,''));if(Number.isFinite(v)&&v>0)values[x.ticker]=v;}catch(e){}}));if(items.every(x=>values[x.ticker]>0)){caps={at:Date.now(),values};storage.set('caps',caps);}else{caps={at:Date.now(),values:{}};storage.set('caps',caps);}if(lastMag.length)renderMag(lastMag);}finally{capLoading=false;}}
  // Mini player controls the same audio node rather than opening a second stream.
  const mini=document.createElement('div');mini.id='jtMiniPlayer';mini.className='jt-mini';mini.hidden=true;mini.innerHTML=`<button type="button" aria-label="播放或暂停" id="jtMiniPlay">${podcastPlayIcon('ready')}</button><a href="#sec-podcast" data-jt-target="sec-podcast"><b id="jtMiniTitle">收盘播客</b><small id="jtMiniTime">0:00</small></a><input id="jtMiniSeek" type="range" min="0" max="1000" value="0" aria-label="播放进度"><button class="jt-mini-close" type="button" aria-label="停止播放并关闭迷你播放器" title="停止播放">×</button>`;document.body.append(mini);
  let activeAudio=null,dismissed=false;const fmt=v=>`${Math.floor((Number(v)||0)/60)}:${String(Math.floor((Number(v)||0)%60)).padStart(2,'0')}`;
  function syncMini(){if(!activeAudio||!activeAudio.isConnected||activeAudio.ended){mini.hidden=true;body.classList.remove('jt-has-mini');return;}const duration=activeAudio.duration;const ep=activeAudio.closest('[data-podcast-ep]');$('jtMiniTitle').textContent=ep?.querySelector('h4, summary > span, .leading-snug')?.textContent?.trim()||'收盘播客';setPodcastPlayButton($('jtMiniPlay'),activeAudio.paused?'ready':'playing');$('jtMiniTime').textContent=`${fmt(activeAudio.currentTime)} / ${fmt(duration)}`;$('jtMiniSeek').value=Number.isFinite(duration)&&duration>0?Math.round(activeAudio.currentTime/duration*1000):0;const player=activeAudio.closest('.jt-rd-audio')||activeAudio.parentElement;const pr=player?.getBoundingClientRect();const playerVisible=Boolean(pr&&pr.height>0&&pr.top<window.innerHeight*.85&&pr.bottom>90&&player.getClientRects().length);mini.hidden=dismissed||playerVisible;body.classList.toggle('jt-has-mini',!mini.hidden);}
  document.addEventListener('play',e=>{const a=e.target;if(!(a instanceof HTMLAudioElement)||!a.closest('#jtRecap'))return;activeAudio=a;dismissed=false;document.querySelectorAll('#jtRecap audio').forEach(x=>{if(x!==a&&!x.paused)x.pause();});syncPodcastPlayer(a);syncMini();},true);
  for(const event of ['pause','ended','timeupdate'])document.addEventListener(event,e=>{const a=e.target;if(!(a instanceof HTMLAudioElement)||!a.closest('#jtRecap'))return;if(event!=='timeupdate')syncPodcastPlayer(a);if(a===activeAudio)syncMini();},true);
  $('jtMiniPlay').onclick=()=>{if(!activeAudio)return;if(activeAudio.paused)activeAudio.play().catch(()=>{});else activeAudio.pause();};
  $('jtMiniSeek').oninput=e=>{if(activeAudio&&Number.isFinite(activeAudio.duration))activeAudio.currentTime=Number(e.target.value)/1000*activeAudio.duration;};
  mini.querySelector('.jt-mini-close').onclick=()=>{dismissed=true;if(activeAudio&&!activeAudio.paused)activeAudio.pause();syncMini();};window.addEventListener('scroll',syncMini,{passive:true});let miniFrame=0;new MutationObserver(()=>{if(!miniFrame)miniFrame=requestAnimationFrame(()=>{miniFrame=0;syncMini();});}).observe(main,{attributes:true,attributeFilter:['class','hidden','open'],subtree:true});
  // Keep a stable visible anchor on layout-only changes; never restore a stale
  // scroll offset after a fetch or override explicit user scrolling/navigation.
  let readingAnchor=null,lastIntent=0,anchorFrame=0;
  function captureAnchor(){
    anchorFrame=0;
    const y=Math.min(window.innerHeight-1,Math.max(100,Math.round(window.innerHeight*.35)));
    const x=Math.round(Math.min(window.innerWidth-1,Math.max(0,main.getBoundingClientRect().left+main.clientWidth*.5)));
    const hit=document.elementFromPoint(x,y);
    const el=hit?.closest('#jtRecap p,#jtRecap .podcast-cap-line,#jtRecap summary,#jtRecap .jt-rd-episode-main,#jtWorkspace>section,#jtWorkspace>.jt-v4-zone');
    readingAnchor=el&&main.contains(el)?{el,top:el.getBoundingClientRect().top,scroll:window.scrollY}:null;
  }
  function queueAnchor(){if(!anchorFrame)anchorFrame=requestAnimationFrame(captureAnchor);}
  for(const type of ['wheel','touchstart','touchmove','pointerdown','keydown','hashchange','resize'])window.addEventListener(type,()=>{lastIntent=performance.now();queueAnchor();},{passive:true});
  window.addEventListener('scroll',queueAnchor,{passive:true});
  if('ResizeObserver' in window){
    const observer=new ResizeObserver(()=>{
      const a=readingAnchor;
      if(a&&a.el.isConnected&&performance.now()-lastIntent>250&&Math.abs(window.scrollY-a.scroll)<3){
        const delta=a.el.getBoundingClientRect().top-a.top;
        if(Math.abs(delta)>3)window.scrollBy({top:delta,behavior:'instant'});
      }
      captureAnchor();
    });
    for(const el of main.children)observer.observe(el);
  }
  queueAnchor();
  // Unified fold bar (Jen approved preview 2026-12-18): every fold entrance
  // gets the same left cyan anchor + right 展开详情/收起 pill. Only the
  // entrance shell changes; content and default states stay as they are.
  // Archive episode rows and research folds keep their own row layout
  // (research folds get the pill via CSS on their chevron slot).
  // Pill label per group (Jen 2026-12-19): 展开金油/收起金油 style, so the
  // pill names what it opens instead of a generic 展开详情 everywhere.
  const foldLabel=details=>{
    const byId={'jtb-etf-detail':'行业','jtb-history-detail':'参与度','jtRiskFactorDetails':'因子','jtRiskVooDetails':'指数','js-scanner':'扫描','js-options':'工作台','js-imbalance-detail':'共振','js-option-import':'导入'};
    if(byId[details.id])return byId[details.id];
    const byClass=[['jtll-liq-detail','流动性'],['jt-mag-original','行情'],['jt-rd-captions','字幕'],['jt-data-details','口径'],['jt-street-details','说明'],['jt-research-references','参考'],['jr-option-detail','期权'],['jr-fast-radar','快频'],['jr-option-import','导入'],['jtb-rules','口径'],['jt-risk-detail','风险'],['jr-fold','']];
    for(const [cls,label] of byClass)if(details.classList.contains(cls))return label;
    if(details.closest('.jti-panel'))return '规则';
    const t=(details.querySelector(':scope>summary')?.textContent||'');
    for(const [kw,label] of [['口径','口径'],['阶段','阶段'],['持续性','口径'],['规则','规则'],['档案','档案'],['研判','研判'],['研报','研报'],['扫描','扫描'],['工作台','工作台'],['导入','导入'],['异动','异动'],['快照','快照'],['细节','细节'],['行权价','行权价'],['缺口','缺口'],['雷达','雷达']])if(t.includes(kw))return label;
    return '详情';
  };
  const foldPillText=(open,label)=>open?'收起'+label+' ▴':'展开'+label+' ▾';
  const foldPill=(open,label)=>{const pill=document.createElement('span');pill.className='jt-fold-pill';pill.setAttribute('aria-hidden','true');pill.textContent=foldPillText(open,label);return pill;};
  function decorateFold(root){
    root.querySelectorAll('details>summary').forEach(summary=>{
      const details=summary.parentElement;
      if(details.matches('.jt-rd-fold,.jt-rd-past,.jt-inst-fold'))return;
      const label=foldLabel(details);
      summary.classList.add('jt-fold-summary');
      const existing=summary.querySelectorAll(':scope > .jt-fold-pill');existing.forEach((p,i)=>{if(i>0)p.remove();});
      let pill=existing[0];
      if(!pill){pill=foldPill(details.open,label);summary.append(pill);}
      pill.textContent=foldPillText(details.open,label);
      if(!details.dataset.jtFoldBound){details.dataset.jtFoldBound='1';details.addEventListener('toggle',()=>{pill.textContent=foldPillText(details.open,label);});}
    });
    root.querySelectorAll('[onclick*="toggleSection"],.jt-global-head,.jt-gold-head').forEach(head=>{
      const sec=head.closest('section');if(!sec)return;
      head.classList.add('jt-fold-head');
      const existingHead=head.querySelectorAll('.jt-fold-pill');existingHead.forEach((p,i)=>{if(i>0)p.remove();});
      let pill=existingHead[0];
      if(sec.id==='sec-global'){
        const grid=document.getElementById('jt-liquidity');
        if(!pill){pill=foldPill(true,'风险');head.append(pill);}
        sec.classList.remove('section-collapsed');
        const paint=()=>{const visible=!sec.classList.contains('section-collapsed')&&!grid.classList.contains('jt-global-folded');pill.textContent=foldPillText(visible,'风险');head.setAttribute('aria-expanded',String(visible));};
        if(!head.dataset.jtGlobalPaint){head.dataset.jtGlobalPaint='1';new MutationObserver(paint).observe(sec,{attributes:true,attributeFilter:['class']});new MutationObserver(paint).observe(grid,{attributes:true,attributeFilter:['class']});}
        paint();return;
      }
      const secLabel={'sec-crash-monitor':'风险','sec-treasury':'曲线','sec-macro-anchor':'政策','sec-aaii':'AAII','sec-mag7':'巨头','sec-linkage-risk':'联动','sec-podcast':'播客','sec-gold':'大宗与数字资产','sec-global-indices':'权益','sec-chart':'终端','sec-data-health':'状态'}[sec.id]||'详情';
      if(pill){const paintPill=()=>{pill.textContent=foldPillText(!sec.classList.contains('section-collapsed'),secLabel);head.setAttribute('aria-expanded',String(!sec.classList.contains('section-collapsed')));};paintPill();if(!head.dataset.jtPillPaint){head.dataset.jtPillPaint='1';new MutationObserver(paintPill).observe(sec,{attributes:true,attributeFilter:['class']});}return;}
      pill=foldPill(!sec.classList.contains('section-collapsed'),secLabel);head.append(pill);
      new MutationObserver(()=>{pill.textContent=foldPillText(!sec.classList.contains('section-collapsed'),secLabel);})
        .observe(sec,{attributes:true,attributeFilter:['class']});
    });
  }
  decorateFold(main);
  // .tip tooltip edge clamp: centered tooltip on edge cards overflowed the
  // viewport on mobile; shift it back inside on hover/focus/tap.
  document.addEventListener('pointerover',clampTip,{passive:true});
  document.addEventListener('focusin',clampTip);
  function clampTip(e){
    const tip=e.target.closest?.('.tip');if(!tip)return;
    const r=tip.getBoundingClientRect(),w=Math.min(240,window.innerWidth-32);
    let shift=0;const cx=r.left+r.width/2;
    if(cx-w/2<8)shift=8-(cx-w/2);
    else if(cx+w/2>window.innerWidth-8)shift=(window.innerWidth-8)-(cx+w/2);
    tip.style.setProperty('--tip-shift',shift+'px');
  }
  new MutationObserver(mutations=>{
    for(const m of mutations)for(const node of m.addedNodes)
      if(node.nodeType===1)decorateFold(node.matches?.('details')?node.parentElement||node:node);
  }).observe(main,{childList:true,subtree:true});
  updateHighlight();
  window.jtWorkspace={saveSections,renderMag};
  if(typeof mag7Companies!=='undefined'){renderMag(mag7Companies);refreshMag(true);setInterval(()=>refreshMag(false),60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshMag(false);});}
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./jt-sw.js?v=2',{updateViaCache:'none'}).then(r=>r.update()).catch(()=>{});
})();
