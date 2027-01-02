window.JTAuth.ready.then(()=>{
(function ui(){
 const $=x=>document.getElementById(x),root=$('jt-intelligence');if(!root)return;
 const esc=x=>String(x??'--').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const colors={ok:'#42dfc7',warn:'#fbbf24',bad:'#fb7185',unknown:'#8ba1b6'};
 let state={},busy=false,checkedAt=null,failedSources=[],cloudOptions=null;
 const fmt=(t,tz='Asia/Shanghai')=>{if(!Number.isFinite(t))return '--';const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date(t*1000)).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;};
 const parse=t=>{if(typeof t!=='string')return NaN;const bj=t.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})(?::(\d{2}))? 北京时间$/);return bj?Date.parse(`${bj[1]}T${bj[2]}:${bj[3]||'00'}+08:00`):Date.parse(t);};
 const fullStamp=d=>d&&Object.prototype.hasOwnProperty.call(d,'fullUpdatedAt')?d.fullUpdatedAt:d?.updatedAt;
 const age=t=>Number.isFinite(t)?Math.max(0,(Date.now()-t)/60000):Infinity;
 const elapsed=m=>!Number.isFinite(m)?'未知':m<60?`${Math.floor(m)} 分钟`:m<1440?`${Math.floor(m/60)} 小时`:`${Math.floor(m/1440)} 天`;
 const day=(tz,ms=Date.now())=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
 const local=(tz)=>new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date());
 function session(k,tz){
   const c=state.intel?.calendars?.[k],today=day(tz),now=Date.now()/1000;
   if(!c||c.through<today||!Array.isArray(c.sessions))return {label:'日历待更新',tone:'unknown',detail:'不推测节假日与开收盘',open:false};
   const s=c.sessions.find(x=>x.date===today),next=c.sessions.find(x=>x.open>now);
   const cd=t=>{const n=Math.max(0,Math.floor(t-now));return `${Math.floor(n/3600)}h ${String(Math.floor(n%3600/60)).padStart(2,'0')}m ${String(n%60).padStart(2,'0')}s`};
   if(s&&now>=s.open&&now<s.close){if(s.breakStart&&s.breakEnd&&now>=s.breakStart&&now<s.breakEnd)return {label:'午间休市',tone:'warn',detail:`距开盘 ${cd(s.breakEnd)}`,open:false};return {label:'交易中',tone:'ok',detail:`距收盘 ${cd(s.close)}`,open:true};}
   if(s&&k==='XNYS'&&now<s.open&&local(tz)>='04:00:00')return {label:'常规盘前',tone:'warn',detail:`距开盘 ${cd(s.open)}`,open:false};
   if(s&&k==='XNYS'&&now>=s.close&&local(tz)<'20:00:00')return {label:'常规盘后',tone:'warn',detail:next?`下次开盘 ${cd(next.open)}`:'下次开盘待确认',open:false};
   return {label:s?'休市':'非交易日',tone:'unknown',detail:next?`距开盘 ${cd(next.open)}`:'下次开盘待确认',open:false};
 }
 function clock(){const sessions=[['美股 / NYSE','XNYS','America/New_York'],['港股 / HKEX','XHKG','Asia/Hong_Kong'],['A股 / SSE','XSHG','Asia/Shanghai']];$('jti-session').innerHTML=sessions.map(([name,k,tz])=>{const x=session(k,tz);return `<div class="jti-session"><b>${name}</b><strong>${local(tz)}</strong><small style="color:${colors[x.tone]}">● ${x.label}</small><small>${x.detail}</small></div>`}).join('');}
 const row=(name,detail,status,tone)=>`<div class="jti-row" style="--jti-tone:${colors[tone]}"><i class="jti-dot"></i><div><b>${esc(name)}</b><small>${esc(detail)}</small></div><span>${esc(status)}</span></div>`;
 function intelState(){
   const d=state.intel,open=session('XNYS','America/New_York').open;
   const sessions=state.intel?.calendars?.XNYS?.sessions||[];
   const validCalendar=d?.calendars?.XNYS?.through>=day('America/New_York');
   const completed=validCalendar?sessions.filter(x=>x.close+2700<=Date.now()/1000).sort((a,b)=>b.close-a.close)[0]:null;
   const expected=open?day('America/New_York'):completed?.date;
   const current=!!(d?.regime?.asOf&&expected&&d.regime.asOf>=expected);
   const stale=!d||!current||(open&&age(parse(fullStamp(d)))>180);
   return {open,expected,current,stale};
 }
 function health(){
   const x=state,open=session('XNYS','America/New_York').open,rows=[];
   const add=(name,obj,stamp,limit,detail)=>{const a=age(stamp);rows.push({name,detail:obj?`${detail} · 更新 ${elapsed(a)} 前`:'请求失败或无数据',tone:!obj?'bad':!Number.isFinite(a)?'unknown':a>limit?'warn':'ok',status:!obj?'不可用':!Number.isFinite(a)?'时间未知':a>limit?'滞后':'可用'});};
   const quotes=Object.values(x.mag?.quotes||{}).filter(q=>Number.isFinite(q.price)&&q.price>0&&Number.isFinite(q.quoteTs)&&q.quoteTs>0);
   const fresh=quotes.filter(q=>age(q.quoteTs*1000)<=90).length;
   const w52=Object.values(x.mag?.quotes||{}).filter(q=>Number.isFinite(q.week52Position)).length;
   rows.push({name:'MAG7 行情',detail:`${quotes.length}/7 有效 · ${fresh}/7 近90分钟 · 52周仪表 ${w52}/7${w52<7?'（缺失显示 --）':''} · 快照 ${elapsed(age(parse(x.mag?.updatedAt)))} 前`,tone:!quotes.length?'bad':open&&fresh<7?'warn':quotes.length<7||w52<7||!window.jtDataCalendar?.expectedDay||quotes.some(q=>day('America/New_York',q.quoteTs*1000)<window.jtDataCalendar.expectedDay)?'warn':open?'ok':'unknown',status:!quotes.length?'缺失':open&&fresh<7?'报价滞后':quotes.length<7?'部分可用':w52<7?'52周仪表缺失':!window.jtDataCalendar?.expectedDay||quotes.some(q=>day('America/New_York',q.quoteTs*1000)<window.jtDataCalendar.expectedDay)?'数据滞后/待确认':open?'可用':'休市 / 非盘中'});
   const completed=(x.intel?.calendars?.XNYS?.sessions||[]).filter(s=>s.close+2700<=Date.now()/1000).sort((a,b)=>b.close-a.close)[0]?.date;
   const cmDate=x.cm?.marketDate,cmLag=!window.jtDataCalendar?.expectedDay||!cmDate||cmDate!==window.jtDataCalendar.expectedDay;
   const factorDate=id=>{const f=(x.cm?.factors||[]).find(f=>f.id===id);const m=String(f?.dataState||'').match(/\d{4}-\d{2}-\d{2}/);return m?m[0]:'--';};
   const dueSessions=(x.intel?.calendars?.XNYS?.sessions||[]).filter(s=>s.close+2700<=Date.now()/1000).sort((a,b)=>b.close-a.close);
   const prevSession=dueSessions[1]?.date;
   const riskIncomplete=x.cm&&(x.cm.voo?.has200Dma!==true||!Number.isFinite(x.cm.weightCoverage)||x.cm.weightCoverage<100||(x.cm.factors||[]).some(f=>!Number.isFinite(f.score)));
   const dailyLag=['credit','fg'].some(id=>prevSession&&factorDate(id)!=='--'&&factorDate(id)<prevSession);
   rows.push({name:'六因子风险模型',detail:`行情日 ${cmDate||'--'}${completed?' · 应到 '+completed:''} · 输入 巴菲特 ${factorDate('buffett')}（季频GDP）· CAPE ${factorDate('cape')}（月频）· HY利差 ${factorDate('credit')} · VIX ${factorDate('fg')}${prevSession?'（FRED日频应到 '+prevSession+'）':''} · 采集 ${elapsed(age(parse(x.cm?.updatedAt)))} 前`,tone:!x.cm?'bad':riskIncomplete||cmLag||dailyLag?'warn':age(parse(x.cm?.updatedAt))>300?'warn':'ok',status:!x.cm?'不可用':riskIncomplete?'因子缺失 / 待验证':cmLag?'数据滞后':dailyLag?'输入滞后':age(parse(x.cm?.updatedAt))>300?'采集滞后':'可用'});
   const stDate=x.structure?.updated,stLag=!!(stDate&&completed&&stDate<completed)||x.structure?.status==='lagging',stAge=age(parse(x.structure?.checkedAt||x.structure?.updated));
   rows.push({name:'市场结构',detail:`数据日 ${stDate||'--'}${completed?' · 应到 '+completed:''} · 检查 ${elapsed(stAge)} 前`,tone:!x.structure?'bad':stLag?'warn':stAge>5*1440?'warn':'ok',status:!x.structure?'不可用':stLag?'数据滞后':stAge>5*1440?'检查滞后':'可用'});
   add('事件与新闻',x.events,parse(x.events?.updatedAt),300,'后台快照');
   const is=intelState(),ia=age(parse(fullStamp(x.intel)));rows.push({name:'情报采集任务',detail:x.intel?`行情更新状态 · 更新 ${elapsed(ia)} 前`:'请求失败或无数据',tone:!x.intel?'bad':is.stale?'warn':is.open?'ok':'unknown',status:!x.intel?'不可用':is.stale?'滞后':is.open?'可用':'休市保留'});
   const real=x.intel?.metrics?.real;rows.push({name:'实际利率（TIPS）',detail:`10年期TIPS实际收益率 DFII10 · ${real?.asOf||'--'} · ${Number.isFinite(real?.value)?real.value+'%':'--'} · 与宏观卡隐含口径（名义10Y−核心PCE同比）不同`,tone:real?.valid&&prevSession&&real.asOf>=prevSession?'ok':real?'warn':'unknown',status:real?.valid&&prevSession&&real.asOf>=prevSession?'有效':real?'过期/缺失':'待检查'});
   rows.push({name:'交易日历',detail:'NYSE / HKEX / SSE · 节假日与午休',tone:['XNYS','XHKG','XSHG'].every(k=>x.intel?.calendars?.[k]?.through>=day(k==='XNYS'?'America/New_York':'Asia/Shanghai'))?'ok':'warn',status:['XNYS','XHKG','XSHG'].every(k=>x.intel?.calendars?.[k]?.through>=day(k==='XNYS'?'America/New_York':'Asia/Shanghai'))?'可用':'待更新'});
   const okCount=rows.filter(r=>r.tone==='ok').length,closedCount=rows.filter(r=>r.tone==='unknown'&&/休市/.test(r.status)).length;
   $('jti-health').innerHTML=rows.map(r=>row(r.name,r.detail,r.status,r.tone)).join('');$('jti-health-count').textContent= `关键检查 ${okCount+closedCount}/${rows.length} 可用${closedCount?'（含休市保留 '+closedCount+'）':''}`;
   const chip=$('jti-header-chip');if(chip)chip.textContent=`数据 ${okCount+closedCount}/${rows.length}`;
 }
 function pipeline(){
   const host=$('jt-pipeline-health');if(!host)return;
   const opt=$('jt-options-health');
   if(opt){
     const p=state.site?.options;
     const cloud=window.JTAuth.active();
     const o=cloudOptions;
     const stateLabel=!cloud?'':!o?'等待状态':({ok:'接口可用',empty:'本次无合约',error:'接口异常',never:'本实例尚无记录',not_configured:'未配置'}[o.state]||'状态待确认');
     const status=cloud?'授权工作台 · Alpaca indicative · '+stateLabel:p?.delivery==='local_only'?'未登录 · 授权后查看':'状态待确认';
     const quoteAge=o?.quoteAt?age(parse(o.quoteAt)):null;
     const cloudCells=[['结论',o?.lastSymbol?o.lastSymbol+' · '+(o.lastCount??'--')+' 合约':'--'],
       ['采集时间',o?.lastAsOf?fmt(parse(o.lastAsOf)/1000)+' 北京':'--'],
       ['报价年龄',Number.isFinite(quoteAge)?elapsed(quoteAge):'--'],
       ['抽样',o?(o.truncated?'部分抽样（已截断）':'部分抽样'):'--'],
       ['行情口径','indicative · 非 OPRA'],['量 / OI',o?('延迟口径'+(o.oiDate?' · OI '+o.oiDate:'')+(o.anomalyCount!=null?' · 异动 '+o.anomalyCount:'')+' · 成交延迟约15分钟'):'延迟口径']];
     opt.innerHTML='<div class="jti-sub"><b>期权研究数据</b><span>'+esc(status)+'</span></div><div class="jt-v5-option-health">'+(cloud?cloudCells:[['数据模式',p?.delivery==='local_only'?'需授权登录':'待确认'],['自动更新',p?.delivery==='local_only'?'登录后按需':'待确认'],['IV / OI / 累计量','以实际导入字段为准']]).map(([k,v])=>'<div><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div><p class="jti-footer">'+(cloud?'授权期权仅供获授权用户研究观察；成交延迟约15分钟，OI 为日终口径，采集时间不等于报价时间；量/OI 只观察参与度，不推断方向。状态为 Worker 实例内存记录，重启后重新累计；最近错误 '+(o?.lastError||'无')+'。':'登录授权后可在本网站按需查看期权行情；未登录不读取私有接口。本地导入仅在当前浏览器使用。')+'</p>';
   }
   const local=window.jtPrivateHealth||null;
   if(opt&&local){
     const rows=Array.isArray(local.rows)?local.rows:[],n=rows.filter(x=>x.available).length;
     const syncLabel=({checked:'已检查 · 不代表所有源已更新',partial_or_failed:'部分失败 · 保留旧数据',not_checked:'等待检查',disabled:'未启用'})[local.publicSync]||'待确认';
     opt.innerHTML+='<div class="jti-sub"><b>私人工作台 · 本机运行</b><span>'+esc(local.service||'待检查')+'</span></div><div class="jt-v5-option-health">'+[['私人服务',local.connected?'连接成功':'连接中断'],['已加载标的',n+'/'+rows.length],['公开行情同步',syncLabel],['最近同步检查',local.publicChecked?fmt(parse(local.publicChecked)/1000)+' 北京时间':'--']].map(([k,v])=>'<div><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div><table><thead><tr><th>标的</th><th>快照时间（北京）</th><th>距当前</th></tr></thead><tbody>'+rows.map(x=>{const a=age(parse(x.asOf));return '<tr><td>'+esc(x.symbol)+'</td><td>'+esc(x.asOf?fmt(parse(x.asOf)/1000):'--')+'</td><td>'+esc(Number.isFinite(a)?Math.max(0,Math.floor(a))+' 分钟':'无快照')+'</td></tr>'}).join('')+'</tbody></table><p class="jti-footer">仅本机显示，采集时间不等于交易时间；休市保留旧快照，不标记为实时。</p>';
   }
   const list=state.site?.rows||[],chip=$('jti-header-chip');
   if(!list.length){if(chip)chip.textContent='数据 待核验';host.textContent='等待首次公开数据健康清单。';return}
   const completedSession=(state.intel?.calendars?.XNYS?.sessions||[]).filter(s=>s.close+2700<=Date.now()/1000).sort((a,b)=>b.close-a.close)[0];
   const completed=completedSession?.date;
   const open=session('XNYS','America/New_York').open;
   const cadence={hourly:'交易日每小时', '2hour':'交易日约2小时','4hour':'约4小时',daily:'交易日每日',weekly:'每周',manual:'事件驱动 / 手工',monthly:'月度'};
   const modeLabel={realtime:'实时',delayed:'延迟快照',daily:'日线',unavailable:'不可用'};
   const statusLabel={ok:'数据可用',not_yet_due:'本期未到',stale:'数据滞后',missing:'缺数据',partial:'部分覆盖',failed:'任务失败',unknown:'待确认'};
   const statusTone={ok:'ok',not_yet_due:'unknown',stale:'warn',missing:'bad',partial:'warn',failed:'bad',unknown:'unknown'};
   const reasonLabel={current:'数据时间为当前期',not_yet_due:'应到期数据已到，下一期未到更新时点',market_closed:'休市，保留最近交易时段数据',monthly_period:'月度周期内，下一期尚未到更新时点',pce_stale:'核心PCE月频数据早于应发布月份',dgs10_stale:'名义10Y日频数据早于应到日（FRED次一工作日发布）',component_missing:'宏观分项缺数据日期',rss_failed:'RSS所有新闻源抓取失败且无可用旧闻，管线异常',rss_empty:'RSS源正常，本轮无符合条件新闻',rss_stale_fallback:'RSS本轮无新结果，显示时效窗内旧闻',rss_partial:'RSS部分新闻源抓取失败',monthly_due_window:'月度数据接近应更新窗口',weekly_period:'每周周期内',lagging_leg:'部分腿滞后于应到交易日（见滞后腿）',week52_missing:'52周仪表缺失（显示 --）',component_stale:'输入级数据滞后于应到日',manual_cadence:'手工/事件更新，无承诺周期',stale_data_date:'数据日早于应到日',stale_data_time:'数据时间超过周期上限',stale_fetch:'采集时间超过周期上限',data_time_missing:'无数据时间，仅有采集时间，不能确认新鲜',data_date_missing:'无数据日期',expected_date_unknown:'应到日未知（日历待更新）',partial_coverage:'覆盖不完整',workflow_failed:'最近后台任务失败（与数据新鲜度分开判断）',workflow_running:'后台任务排队/运行中',workflow_cancelled:'最近后台任务已取消',missing:'文件缺失或无可用数据',source_unavailable:'来源标记不可用',future_timestamp:'时间戳在未来，待核验'};
   const taskLabel={success:'成功',failure:'失败',timed_out:'超时',cancelled:'已取消',skipped:'已跳过',neutral:'中性',action_required:'需处理',stale:'已过期',running:'排队/运行',unknown:'未取得',not_applicable:'无自动任务'};
   // Freshness is re-judged in the browser from dataDate/dataTime vs the
   // expected period. A green workflow or a fresh fetch never upgrades old
   // data, and a manifest generated earlier can only get staler, not fresher.
   function assessment(r){
     const issues=new Set(Array.isArray(r.issues)?r.issues:[]);
     let status=r.status||null,reason=r.statusReason||null;
     const limit=r.cadence==='hourly'?90:r.cadence==='2hour'?180:r.cadence==='4hour'?300:Infinity;
     // Session expected date applies to daily rows and daily-mode intraday
     // rows (six-factor/radar), not to weekly/monthly period rows.
     const expected=r.expectedDate||((r.cadence==='daily'||(r.mode==='daily'&&Number.isFinite(limit)))?completed:null);
     const worsen=(st,rs)=>{issues.add(rs);const rank={missing:6,stale:5,partial:4,failed:3,unknown:2,not_yet_due:1,ok:0};if(!status||rank[st]>rank[status]){status=st;reason=rs;}};
     if(!r.available||r.mode==='unavailable')worsen('missing',r.mode==='unavailable'?'source_unavailable':'missing');
     if(r.coverage&&r.coverage[0]<r.coverage[1])worsen('partial','partial_coverage');
     if(r.laggingLegDates&&Object.keys(r.laggingLegDates).length)worsen('partial','lagging_leg');
     if(r.week52Coverage&&r.week52Coverage[0]<r.week52Coverage[1])worsen('partial','week52_missing');
     if(r.dataDate&&expected&&r.dataDate<expected)worsen('stale','stale_data_date');
     const basis=r.dataTime||r.fetchedAt||r.sourceTime;
     // Daily-mode rows (six-factor) describe a completed session: closed
     // market + due session present must not stale on fetch age alone.
     // Rows with only a dataTime (market quotes/MAG7/intelligence) count as
     // from the last session when it falls within one limit before that
     // session's close, mirroring the backend; requiring a dataDate here
     // re-staled them in the browser every night.
     const fromLastSession=(r.dataDate&&completed&&r.dataDate>=completed)||(r.dataTime&&completedSession&&parse(r.dataTime)>=completedSession.close*1000-limit*60000);
     if(Number.isFinite(limit)&&basis&&age(parse(basis))>limit&&!(!open&&fromLastSession&&(r.cadence!=='4hour'||r.mode==='daily')))worsen('stale',r.dataTime?'stale_data_time':'stale_fetch');
     // Month-precision dates describe the whole month: age from month end.
     const periodEnd=r.dataDate&&r.dataDate.length===7?Date.UTC(+r.dataDate.slice(0,4),+r.dataDate.slice(5,7),0):parse(r.dataDate);
     if(Array.isArray(r.components)&&r.components.length){for(const c of r.components){if(c.dataDate&&c.expectedDate&&c.dataDate<c.expectedDate)worsen('stale',/PCEPILFE/.test(c.series||'')?'pce_stale':c.series==='FRED DGS10'?'dgs10_stale':'component_stale');else if(!c.dataDate)worsen('unknown','component_missing');}}
     else if(r.cadence==='monthly'&&r.dataDate&&(Date.now()-periodEnd)>45*86400000)worsen('stale','stale_data_date');
     if(r.cadence==='weekly'&&r.dataDate&&age(parse(r.dataDate))>10*1440)worsen('stale','stale_data_date');
     const wf=r.workflowStatus||(r.task?(r.task.conclusion||'running'):null);
     if(['failure','timed_out','action_required'].includes(wf))worsen('failed','workflow_failed');
     if(!status){ // legacy manifest without backend status: derive, same precedence
       if(r.cadence==='manual')status='unknown',reason='manual_cadence';
       else if(r.cadence==='monthly')status='not_yet_due',reason='monthly_period';
       else if(r.cadence==='weekly')status='not_yet_due',reason='weekly_period';
       else if((r.cadence==='daily'||r.mode==='daily')&&r.dataDate&&expected&&r.dataDate>=expected)status='not_yet_due',reason='not_yet_due';
       else if(r.cadence!=='4hour'&&!open&&Number.isFinite(limit))status='not_yet_due',reason='market_closed';
       else if(Number.isFinite(limit)&&!r.dataTime)status='unknown',reason='data_time_missing';
       else status='ok',reason='current';
     }
     return {status,reason,issues:[...issues],expected,wf};
   }
   const assessed=list.map(r=>[r,assessment(r)]);
   const counts={};assessed.forEach(([,a])=>counts[a.status]=(counts[a.status]||0)+1);
   const summary=Object.keys(statusLabel).filter(k=>counts[k]).map(k=>statusLabel[k]+' '+counts[k]).join(' · ');
   const healthy=(counts.ok||0)+(counts.not_yet_due||0);
   if(chip){chip.textContent='数据 '+healthy+'/'+list.length;chip.title=summary+'；含未到期数据';chip.setAttribute?.('aria-label','公开数据：'+summary);chip.href='#jt-pipeline-health';}
   const manifestAt=state.site.generatedAt,manifestAge=age(parse(manifestAt));
   const stamp=v=>v?(v.length>10?fmt(parse(v)/1000)+' 北京时间':v):'--';
   host.innerHTML='<div class="jti-sub"><b>公开快照 / 后台任务</b><span>'+list.length+' 个模块 · '+esc(summary)+'</span></div>'
     +'<p class="jti-footer">健康清单生成于 '+esc(stamp(manifestAt))+(Number.isFinite(manifestAge)?'（'+esc(elapsed(manifestAge))+' 前）':'')+'；浏览器按数据日/数据时间与应到日独立复核，任务状态截至清单生成时。任务成功不等于数据新鲜，采集时间不等于数据时间。'+(state.site.workflowMetadataAvailable?'':' 后台任务状态暂不可用。')+'</p>'
     +'<table><thead><tr><th>模块 / 来源 / 模式</th><th>数据日 / 数据时间</th><th>应到 / 周期</th><th>采集 / 生成</th><th>后台任务</th><th>数据状态</th></tr></thead><tbody>'
     +assessed.map(([r,a])=>'<tr><td><b>'+esc(r.name)+'</b><small>'+esc(r.source||'来源未标注')+' · '+esc(modeLabel[r.mode]||'模式未标注')+'</small></td>'
       +'<td>'+esc(r.dataDate||'--')+'<small>'+esc(r.dataTime?stamp(r.dataTime):r.mode==='daily'&&r.dataDate?'日线口径 · 无日内数据时间':'数据时间未提供')+(r.laggingLegDates?' · 滞后腿 '+esc(Object.entries(r.laggingLegDates).map(([k,v])=>k+' '+v).join(' / '))+(r.laggingExpectedDate?'（应到 '+esc(r.laggingExpectedDate)+'）':''):r.laggingAssets?.length?' · 滞后腿 '+esc(r.laggingAssets.join('/')):'')+'</small>'+(Array.isArray(r.components)?r.components.map(c=>'<small>'+esc(c.label)+' '+esc(c.series)+' · 数据 '+esc(c.dataDate||'--')+' · 应到 '+esc(c.expectedDate||'--')+' · '+esc({current:'本期已到',stale:'滞后',missing:'缺失',unknown:'待确认'}[c.status]||c.status||'')+'</small>').join(''):'')+(r.rssStatus?'<small>RSS状态 '+esc({ok:'正常',partial:'部分源失败',empty:'源正常·本轮无新闻',failed:'管线异常·全源失败',stale_fallback:'无新结果·显示旧闻'}[r.rssStatus]||r.rssStatus)+'</small>':'')+'</td>'
       +'<td>'+esc(a.expected||'见应到口径')+'<small>'+esc(r.expectedLabel||(Array.isArray(r.components)&&r.components.length?(r.id==='macro'?'核心PCE月频 / DGS10日频':'输入级日期见左列'):cadence[r.cadence]||'--'))+' · 周期 '+esc(cadence[r.cadence]||'--')+(r.nextDueAt?' · 下期应到 '+stamp(r.nextDueAt):'')+'</small></td>'
       +'<td>'+esc(stamp(r.fetchedAt||r.sourceTime))+'<small>生成 '+esc(stamp(r.generatedAt))+'</small></td>'
       +'<td>'+esc(taskLabel[a.wf]||a.wf||'未取得')+'<small>'+esc(r.task?.updatedAt?stamp(r.task.updatedAt):'--')+'</small></td>'
       +'<td style="color:'+colors[statusTone[a.status]]+'"><b>'+esc(statusLabel[a.status]||a.status)+'</b>'+(r.coverage?'<small>覆盖 '+esc(r.coverage.join('/'))+'</small>':'')+(r.week52Coverage?'<small>52周仪表覆盖 '+esc(r.week52Coverage.join('/'))+'</small>':'')+'<small>'+esc(reasonLabel[a.reason]||a.reason||'')+'</small>'
       +(a.issues.filter(i=>i!==a.reason).length?'<small>'+esc(a.issues.filter(i=>i!==a.reason).map(i=>reasonLabel[i]||i).join('；'))+'</small>':'')+'</td></tr>').join('')
     +'</tbody></table><p class="jti-footer">状态口径：数据可用=当前期数据已到；本期未到=应到期已到、下一期未到更新时点（休市/日线/月度）；数据滞后=数据日早于应到日或数据时间超过周期上限；部分覆盖、任务失败、缺数据分别标注，互不遮蔽。缺失显示 --，不以旧数冒充新数。</p>'
     +(state.site.workflowStats?'<p class="jti-footer">最近样本 '+esc(state.site.workflowStats.observedRuns)+' 次完成任务 · 累计墙钟 '+esc(state.site.workflowStats.elapsedMinutes)+' 分钟；不是计费额度。</p>':'');
 }
 window.addEventListener('jt:private-health',pipeline);
 window.addEventListener('jt:options-health',e=>{const d=e.detail||{};
   cloudOptions={state:d.state,lastSymbol:d.symbol,lastCount:d.count,lastAsOf:d.asOf,lastQuoteAt:d.quoteAt,quoteAt:d.quoteAt,truncated:d.truncated,lastError:d.error};
   pipeline();});
 async function refreshCloudOptions(){
   if(!window.JTAuth.active())return;
   try{const r=await window.JTAuth.fetch('/_private/status',{credentials:'same-origin',cache:'no-store'});
     if(!r.ok)throw Error('status');const v=await r.json(),o=v?.options;
     if(o)cloudOptions={...o,quoteAt:o.lastQuoteAt};
   }catch{if(!cloudOptions)cloudOptions={state:'error',lastError:'status_unavailable'}}
 }
 function render(){
   const cal=state.intel?.calendars?.XNYS, sessions=cal?.sessions||[];
   const completed=sessions.filter(s=>s.close+2700<=Date.now()/1000).sort((a,b)=>b.close-a.close);
   const expectedDay=cal?.through>=day('America/New_York')?completed[0]?.date:null;
   window.jtDataCalendar={expectedDay:expectedDay||null,fredDay:expectedDay?completed[1]?.date||null:null};
   if(typeof window.dispatchEvent==='function'&&typeof CustomEvent==='function') window.dispatchEvent(new CustomEvent('jt:calendar-ready'));
   const d=state.intel,is=intelState(),stale=is.stale;
   const rules=Array.isArray(d?.rules)?d.rules:[];
   const rulesText=rules.map(r=>{let m=d.metrics?.[r.id];const s=d.states?.[r.id];if(r.id==='score'&&Number.isFinite(state.cm?.compositeScore)){m={...m,value:state.cm.compositeScore,asOf:state.cm.marketDate||m?.asOf,valid:state.cm.weightCoverage>=100&&(state.cm.factors||[]).every(f=>Number.isFinite(f.score))};}unknown=stale||!m?.valid||!s||s.status==='unknown';const value=Number.isFinite(m?.value)?`${m.value}${r.unit}`:'--';return row(`P${r.priority} · ${r.label}`,`${value} · ${m?.asOf||'--'} · ${r.direction==='above'?'≥':'≤'}${r.trigger}${r.unit}`,unknown?'待确认':s.active?'已触发':'正常',unknown?'unknown':s.active?(r.priority===1?'bad':'warn'):'ok');});
   $('jti-alerts').innerHTML=rulesText.join('')||'<div class="jti-loading">等待首次后台预警计算。</div>';
   $('jti-count').textContent=stale?'待确认':`${rules.filter(r=>d.states?.[r.id]?.status==='active').length} 项触发`;
   $('jti-history').innerHTML=rules.map(r=>`<p>${esc(r.label)}：触发 ${r.direction==='above'?'≥':'≤'}${r.trigger}${esc(r.unit)}，恢复 ${r.direction==='above'?'≤':'≥'}${r.recover}${esc(r.unit)}</p>`).join('')+'<p>初次有效状态静默；P1/P2 变化通知飞书，P3 仅面板。缺失数据不触发、不恢复。</p>'+((d?.history||[]).slice(-8).reverse().map(r=>`<p>${esc(fmt(Date.parse(r.at)/1000))} · ${esc(r.label)} · ${r.state==='trigger'?'触发':'恢复'} · ${esc(r.value)}${esc(r.unit)}</p>`).join(''));
   const a=d?.assets||{},names={VOO:'美股 VOO',TLT:'长债 TLT',GLD:'黄金 GLD',USO:'原油 USO',UUP:'美元 UUP',BTC:'BTC 24h'};
   $('jti-regime').innerHTML=`<div class="jti-regime-title">${esc(stale?'状态待更新':d?.regime?.label||'数据不足')}</div><div class="jti-footer">${esc(stale?'情报快照超过180分钟或缺失，不展示有效判定':(d?.regime?.reason||'等待同日 ETF 行情')+(is.open?'':' · 休市保留最近交易时段判定'))} · ${esc(d?.regime?.asOf||'--')}</div><div class="jti-assets">${Object.entries(names).map(([k,n])=>{const q=a[k],v=q?.changePct,valid=Number.isFinite(v);return `<div class="jti-asset" style="--jti-tone:${!valid?colors.unknown:v>=0?colors.ok:colors.bad}"><b>${n}</b><strong>${valid?(v>=0?'+':'')+v.toFixed(2)+'%':'--'}</strong><small>${esc(fmt(q?.quoteTs))}</small></div>`}).join('')}</div>`;
   $('jti-status').innerHTML=`完整采集 ${esc(fullStamp(d)?fmt(parse(fullStamp(d))/1000):'未生成')} 北京时间 · 浏览器检查 ${esc(checkedAt?fmt(checkedAt/1000):'待检查')} · ${stale?'后台快照滞后，手动刷新不能代替采集':is.open?'后台快照可用':'休市保留最近交易时段快照'}${failedSources.length?' · 请求异常（保留旧快照）：'+esc(failedSources.join(' / ')):''}<br>ETF 涨跌非资金净流入 · 盘前/盘后为常规时段提示`;
   clock();health();pipeline();
 }
 const paths={intel:'data/intelligence.json',mag:'data/mag7.json',cm:'crash_monitor.json',structure:'data/structure.json',events:'events.json',site:'data/site_health.json'};
 const snapshotTime=d=>{if(d?.schema===1&&Array.isArray(d.rows))return Math.max(-Infinity,...[parse(d.generatedAt),...d.rows.map(r=>parse(r.sourceTime))].filter(Number.isFinite));const t=parse(d?.updatedAt||d?.updated||d?.marketDate);return Number.isFinite(t)?t:-Infinity;};
 async function get(path){
   const token=Math.floor(Date.now()/60000);
   const read=async url=>{
     const c=new AbortController(),t=setTimeout(()=>c.abort(),7000);
     try{const r=await fetch(url+'?jt='+token,{cache:'no-store',signal:c.signal});if(!r.ok)return null;const d=await r.json();return d&&typeof d==='object'&&!Array.isArray(d)?d:null;}catch(e){return null;}finally{clearTimeout(t);}
   };
   const local=await read('./'+path);
   return local||await read('https://raw.githubusercontent.com/Jamesindex/Jamesindex.github.io/main/'+path);
 }
 async function refresh(){
   if(busy)return;
   busy=true;const button=$('jti-refresh');button.disabled=true;button.textContent='检查中…';
   try{
     const results=await Promise.all(Object.entries(paths).map(async ([k,p])=>[k,await get(p)]));
     failedSources=[];const names={intel:'情报',mag:'MAG7',cm:'风险模型',structure:'市场结构',events:'新闻',site:'全站健康清单'};
     for(const [k,d] of results){if(!d){failedSources.push(names[k]);continue;}if(!state[k]||snapshotTime(d)>=snapshotTime(state[k]))state[k]=d;}
     await refreshCloudOptions();checkedAt=Date.now();render();
   }catch(e){$('jti-status').textContent='市场状态暂不可用，请稍后刷新。';console.error('[JAMES Intelligence]',e);}
   finally{busy=false;button.disabled=false;button.textContent='↻ 更新状态';}
 }
 const h=document.querySelector('header>div>div:last-child');if(h){const chip=document.createElement('a');chip.id='jti-header-chip';chip.href='#jt-data-health';chip.className='jti-status-chip';chip.textContent='数据 --';h.prepend(chip);}
 $('jti-refresh').onclick=refresh;const hb=$('jt-health-refresh');if(hb)hb.onclick=refresh;
 // The clock is independent of the network, quote retrieval and alert rendering.
 setInterval(()=>{if(!document.hidden)clock();},1000);clock();
 refresh();setInterval(()=>{if(!document.hidden)refresh();},300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){clock();refresh();}});
})();

});
