// JAMES TERMINAL SW v2: network-only navigation/data; purge every legacy cache
// so stale HTML/JS can never lock fold panels shut.
const JT_SW_VERSION='jt-sw-v2';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.map(k=>caches.delete(k)));await self.clients.claim();})()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||e.request.mode!=='navigate'||new URL(e.request.url).origin!==self.location.origin)return;e.respondWith(fetch(e.request,{cache:'no-store'}).catch(()=>new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>JAMES TERMINAL</title><body style="background:#080e18;color:#d4e4ef;font-family:system-ui;padding:30px"><h1>JAMES TERMINAL</h1><p>当前离线，行情与风险数据需要网络连接。</p><a href="./" style="color:#42dfc7">重新连接</a></body>',{headers:{'Content-Type':'text/html; charset=utf-8'}})));});
