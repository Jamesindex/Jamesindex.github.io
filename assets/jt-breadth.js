(function ui(){

 // Pure, deterministic comparison. Never combine different dates or live/close/daily modes.
 function evaluateResonance(r,b,now,fetchFailed=false){
   const n=Number.isFinite,invalid=(reason)=>({valid:false,reason});
   if(!r||!b?.view)return invalid('等待两套真实数据快照');
   if(fetchFailed||b.failed)return invalid('最近快照请求异常；保留各自数据，不生成共振判断');
   if(b.calendarVerified===false)return invalid('交易日历尚未确认，暂不生成共振判断');
   const v=b.view,mode=b.mode;
   if(!r.date||!v.date||r.date!==v.date||r.mode!==mode||!['daily','intraday'].includes(mode))return invalid('日期或行情口径不一致：雷达 '+(r.date||'--')+' / '+(r.mode||'--')+'，广度 '+(v.date||'--')+' / '+(mode||'--')+'；暂不混算');
   const sessions=Array.isArray(r.sessions)?r.sessions:[],current=sessions.find(s=>s.open<=now&&now<s.close),latest=sessions.filter(s=>s.close+2700<=now).sort((a,z)=>z.close-a.close)[0];
   if(mode==='daily'&&((latest&&r.date!==latest.date)||(r.expectedDate&&r.date!==r.expectedDate)||(b.expectedDate&&v.date!==b.expectedDate)))return invalid('最新完整交易日未对齐，等待补采');
   if(mode==='intraday'){
     const ts=Object.values(r.stocks||{}).map(s=>s.quoteTs).filter(n),oldest=Math.min(...ts);
     if(!current||current.date!==r.date||!n(v.oldestTs)||!n(oldest)||now-oldest>5400||now-v.oldestTs>900||now-oldest< -120||now-v.oldestTs< -120||Math.abs(oldest-v.oldestTs)>900)return invalid('盘中报价不在同一有效时间窗口；暂不混算');
   }
   if(!n(r.coverage)||!n(r.universe)||r.universe<=0||r.coverage/r.universe<.9||r.coverage>r.universe||!n(r.up)||r.up<0||r.up>r.coverage)return invalid('核心股票有效覆盖不足90%或上涨统计异常');
   if(!Array.isArray(v.rows)||v.rows.length!==11||new Set(v.rows.map(x=>x.symbol)).size!==11||!v.rows.every(x=>n(x.dev50)&&n(x.dev200))||v.above50!==v.rows.filter(x=>x.dev50>0).length||v.above200!==v.rows.filter(x=>x.dev200>0).length)return invalid('11行业ETF均线数据未齐');
   const groups=(r.groups||[]).filter(g=>Array.isArray(g.members)&&g.members.length>0&&n(g.coverage)&&g.coverage/g.members.length>=.75&&n(g.weight)&&g.weight>=70&&n(g.score)&&n(g.change)&&n(g.relative)&&n(g.breadth));
   if(!groups.length)return invalid('缺少可比较的产业评分');
   const leader=groups.filter(g=>g.score>=70&&g.change>0&&g.relative>0&&g.breadth>=60).sort((a,z)=>z.score-a.score)[0]||null;
   const top=leader||groups.slice().sort((a,z)=>z.score-a.score)[0];
   const up=r.up/r.coverage,coreStrong=up>=.6,coreWeak=up<=.4,broadStrong=v.above50>=8&&v.above200>=8,broadWeak=v.above50<=4&&v.above200<=4;
   const prevSession=sessions.filter(s=>s.date<v.date).sort((a,z)=>z.date.localeCompare(a.date))[0];
   const hist=(b.history||[]).filter(x=>x.date<v.date&&n(x.above50)&&n(x.above200)).sort((a,z)=>z.date.localeCompare(a.date)),prior=prevSession?hist.find(x=>x.date===prevSession.date):null;
   const delta=prior?v.above50-prior.above50:null,delta200=prior?v.above200-prior.above200:null;
   let label='结构分化 · 等待更多确认',tone='neutral';
   if(leader&&coreStrong&&broadStrong){label='广泛共振 · 进攻环境';tone='positive'}
   else if(leader&&broadWeak){label='局部强势 · 大盘趋势承压';tone='warn'}
   else if(coreStrong&&n(delta)&&delta>=2&&delta200>=0){label='广度改善 · 核心参与较强';tone='positive'}
   else if(coreWeak&&broadWeak){label='防御收缩 · 整体参与偏弱';tone='negative'}
   else if(coreWeak&&n(delta)&&delta<=-2&&delta200<=0){label='广度转弱 · 退潮风险观察';tone='negative'}
   else if(coreWeak&&broadStrong){label='大盘趋势较强 · 核心股偏弱';tone='warn'}
   else if(leader){label='局部主线活跃 · 扩散待验证';tone='warn'}
   const confirmed=top.members.map(s=>r.stocks?.[s]).filter(x=>x?.structureFresh&&x.date===r.expectedDate&&[-1,0,1].includes(x.trend));
   const health=confirmed.length?{bull:confirmed.filter(x=>x.trend===1).length,bear:confirmed.filter(x=>x.trend===-1).length,neutral:confirmed.filter(x=>x.trend===0).length,available:confirmed.length,date:r.expectedDate}:null;
   return {valid:true,label,tone,date:r.date,mode,historical:mode==='daily'&&!!current,up,top,leader:!!leader,above50:v.above50,above200:v.above200,delta,delta200,priorDate:prior?.date,health};
 }
 if(typeof document==='undefined'&&typeof module!=='undefined'){module.exports=evaluateResonance;return}

 const $=x=>document.getElementById(x),f=Number.isFinite,fmt=v=>f(v)?(v>0?'+':'')+v.toFixed(2):'--',color=v=>!f(v)?'#92a8b9':v>0?'#68e6bd':v<0?'#fb8b9b':'#b7c9d8';
 const esc=x=>String(x??'--').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let d=null,old=null,mode='dev50',range=30,busy=false,failed=false,lastView=null;
 const names={dev50:'MA50乖离',dev200:'MA200乖离',changePct:'日涨跌'};
 const modeLabels={dev50:'距MA50',dev200:'距MA200',changePct:'日涨幅'};
 const symbols=['XLK','XLF','XLV','XLE','XLY','XLP','XLI','XLB','XLU','XLRE','XLC'];
 const time=t=>f(t)?new Intl.DateTimeFormat('zh-CN',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t*1000))+' ET':'--';
 function render(){
   const l=d?.live,base=d?.daily,now=Date.now()/1000,valid=!!(l&&now>=l.open&&now<l.close&&f(l.oldestTs)&&now-l.oldestTs<=900&&now-l.oldestTs>=-120),active=valid&&l.complete;
   const expected=window.jtDataCalendar?.expectedDay||null;
   const c=d?.closeSnapshot,closed=!!(!active&&expected&&c?.complete&&c.date===expected&&base?.date<c.date),view=active?l:closed?c:base;
   const historical=!expected||failed||(!active&&!closed&&base?.date!==expected);
   const rows=view?.rows||old?.breadth?.map((r,i)=>({name:r.name,symbol:symbols[i],dev50:r.dev}))||[];
   const a=view?.above50??old?.above,b=view?.above200;
   const relLive=active&&l.relative&&now-l.relative.quoteTs<=900,rel=relLive?l.relative:closed?c.relative:active?{}:base||old||{};
   lastView={view,mode:active?'intraday':closed?'closeSnapshot':'daily',expectedDate:expected,calendarVerified:!!expected,history:base?.history||[],failed};renderResonance();
   const ranked=rows.filter(x=>f(x[mode])).sort((a,b)=>b[mode]-a[mode]),best=ranked[0],worst=ranked.at(-1);
   $('jtb-status').textContent=(active?'盘中估算 '+l.date+' · 最早报价 '+time(l.oldestTs):closed?'收盘报价快照 '+c.date+' · 日线待确认（历史至 '+base.date+'）':base?'日线 '+base.date+(expected&&base.date!==expected?' · 最新应为 '+expected+' · 日线待验证':''):old?'旧版快照 · 原相关性日期 '+old.updated+'（广度日期未单列）':'等待首次采集')+(valid&&!active?' · 盘中覆盖 '+l.coverage+'/11，不混算':'')+(failed?' · 更新暂不可用':'')+' · 11个行业ETF（非全美股成分股广度） · 非实时行情'+(historical?' · 历史/待验证':'');
   const k=(title,value,sub,c)=>`<div class="jtb-kpi"><small>${title}</small><strong style="color:${c||'#dce8f1'}">${esc(value)}</strong><small>${esc(sub)}</small></div>`;
   $('jtb-kpis').innerHTML=k('行业 ETF · MA50 上方',f(a)?(a/11*100).toFixed(1)+'%':'--',f(a)?a+'/11 行业':'待采集',f(a)&&a<=4?'#fbbf24':'#68e6bd')+k('行业 ETF · MA200 上方',f(b)?(b/11*100).toFixed(1)+'%':'--',f(b)?b+'/11 行业':'待采集')+k('等权超额 · 1日',fmt(rel.rspDiff1),(relLive?'盘中':closed?'收盘估算':active?'待采集':'日线')+' · 百分点',color(rel.rspDiff1))+k('等权超额 · 20日',fmt(rel.rspDiff20),(relLive?'盘中':closed?'收盘估算':active?'待采集':'日线')+' · 百分点',color(rel.rspDiff20));
   $('jtb-summary').textContent=(historical?'历史/待验证 · ':'')+(!f(a)||!f(b)?'趋势数据不足':(a<=4&&b<=4?'整体趋势偏弱':a>=8&&b>=8?'整体趋势较强':'整体趋势分化')+' · MA50 '+a+'/11 · MA200 '+b+'/11')+(f(rel.rspDiff20)?' · 20日等权'+(rel.rspDiff20>0?'跑赢':rel.rspDiff20<0?'跑输':'持平')+'市值加权':'');
   $('jtb-tiles').innerHTML=ranked.concat(rows.filter(x=>!f(x[mode]))).map(x=>{const v=x[mode],n=f(v)?Math.min(Math.abs(v)/12,.8):0,bg=!f(v)?'#172331':v>=0?`rgba(27,121,87,${.18+n*.5})`:`rgba(151,55,67,${.18+n*.5})`;return `<button class="jtb-tile" data-jtb-symbol="${esc(x.symbol)}" style="background:${bg};border-color:${!f(v)?'#314456':v>=0?'#326950':'#78434e'}"><span>${esc(x.name)} <small>${esc(x.symbol)}</small></span><strong style="color:${color(v)}"><small style="color:inherit;font-size:11px;font-weight:400;opacity:.75;margin-right:5px">${modeLabels[mode]}</small>${fmt(v)}${f(v)?'%':''}</strong><small>${f(x.price)?'$'+x.price.toFixed(2):'--'} · 日 ${fmt(x.changePct)}%</small><small>MA50 ${fmt(x.dev50)}% · MA200 ${fmt(x.dev200)}%</small></button>`}).join('')||'暂无数据';
   $('jtb-tiles').querySelectorAll('button').forEach(e=>e.onclick=()=>{if(typeof openSymbolChart==='function')openSymbolChart('AMEX:'+e.dataset.jtbSymbol,e.querySelector('span').textContent.trim());});
   const h=(base?.history||[]).slice(-range);$('jtb-history-meta').textContent=h.length?'实际覆盖 '+h.length+' 个交易日 · '+h[0].date+' 至 '+h.at(-1).date:'历史数据待采集';if(h.length<2){$('jtb-trend').textContent='历史日线待采集，不使用模拟值。';return;}
   const X=i=>30+i*510/(h.length-1),Y=n=>105-n/11*85,line=k=>h.map((x,i)=>X(i)+','+Y(x[k])).join(' ');
   $('jtb-trend').innerHTML=`<svg viewBox="0 0 560 126" role="img" aria-label="历史板块参与度"><g stroke="#294050">${[0,4,8,11].map(n=>`<line x1="30" x2="540" y1="${Y(n)}" y2="${Y(n)}"/><text x="22" y="${Y(n)+3}" fill="#91a8bd" stroke="none" text-anchor="end" font-size="10">${n}</text>`).join('')}</g><polyline points="${line('above50')}" fill="none" stroke="#42dfc7" stroke-width="2"/><polyline points="${line('above200')}" fill="none" stroke="#8aa8fc" stroke-width="2"/><text x="30" y="120" fill="#91a8bd" font-size="10">${esc(h[0].date)}</text><text x="540" y="120" text-anchor="end" fill="#91a8bd" font-size="10">${esc(h.at(-1).date)}</text></svg><span style="color:#42dfc7">━ MA50</span>　<span style="color:#8aa8fc">━ MA200</span>　板块数/11`;
 }

 function renderResonance(){
   const el=$('jtb-resonance-body');if(!el)return;
   const state=window.jtRadarBreadthState||{},x=evaluateResonance(state.snapshot,lastView,Date.now()/1000,state.fetchFailed);
   const tones={positive:'#68e6bd',negative:'#fb8b9b',warn:'#e6bf83',neutral:'#b7c9d8'};
   if(!x.valid){el.style.setProperty('--jtb-res-tone',tones.neutral);el.innerHTML='<b>共振待确认</b><p>'+esc(x.reason)+'</p>';return}
   el.style.setProperty('--jtb-res-tone',tones[x.tone]);
   const top=x.top,health=x.health,delta=x.delta===null?'前一完整日数据不足':('较 '+x.priorDate+'：MA50 '+(x.delta>0?'+':'')+x.delta+'，MA200 '+(x.delta200>0?'+':'')+x.delta200+' 个行业');
   const structure=health?('确认日线 '+health.date+' · 多头 '+health.bull+' / 空头 '+health.bear+' / 未确认 '+health.neutral+'（'+health.available+'只有效）'):'确认日线结构数据不足';
   const row=(k,t)=>'<div><small>'+esc(k)+'</small><span>'+esc(t)+'</span></div>';
   el.innerHTML='<div class="jtb-res-head"><b>'+esc(x.label)+'</b><small>'+esc(x.date+' · '+(x.mode==='daily'?'确认日线': '同窗盘中估算')+(x.historical?' · 当前盘中仅作历史参考':''))+'</small></div><div class="jtb-res-evidence">'+row(x.leader?'有效领涨产业':'最高有效评分（未达领涨条件）',top.name+' · '+top.score.toFixed(1)+'分 · '+fmt(top.change)+'% / 相对QQQ '+fmt(top.relative)+' pp')+row('核心股与大盘参与', '核心股上涨 '+(x.up*100).toFixed(1)+'% · MA50 '+x.above50+'/11 · MA200 '+x.above200+'/11')+row('行业广度变化',delta)+row(top.name+' · 结构验证',structure)+'</div><p>局部上涨与整体趋势分别确认；不把相对强弱解释为真实资金流，也不把反弹视为已确认反转。</p>';
 }
 window.addEventListener('jt:radar-snapshot',renderResonance);
 window.addEventListener('jt:calendar-ready',render);

 async function get(p){const urls=['./'+p];if(!document.querySelector('meta[name="jt-private-cloud"]'))urls.push('https://raw.githubusercontent.com/Jamesindex/Jamesindex.github.io/main/'+p);const tag=Math.floor(Date.now()/60000);const a=await Promise.all(urls.map(async u=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),7000);try{const r=await fetch(u+'?jt='+tag,{cache:'no-store',signal:c.signal});return r.ok?await r.json():null;}catch(e){return null;}finally{clearTimeout(t)}}));return a.filter(Boolean).sort((x,y)=>Date.parse(y.updatedAt||y.updated)-Date.parse(x.updatedAt||x.updated))[0]||null;}
 async function refresh(){if(busy)return;busy=true;const btn=$('jtb-refresh');btn.disabled=true;btn.textContent='检查中…';try{const x=await get('data/breadth.json');failed=!x?.daily;if(x?.daily&&(!d||Date.parse(x.updatedAt)>=Date.parse(d.updatedAt)))d=x;if(!d)old=await get('data/structure.json')||old;render();}finally{busy=false;btn.disabled=false;btn.textContent='↻ 检查广度';}}
 document.querySelectorAll('[data-jtb-mode]').forEach(e=>e.onclick=()=>{mode=e.dataset.jtbMode;document.querySelectorAll('[data-jtb-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===e)));render();});
 document.querySelectorAll('[data-jtb-range]').forEach(e=>e.onclick=()=>{range=Number(e.dataset.jtbRange);document.querySelectorAll('[data-jtb-range]').forEach(b=>b.setAttribute('aria-pressed',String(b===e)));render();});
 $('jtb-refresh').onclick=refresh;render();refresh();setInterval(()=>{if(!document.hidden)refresh();},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
})();
