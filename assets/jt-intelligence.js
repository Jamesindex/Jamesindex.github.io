(function ui(){
 const $=x=>document.getElementById(x),root=$('jt-intelligence');if(!root)return;
 const esc=x=>String(x??'--').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const colors={ok:'#42dfc7',warn:'#fbbf24',bad:'#fb7185',unknown:'#8ba1b6'};
 let state={},busy=false,checkedAt=null,failedSources=[];
 const fmt=(t,tz='Asia/Shanghai')=>Number.isFinite(t)?new Intl.DateTimeFormat('zh-CN',{timeZone:tz,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t*1000)):'--';
 const parse=t=>{if(typeof t!=='string')return NaN;const bj=t.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})(?::(\d{2}))? 北京时间$/);return bj?Date.parse(`${bj[1]}T${bj[2]}:${bj[3]||'00'}+08:00`):Date.parse(t);};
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
 function health(){
   const x=state,open=session('XNYS','America/New_York').open,rows=[];
   const add=(name,obj,stamp,limit,detail)=>{const a=age(stamp);rows.push({name,detail:obj?`${detail} · 更新 ${elapsed(a)} 前`:'请求失败或无数据',tone:!obj?'bad':!Number.isFinite(a)?'unknown':a>limit?'warn':'ok',status:!obj?'不可用':!Number.isFinite(a)?'时间未知':a>limit?'滞后':'可用'});};
   const quotes=Object.values(x.mag?.quotes||{}).filter(q=>Number.isFinite(q.price)&&q.price>0&&Number.isFinite(q.quoteTs)&&q.quoteTs>0);
   const fresh=quotes.filter(q=>age(q.quoteTs*1000)<=90).length;
   rows.push({name:'MAG7 行情',detail:`${quotes.length}/7 有效 · ${fresh}/7 近90分钟 · 快照 ${elapsed(age(parse(x.mag?.updatedAt)))} 前`,tone:!quotes.length?'bad':open&&fresh<7?'warn':quotes.length<7?'warn':open?'ok':'unknown',status:!quotes.length?'缺失':open&&fresh<7?'报价滞后':quotes.length<7?'部分可用':open?'可用':'休市 / 非盘中'});
   add('六因子风险模型',x.cm,parse(x.cm?.updatedAt),300,`行情日 ${x.cm?.marketDate||'--'}`);
   add('市场结构',x.structure,parse(x.structure?.updated),5*1440,`数据日 ${x.structure?.updated||'--'}`);
   add('事件与新闻',x.events,parse(x.events?.updatedAt),300,'后台快照');
   add('情报采集任务',x.intel,parse(x.intel?.updatedAt),180,'行情更新状态');
   const real=x.intel?.metrics?.real;rows.push({name:'实际利率',detail:`DFII10 · ${real?.asOf||'--'} · ${Number.isFinite(real?.value)?real.value+'%':'--'}`,tone:real?.valid?'ok':real?'warn':'unknown',status:real?.valid?'有效':real?'过期/缺失':'待检查'});
   rows.push({name:'交易日历',detail:'NYSE / HKEX / SSE · 节假日与午休',tone:['XNYS','XHKG','XSHG'].every(k=>x.intel?.calendars?.[k]?.through>=day(k==='XNYS'?'America/New_York':'Asia/Shanghai'))?'ok':'warn',status:['XNYS','XHKG','XSHG'].every(k=>x.intel?.calendars?.[k]?.through>=day(k==='XNYS'?'America/New_York':'Asia/Shanghai'))?'可用':'待更新'});
   $('jti-health').innerHTML=rows.map(r=>row(r.name,r.detail,r.status,r.tone)).join('');$('jti-health-count').textContent=`${rows.filter(r=>r.tone==='ok').length}/${rows.length} 可用`;
   const chip=$('jti-header-chip');if(chip)chip.textContent=`数据 ${rows.filter(r=>r.tone==='ok').length}/${rows.length}`;
 }
 function pipeline(){
   const host=$('jt-pipeline-health');if(!host)return;
   const opt=$('jt-options-health');
   if(opt){
     const p=state.site?.options;
     const status=p?.delivery==='local_only'?'本地导入 · 未开放自动行情':'状态待确认';
     opt.innerHTML='<div class="jti-sub"><b>期权研究数据</b><span>'+esc(status)+'</span></div><div class="jt-v5-option-health">'+[['行情来源',p?.feed==='indicative'?'Alpaca Indicative':'待确认'],['公开自动更新',p?.delivery==='local_only'?'未启用':'待确认'],['计划调度',p?.plannedCadence==='session_15m'?'交易时段约15分钟（计划）':'待确认'],['IV / OI / 累计量','以授权快照实际字段为准']].map(([k,v])=>'<div><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div><p class="jti-footer">后台任务成功不等于实时行情可用。未开放公开分发，不在此处展示私有合约数据或任务日志。</p>';
   }
   const local=location.protocol==='http:'&&location.hostname==='127.0.0.1'?window.jtPrivateHealth:null;
   if(opt&&local){
     const rows=Array.isArray(local.rows)?local.rows:[],n=rows.filter(x=>x.available).length;
     const syncLabel=({checked:'已检查 · 不代表所有源已更新',partial_or_failed:'部分失败 · 保留旧数据',not_checked:'等待检查',disabled:'未启用'})[local.publicSync]||'待确认';
     opt.innerHTML+='<div class="jti-sub"><b>私人工作台 · 本机运行</b><span>'+esc(local.service||'待检查')+'</span></div><div class="jt-v5-option-health">'+[['私人服务',local.connected?'连接成功':'连接中断'],['已加载标的',n+'/'+rows.length],['公开行情同步',syncLabel],['最近同步检查',local.publicChecked?fmt(parse(local.publicChecked)/1000)+' 北京':'--']].map(([k,v])=>'<div><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div><table><thead><tr><th>标的</th><th>快照时间（北京）</th><th>距当前</th></tr></thead><tbody>'+rows.map(x=>{const a=age(parse(x.asOf));return '<tr><td>'+esc(x.symbol)+'</td><td>'+esc(x.asOf?fmt(parse(x.asOf)/1000):'--')+'</td><td>'+esc(Number.isFinite(a)?Math.max(0,Math.floor(a))+' 分钟':'无快照')+'</td></tr>'}).join('')+'</tbody></table><p class="jti-footer">仅本机显示，采集时间不等于交易时间；休市保留旧快照，不标记为实时。</p>';
   }
   const list=state.site?.rows||[];
   if(!list.length){host.textContent='等待首次公开数据健康清单。';return}
   const completed=(state.intel?.calendars?.XNYS?.sessions||[]).filter(s=>s.close+2700<=Date.now()/1000).sort((a,b)=>b.close-a.close)[0]?.date;
   const open=session('XNYS','America/New_York').open;
   const cadence={hourly:'交易日每小时', '2hour':'交易日约2小时','4hour':'约4小时',daily:'交易日每日',manual:'事件驱动 / 手工',monthly:'月度'};
   function assessment(r){
     if(!r.available)return ['缺数据','bad'];
     if(r.task?.conclusion==='failure'||r.task?.conclusion==='timed_out')return ['最近任务异常','bad'];
     if(['queued','in_progress','pending','waiting','requested'].includes(r.task?.status))return ['后台排队/运行','warn'];
     if(r.cadence==='manual')return ['手工 / 事件更新','unknown'];
     if(r.cadence==='monthly')return ['月度数据','unknown'];
     if(r.coverage&&r.coverage[0]<r.coverage[1])return ['部分覆盖','warn'];
     if((r.cadence==='daily'||r.mode==='daily')&&r.dataDate&&(r.expectedDate||completed)&&r.dataDate<(r.expectedDate||completed))return ['等待本期 / 滞后','warn'];
     if(r.cadence==='daily'&&!r.dataDate)return ['日期待确认','warn'];
     if(r.cadence==='hourly'&&!open)return ['休市 · 最近快照','unknown'];
     const a=age(parse(r.sourceTime)),limit=r.cadence==='hourly'?90:r.cadence==='2hour'?180:r.cadence==='4hour'?300:Infinity;
     return a>limit?['快照滞后','warn']:['数据可用','ok'];
   }
   host.innerHTML='<div class="jti-sub"><b>公开快照 / 后台任务</b><span>'+list.length+' 个模块 · '+(state.site.workflowMetadataAvailable?'含发布时后台状态':'任务状态暂不可用')+'</span></div><table><thead><tr><th>模块</th><th>数据日期 / 采集时间</th><th>计划周期</th><th>最近后台任务</th><th>数据状态</th></tr></thead><tbody>'+list.map(r=>{const [label,tone]=assessment(r),task=r.task;return '<tr><td><b>'+esc(r.name)+'</b></td><td>'+esc(r.dataDate||'--')+'<small>'+esc(r.sourceTime?fmt(parse(r.sourceTime)/1000)+' 北京':'时间未提供')+'</small></td><td>'+esc(cadence[r.cadence]||'--')+'</td><td>'+esc(task?(task.conclusion||task.status):'未取得')+'<small>'+esc(task?.updatedAt?fmt(parse(task.updatedAt)/1000)+' 北京':'--')+'</small></td><td style="color:'+colors[tone]+'">'+esc(label)+(r.coverage?'<small>'+esc(r.coverage.join('/'))+'</small>':'')+'</td></tr>'}).join('')+'</tbody></table><p class="jti-footer">任务状态以最近一次更新为准。日线、月度及事件驱动资料按各自周期判断。</p>'+(state.site.workflowStats?'<p class="jti-footer">最近样本 '+esc(state.site.workflowStats.observedRuns)+' 次完成任务 · 累计墙钟 '+esc(state.site.workflowStats.elapsedMinutes)+' 分钟；不是计费额度。</p>':'');
 }
 window.addEventListener('jt:private-health',pipeline);
 function render(){
   const d=state.intel,stale=age(parse(d?.updatedAt))>180;
   const rules=Array.isArray(d?.rules)?d.rules:[];
   const rulesText=rules.map(r=>{const m=d.metrics?.[r.id],s=d.states?.[r.id],unknown=stale||!m?.valid||!s||s.status==='unknown';const value=Number.isFinite(m?.value)?`${m.value}${r.unit}`:'--';return row(`P${r.priority} · ${r.label}`,`${value} · ${m?.asOf||'--'} · ${r.direction==='above'?'≥':'≤'}${r.trigger}${r.unit}`,unknown?'待确认':s.active?'已触发':'正常',unknown?'unknown':s.active?(r.priority===1?'bad':'warn'):'ok');});
   $('jti-alerts').innerHTML=rulesText.join('')||'<div class="jti-loading">等待首次后台预警计算。</div>';
   $('jti-count').textContent=stale?'待确认':`${rules.filter(r=>d.states?.[r.id]?.status==='active').length} 项触发`;
   $('jti-history').innerHTML=rules.map(r=>`<p>${esc(r.label)}：触发 ${r.direction==='above'?'≥':'≤'}${r.trigger}${esc(r.unit)}，恢复 ${r.direction==='above'?'≤':'≥'}${r.recover}${esc(r.unit)}</p>`).join('')+'<p>初次有效状态静默；P1/P2 变化通知飞书，P3 仅面板。缺失数据不触发、不恢复。</p>'+((d?.history||[]).slice(-8).reverse().map(r=>`<p>${esc(fmt(Date.parse(r.at)/1000))} · ${esc(r.label)} · ${r.state==='trigger'?'触发':'恢复'} · ${esc(r.value)}${esc(r.unit)}</p>`).join(''));
   const a=d?.assets||{},names={VOO:'美股 VOO',TLT:'长债 TLT',GLD:'黄金 GLD',USO:'原油 USO',UUP:'美元 UUP',BTC:'BTC 24h'};
   $('jti-regime').innerHTML=`<div class="jti-regime-title">${esc(stale?'状态待更新':d?.regime?.label||'数据不足')}</div><div class="jti-footer">${esc(stale?'情报快照超过180分钟或缺失，不展示有效判定':d?.regime?.reason||'等待同日 ETF 行情')} · ${esc(d?.regime?.asOf||'--')}</div><div class="jti-assets">${Object.entries(names).map(([k,n])=>{const q=a[k],v=q?.changePct,valid=Number.isFinite(v);return `<div class="jti-asset" style="--jti-tone:${!valid?colors.unknown:v>=0?colors.ok:colors.bad}"><b>${n}</b><strong>${valid?(v>=0?'+':'')+v.toFixed(2)+'%':'--'}</strong><small>${esc(fmt(q?.quoteTs))}</small></div>`}).join('')}</div>`;
   $('jti-status').innerHTML=`后台快照 ${esc(d?.updatedAt?fmt(parse(d.updatedAt)/1000):'未生成')} 北京时间 · 浏览器检查 ${esc(checkedAt?fmt(checkedAt/1000):'待检查')} · ${stale?'后台快照滞后，手动刷新不能代替采集':'后台快照可用'}${failedSources.length?' · 请求异常（保留旧快照）：'+esc(failedSources.join(' / ')):''}<br>ETF 涨跌非资金净流入 · 盘前/盘后为常规时段提示`;
   clock();health();pipeline();
 }
 const paths={intel:'data/intelligence.json',mag:'data/mag7.json',cm:'crash_monitor.json',structure:'data/structure.json',events:'events.json',site:'data/site_health.json'};
 const snapshotTime=d=>{if(d?.schema===1&&Array.isArray(d.rows))return Math.max(-Infinity,...[parse(d.generatedAt),...d.rows.map(r=>parse(r.sourceTime))].filter(Number.isFinite));const t=parse(d?.updatedAt||d?.updated||d?.marketDate);return Number.isFinite(t)?t:-Infinity;};
 async function get(path){
   const token=Math.floor(Date.now()/60000);
   const urls=['./'+path,'https://raw.githubusercontent.com/Jamesindex/Jamesindex.github.io/main/'+path];
   const candidates=await Promise.all(urls.map(async url=>{
     const c=new AbortController(),t=setTimeout(()=>c.abort(),7000);
     try{const r=await fetch(url+'?jt='+token,{cache:'no-store',signal:c.signal});if(!r.ok)return null;const d=await r.json();return d&&typeof d==='object'&&!Array.isArray(d)?d:null;}catch(e){return null;}finally{clearTimeout(t);}
   }));
   return candidates.filter(Boolean).sort((a,b)=>snapshotTime(b)-snapshotTime(a))[0]||null;
 }
 async function refresh(){
   if(busy)return;
   busy=true;const button=$('jti-refresh');button.disabled=true;button.textContent='检查中…';
   try{
     const results=await Promise.all(Object.entries(paths).map(async ([k,p])=>[k,await get(p)]));
     failedSources=[];const names={intel:'情报',mag:'MAG7',cm:'风险模型',structure:'市场结构',events:'新闻',site:'全站健康清单'};
     for(const [k,d] of results){if(!d){failedSources.push(names[k]);continue;}if(!state[k]||snapshotTime(d)>=snapshotTime(state[k]))state[k]=d;}
     checkedAt=Date.now();render();
   }catch(e){$('jti-status').textContent='市场状态暂不可用，请稍后刷新。';console.error('[JAMES Intelligence]',e);}
   finally{busy=false;button.disabled=false;button.textContent='↻ 更新状态';}
 }
 const h=document.querySelector('header>div>div:last-child');if(h){const chip=document.createElement('a');chip.id='jti-header-chip';chip.href='#jt-data-health';chip.className='jti-status-chip';chip.textContent='数据 --';h.prepend(chip);}
 $('jti-refresh').onclick=refresh;const hb=$('jt-health-refresh');if(hb)hb.onclick=refresh;
 // The clock is independent of the network, quote retrieval and alert rendering.
 setInterval(()=>{if(!document.hidden)clock();},1000);clock();
 refresh();setInterval(()=>{if(!document.hidden)refresh();},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){clock();refresh();}});
})();
