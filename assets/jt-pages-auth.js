// This script runs before third-party scripts (which are excluded from the Pages auth build).
(()=>{
 'use strict';
 const GATE='https://james-terminal.ifidanakifi59.workers.dev';
 const LOGIN='https://james-terminal-private.ifidanakifi59.workers.dev/auth/pages';
 const KEY='jt.pages.pkce.v1', b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
 const digest=async v=>b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));
 const valid=/^[A-Za-z0-9_-]{43}$/;
 const attr=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const nativeFetch=window.fetch.bind(window);
 let session=null,expires=0,expiryTimer;
 const clear=()=>{session=null;expires=0;clearTimeout(expiryTimer);try{sessionStorage.removeItem(KEY);sessionStorage.removeItem('jt.options.snapshots.v1');sessionStorage.removeItem('jt.private.session')}catch{}};
 const destination=opts=>{const q=new URLSearchParams(),sym=opts?.symbol||'';let section=opts?.section||'';
  if(/^[A-Z][A-Z0-9.-]{0,9}$/.test(sym)){q.set('symbol',sym);q.set('workbench','1');q.set('horizon',opts.horizon==='leaps'?'leaps':'all');section='sec-structure-intelligence'}
  if(!/^sec-[a-z-]+$/.test(section))section='';
  return '/'+(q.size?'?'+q:'')+(section?'#'+section:'');
 };
 function showError(){const entry=document.getElementById('jt-access-entry');if(entry){entry.title='授权失败或已过期，请重新登录';entry.textContent='重新登录'}}
 async function login(opts={}){
  try{clear();const state=random(),verifier=random();sessionStorage.setItem(KEY,JSON.stringify({state,verifier,returnTo:destination(opts),createdAt:Date.now()}));
   const q=new URLSearchParams({state,challenge:await digest(verifier)});location.assign(LOGIN+'?'+q)
  }catch{showError()}
 }
 async function logout(){
  const old=session;clear();
  if(old)try{await nativeFetch(GATE+'/api/logout',{method:'POST',headers:{Authorization:'Bearer '+old},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)})}catch{}
  location.replace('/');
 }
 async function privateFetch(path,opts={}){
  if(!session||Date.now()>=expires)throw Error('Authorization required');
  if(typeof path!=='string'||!/^\/_private\/(?:status|radar|options(?:-summary)?\/[A-Z][A-Z0-9.-]{0,9}|universe\/(?:search|bars\/[A-Z][A-Z0-9.-]{0,9}))(?:\?|$)/.test(path))throw Error('Invalid private route');
  const r=await nativeFetch(GATE+path.replace('/_private/','/api/private/'),{method:'GET',headers:{Authorization:'Bearer '+session},credentials:'omit',cache:'no-store',signal:opts.signal,redirect:'error'});
  if(r.status===401||r.status===403){clear();location.replace('/');throw Error('Authorization expired')}
  return r;
 }
 // Consume the fragment before any later script can observe it; only state/verifier are kept across navigation.
 const fragment=new URLSearchParams(location.hash.slice(1)),code=fragment.get('jt_code'),state=fragment.get('jt_state');
 if(code||state)history.replaceState(null,'',location.pathname+location.search);
 const ready=(async()=>{
  if(!code||!state)return false;
  let pending;try{pending=JSON.parse(sessionStorage.getItem(KEY)||'null');sessionStorage.removeItem(KEY)}catch{return false}
  if(!pending||pending.state!==state||!valid.test(state)||!valid.test(pending.verifier)||!/^[a-f0-9]{64}$/.test(code)||Date.now()-pending.createdAt>15*60*1000)return false;
  try{const r=await nativeFetch(GATE+'/api/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,verifier:pending.verifier}),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('exchange failed');const v=await r.json();if(!/^[a-f0-9]{64}\.[A-Za-z0-9_-]{43}$/.test(v.session)||!Number.isFinite(v.expires)||v.expires<=Date.now())throw Error('bad response');
   session=v.session;expires=v.expires;
   const to=new URL(pending.returnTo,location.origin);if(to.origin===location.origin&&to.pathname==='/')history.replaceState(null,'',to.pathname+to.search+to.hash);
   expiryTimer=setTimeout(()=>{clear();location.replace('/')},Math.max(0,expires-Date.now()));
   return true;
  }catch{clear();return false}
 })();
 Object.defineProperty(window,'JTAuth',{value:Object.freeze({ready,login,logout,attr,fetch:privateFetch,active:()=>!!session&&Date.now()<expires}),writable:false,configurable:false});
 document.addEventListener('click',async e=>{
  const action=e.target.closest?.('[data-jta-remove],[data-jta-chart],[data-jta-chapter]');
  if(action){e.preventDefault();if(action.hasAttribute('data-jta-remove')){e.stopPropagation();const t=action.dataset.jtaRemove;if(/^[A-Z][A-Z0-9.-]{0,9}$/.test(t))window.removeCustomSymbol?.(t)}else if(action.hasAttribute('data-jta-chart')){const t=action.dataset.jtaChart;if(/^[A-Z0-9:.!_-]{1,40}$/.test(t))window.openSymbolChart?.(t,action.dataset.jtaTitle||t)}else{const x=Number(action.dataset.jtaChapter);if(Number.isFinite(x)&&x>=0&&x<=1)window.seekPodcastChapter?.(action,x)}return}
  const a=e.target.closest?.('a[href^="#jt-login"],#jt-access-entry');
  if(!a)return;e.preventDefault();e.stopImmediatePropagation();
  if(a.id==='jt-access-entry'&&session){await logout();return}
  const p=new URLSearchParams(((a.getAttribute('href')||'').split('?')[1]||'').split('#')[0]);
  const opts={symbol:p.get('symbol'),horizon:p.get('horizon'),section:p.get('section')};
  if(session&&Date.now()<expires){if(/^[A-Z][A-Z0-9.-]{0,9}$/.test(opts.symbol||'')){window.dispatchEvent(new CustomEvent('jt:open-workbench',{detail:opts}));return}if(/^sec-[a-z-]+$/.test(opts.section||'')){const el=document.getElementById(opts.section);el?.classList.remove('section-collapsed');el?.scrollIntoView({block:'start'});return}}
  await login(opts)
 },true);
 document.addEventListener('DOMContentLoaded',async()=>{const ok=await ready,entry=document.getElementById('jt-access-entry');if(entry){entry.href='#jt-login';entry.textContent=ok?'退出登录':'登录';entry.title=ok?'退出当前工作台会话（不退出 Cloudflare 单点登录）':'登录授权工作台';entry.setAttribute('aria-label',entry.title)}if((code||state)&&!ok)showError()});
 // BFCache must not restore private DOM after logout/navigation.
 window.addEventListener('pagehide',()=>{if(session)clear()});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.replace('/')});
 // Stop previous network-only PWA registration. Private requests are never cached.
 if('serviceWorker' in navigator)navigator.serviceWorker.getRegistrations().then(rs=>Promise.all(rs.map(r=>r.unregister()))).catch(()=>{});
})();
