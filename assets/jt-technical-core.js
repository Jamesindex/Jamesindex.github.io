/* Deterministic research calculations; no orders, API, or predictive probabilities. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.JTTechnical=api})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const f=Number.isFinite,mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null,cl=(x,a,b)=>Math.max(a,Math.min(b,x)),date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),pct=(x,y)=>f(x)&&f(y)&&y>0?(x/y-1)*100:null;
const validBar=b=>Array.isArray(b)&&date(b[0])&&b.slice(1,6).length===5&&b.slice(1,6).every(f)&&b[3]>0&&b[2]>=Math.max(b[1],b[4],b[3])&&b[3]<=Math.min(b[1],b[4])&&b[5]>=0;
function series(b,ref){const ix=new Map((ref||[]).map((x,i)=>[x[0],i]));return b.map((x,i)=>i===0?false:validBar(x)&&validBar(b[i-1])&&ix.has(x[0])&&ix.has(b[i-1][0])&&ix.get(x[0])===ix.get(b[i-1][0])+1);}
function splitLike(p,q){const z=q[1]/p[4];return [2,3,4,5,10,20].some(n=>Math.abs(z/n-1)<.025||Math.abs(z*n-1)<.025)}
function stats(b){let n=b.length,c=b.map(x=>x[4]),v=b.map(x=>x[5]),ma=k=>n>=k?mean(c.slice(-k)):null,ema=(arr,k)=>{if(arr.length<k)return null;let z=mean(arr.slice(0,k));for(const x of arr.slice(k))z+=(x-z)*2/(k+1);return z};let rs=null,atr=null,macd=[],mid=ma(20);
if(n>=15){let u=0,d=0,tr=0;for(let i=1;i<n;i++){let ch=c[i]-c[i-1],t=Math.max(b[i][2]-b[i][3],Math.abs(b[i][2]-c[i-1]),Math.abs(b[i][3]-c[i-1]));if(i<=14){u+=Math.max(0,ch)/14;d+=Math.max(0,-ch)/14;tr+=t/14}else{u=(u*13+Math.max(0,ch))/14;d=(d*13+Math.max(0,-ch))/14;tr=(tr*13+t)/14}}rs=u===0&&d===0?50:d===0?100:100-100/(1+u/d);atr=tr}
for(let i=26;i<=n;i++)macd.push(ema(c.slice(0,i),12)-ema(c.slice(0,i),26));
let sd=mid===null?null:Math.sqrt(mean(c.slice(-20).map(x=>(x-mid)**2))),vol=n>=21?mean(v.slice(-21,-1)):null;
return {rsi:rs,atr,ma20:mid,ma50:ma(50),ma200:ma(200),bollUpper:mid===null?null:mid+2*sd,bollLower:mid===null?null:mid-2*sd,macd:macd.at(-1)??null,macdSignal:ema(macd,9),rvol:vol>0?v.at(-1)/vol:null,ret5:n>=6?pct(c.at(-1),c.at(-6)):null,gap:n>=2?pct(b.at(-1)[1],c.at(-2)):null,high52:n>=252?Math.max(...b.slice(-252).map(x=>x[2])):null,low52:n>=252?Math.min(...b.slice(-252).map(x=>x[3])):null}}
function structure(b,adj){let ph=null,pl=null,trend=0,events=[];for(let i=1;i<b.length;i++){let j=i-2;if(j>=2&&adj.slice(j-1,i+1).every(Boolean)){let peers=[j-2,j-1,j+1,j+2];if(peers.every(k=>b[j][2]>b[k][2]))ph={date:b[j][0],price:b[j][2],used:false,confirmedAfter:b[i][0]};if(peers.every(k=>b[j][3]<b[k][3]))pl={date:b[j][0],price:b[j][3],used:false,confirmedAfter:b[i][0]}}
if(!adj[i]){ph=pl=null;trend=0;continue}
for(const [dir,p] of [[1,ph],[-1,pl]])if(p&&!p.used&&dir*(b[i][4]-p.price)>0&&dir*(b[i-1][4]-p.price)<=0){events.push({date:b[i][0],pivotDate:p.date,confirmedAfter:p.confirmedAfter,price:p.price,direction:dir,kind:trend===0?'BREAK':trend===dir?'BOS':'MSS'});p.used=true;trend=dir}}
return {trend,events:events.slice(-30),last:events.at(-1)||null,support:pl?.price??null,resistance:ph?.price??null,invalidation:trend===1?pl?.price??null:trend===-1?ph?.price??null:null}}
function gaps(b,adj){let out=[];for(let i=1;i<b.length;i++){
 for(const g of out){if(g.status==='filled'||g.uncertain)continue;if(!adj[i]||splitLike(b[i-1],b[i])){g.uncertain=true;continue}
 let old=g.edge;g.edge=g.direction===1?cl(Math.min(g.edge,b[i][3]),g.low,g.high):cl(Math.max(g.edge,b[i][2]),g.low,g.high);
 if(g.edge!==old){g.lastTouch=b[i][0];if(g.edge===(g.direction===1?g.low:g.high))g.filledAt=b[i][0]}
 }
 if(!adj[i]||splitLike(b[i-1],b[i]))continue;
 for(const [kind,k] of [['GAP',1],['FVG',2]]){if(i<k||!adj.slice(i-k+1,i+1).every(Boolean)||k===2&&splitLike(b[i-2],b[i-1]))continue;
 let p=b[i-k],q=b[i],dir=q[3]>p[2]?1:q[2]<p[3]?-1:0;if(!dir)continue;
 let low=dir===1?p[2]:q[2],high=dir===1?q[3]:p[3];if(high-low<Math.max(1e-9,high*1e-7))continue;
 out.push({kind,direction:dir,firstDate:p[0],date:q[0],low,high,mid:(low+high)/2,edge:dir===1?high:low,status:'open',uncertain:false})
 }
 for(const g of out){g.fill=100*(g.direction===1?(g.high-g.edge):(g.edge-g.low))/(g.high-g.low);g.status=g.fill>=100-1e-7?'filled':g.fill>0?'partial':'open';g.remaining=g.status==='filled'?null:g.direction===1?[g.low,g.edge]:[g.edge,g.high]}
 }return out}
function zones(b,adj){let out=[];for(let i=1;i<b.length;i++){for(const z of out){if(z.invalidatedAt||z.uncertain)continue;if(!adj[i]||splitLike(b[i-1],b[i])){z.uncertain=true;continue}let x=b[i],touch=x[3]<=z.high&&x[2]>=z.low;if((z.direction===1&&x[4]<z.low)||(z.direction===-1&&x[4]>z.high)){z.invalidatedAt=x[0];continue}if(touch&&!z.touching){z.touches++;z.lastTouch=x[0]}z.touching=touch}
 let j=i-2;if(j<2||!adj.slice(j-1,i+1).every(Boolean))continue;let p=b[j],peers=[j-2,j-1,j+1,j+2];
 for(let dir of [1,-1]){if(!peers.every(k=>dir===1?p[3]<b[k][3]:p[2]>b[k][2]))continue;let low=dir===1?p[3]:Math.max(p[1],p[4]),high=dir===1?Math.min(p[1],p[4]):p[2];if(high<=low)continue;let close=b[i][4];if(dir===1&&close<=high||dir===-1&&close>=low)continue;out.push({kind:dir===1?'DEMAND':'SUPPLY',direction:dir,low,high,date:b[i][0],firstDate:p[0],touches:0,touching:false,uncertain:false})}
 }return out}
const distance=(price,low,high)=>!f(price)||price<=0?null:price<low?(low-price)/price*100:price>high?(price-high)/price*100:0;
function nearest(items,price,kind){const a=items.filter(g=>g.kind===kind&&g.status!=='filled'&&!g.uncertain&&g.remaining).map(g=>({...g,distance:distance(price,...g.remaining)}));const sort=(a,b)=>a.distance-b.distance||b.date.localeCompare(a.date);return {below:a.filter(g=>g.remaining[1]<price).sort(sort)[0]||null,above:a.filter(g=>g.remaining[0]>price).sort(sort)[0]||null,inside:a.filter(g=>g.distance===0).sort(sort)[0]||null}}
function analyse(b,ref){b=b||[];if(!b.length||!b.every(validBar)||b.some((x,i)=>i&&x[0]<=b[i-1][0]))return null;let adj=series(b,ref);for(let i=1;i<b.length;i++)if(splitLike(b[i-1],b[i]))adj[i]=false;let first=adj.lastIndexOf(false);let tail=b.slice(first);return {date:b.at(-1)[0],price:b.at(-1)[4],start:b[0][0],complete:adj.slice(1).every(Boolean),count:b.length,continuous:tail.length,ind:stats(tail),structure:structure(b,adj),gaps:gaps(b,adj),zones:zones(b,adj)}}
function confluence(day,week,price){if(!day||!f(price)||!f(day.ind.atr)||day.ind.atr<=0)return [];let pts=[],tol=day.ind.atr*.25;
 const point=(v,family,name)=>{if(f(v)&&v>0&&Math.abs(v-price)<=day.ind.atr*3)pts.push({v,family,name})};
 for(const [x,period] of [[day,'日'],[week,'周']]){if(!x)continue;const s=x.structure;point(s.support,'structure',period+'线支撑');point(s.resistance,'structure',period+'线阻力');for(const k of ['ma20','ma50','ma200','bollLower','bollUpper'])point(x.ind[k],'average',period+'线 '+k);
 for(const g of x.gaps.filter(g=>g.remaining&&!g.uncertain)){point(g.mid,'gap',period+'线 '+g.kind+'中轴');for(const v of g.remaining)point(v,'gap',period+'线 '+g.kind+'边界')}
 for(const z of x.zones.filter(z=>!z.invalidatedAt&&!z.uncertain&&z.touches>=1)){point(z.low,'zone',period+'线 '+z.kind);point(z.high,'zone',period+'线 '+z.kind)}
 }
 pts.sort((a,b)=>a.v-b.v);let groups=[];for(const p of pts){let g=groups.at(-1);if(!g||p.v-g[0].v>tol)groups.push([p]);else g.push(p)}return groups.filter(g=>new Set(g.map(p=>p.family)).size>=2).map(g=>({low:g[0].v,high:g.at(-1).v,families:[...new Set(g.map(p=>p.family))],labels:[...new Set(g.map(p=>p.name))],distance:distance(price,g[0].v,g.at(-1).v)})).sort((a,b)=>a.distance-b.distance||b.families.length-a.families.length)}
function mergeLevels(s){let m=new Map();for(const [name,p,c] of [['支撑',s?.support,'#57d5a8'],['阻力',s?.resistance,'#e9bd78'],['失效',s?.invalidation,'#e9bd78']]){if(!f(p))continue;let k=p.toFixed(2),g=m.get(k)||{price:p,names:[],color:c};g.names.push(name);m.set(k,g)}return [...m.values()].map(g=>({...g,label:g.names.join('/')+' '+g.price.toFixed(2)}))}
function labels(items,width,top,bottom){let used=[],out=[];for(const p of [...items].sort((a,b)=>b.priority-a.priority)){let w=Math.min(width-10,p.width),h=p.height||15;for(const [dx,dy] of [[0,0],[0,-17],[0,17],[0,-34],[0,34],[-w-8,0],[-w-8,-17],[-w-8,17],[0,-51],[0,51]]){let x=cl(p.x+dx,8,width-w-4),y=cl(p.y+dy,top,bottom-h);if(used.some(z=>x<z.x+z.w+3&&x+w+3>z.x&&y<z.y+z.h+3&&y+h+3>z.y))continue;const box={...p,x,y,w,h};used.push(box);out.push(box);break}}return out}
// Local, user-authorized data import. Never uploads data or accesses trading endpoints.
function optionChain(raw){if(raw?.schema!==1||!Array.isArray(raw.contracts)||raw.contracts.length>20000||typeof raw.symbol!=='string'||!/^[A-Z][A-Z0-9.-]{0,9}$/.test(raw.symbol)||!f(raw.spot)||raw.spot<=0||!date(raw.marketDate)||!f(Date.parse(raw.asOf))||Date.parse(raw.asOf)>Date.now()+60000||typeof raw.source!=='string'||!raw.source.trim())throw Error('期权文件格式或日期不符合标准');let seen=new Set(),contracts=[];
for(const x of raw.contracts){if(!date(x.expiry)||x.expiry<raw.marketDate||!['call','put'].includes(x.type)||!f(x.strike)||x.strike<=0||x.multiplier!==100)throw Error('期权合约字段无效或非标准100股合约');let key=[x.expiry,x.type,x.strike].join('|');if(seen.has(key))throw Error('合约重复');seen.add(key);let row={expiry:x.expiry,type:x.type,strike:x.strike};for(const k of ['bid','ask','iv','volume','oi']){let v=x[k];if(v!=null&&(!f(v)||v<0||(['volume','oi'].includes(k)&&!Number.isInteger(v))))throw Error('无效期权字段 '+k);row[k]=v??null}if(row.bid!=null&&row.ask!=null&&row.ask<row.bid)throw Error('盘口交叉');contracts.push(row)}
if(!contracts.length)throw Error('无期权合约');return {symbol:raw.symbol,spot:raw.spot,marketDate:raw.marketDate,asOf:raw.asOf,source:raw.source.slice(0,120),oiDate:date(raw.oiDate)&&raw.oiDate<=raw.marketDate?raw.oiDate:null,scope:raw.scope==='full_expiry'?'full_expiry':'partial',contracts}}
// Read-only collector format: no inferred spot, multiplier or market session.
function privateOptionChain(raw){
 if(raw?.schema!==1||raw.source!=='Alpaca'||raw.feed!=='indicative'||!Array.isArray(raw.contracts)||!raw.contracts.length||raw.contracts.length>20000||typeof raw.symbol!=='string'||!/^[A-Z][A-Z0-9.-]{0,9}$/.test(raw.symbol)||!date(raw.collectionDateET)||!f(Date.parse(raw.asOf))||Date.parse(raw.asOf)>Date.now()+60000)throw Error('私有期权快照格式无效');
 const seen=new Set(),contracts=[],ts=v=>typeof v==='string'&&/([zZ]|[+-]\d{2}:\d{2})$/.test(v)&&f(Date.parse(v))&&Date.parse(v)<=Date.parse(raw.asOf)+60000?v:null;
 for(const x of raw.contracts){const m=typeof x?.contract==='string'&&x.contract.match(/^([A-Z0-9.]+)(\d{6})([CP])(\d{8})$/);if(!m||m[1]!==raw.symbol||!date(x.expiry)||x.expiry!=='20'+m[2].slice(0,2)+'-'+m[2].slice(2,4)+'-'+m[2].slice(4)||x.type!==(m[3]==='C'?'call':'put')||x.strike!==Number(m[4])/1000||x.strike<=0||seen.has(x.contract))continue;seen.add(x.contract);
 const row={contract:x.contract,expiry:x.expiry,type:x.type,strike:x.strike,multiplier:null,quoteAt:ts(x.quoteAt),tradeAt:ts(x.tradeAt)};
 for(const k of ['bid','ask','iv','lastTradePrice','lastTradeSize']){let v=x[k];row[k]=(v!=null&&f(v)&&v>=0&&(k!=='lastTradeSize'||Number.isInteger(v)))?v:null}
 if(row.bid!=null&&row.ask!=null&&row.ask<row.bid)row.bid=row.ask=null;
 for(const k of ['volume','prevVolume','volumeTradeCount','oi']){let v=x[k];row[k]=(v!=null&&Number.isSafeInteger(v)&&v>=0)?v:null}
 row.volumeDate=date(x.volumeDate)&&x.volumeDate<=raw.collectionDateET?x.volumeDate:null;
 row.prevVolumeDate=date(x.prevVolumeDate)&&x.prevVolumeDate<=raw.collectionDateET?x.prevVolumeDate:null;
 row.oiDate=date(x.oiDate)&&x.oiDate<=raw.collectionDateET?x.oiDate:null;
 row.volumeVwap=f(x.volumeVwap)&&x.volumeVwap>0?x.volumeVwap:null;
 if(row.volume===null)row.volumeDate=null; if(row.oi===null)row.oiDate=null;
 const mdata=x.metadata,vd=x.dailyVolume,validD=d=>date(d)&&f(Date.parse(d))&&d<=raw.collectionDateET;
 if(mdata?.source==='Alpaca contract metadata'){
 row.datedOI=Number.isSafeInteger(mdata.oi)&&mdata.oi>=0&&validD(mdata.oiDate)?{value:mdata.oi,date:mdata.oiDate}:null;
 row.multiplier=Number.isSafeInteger(mdata.multiplier)&&mdata.multiplier>0?mdata.multiplier:null;
 }
 if(vd?.source==='Alpaca historical option bars'&&validD(vd.date)&&vd.date<raw.collectionDateET&&Number.isSafeInteger(vd.value)&&vd.value>=0)row.dailyVolume={value:vd.value,date:vd.date};
 contracts.push(row);
 }
 if(!contracts.length)throw Error('私有期权快照无有效合约');
 const u=raw.underlyingReference,t=Date.parse(u?.asOf),end=Date.parse(raw.asOf),valid=u?.symbol===raw.symbol&&u?.source==='Alpaca IEX latest trade'&&f(u.price)&&u.price>0&&f(t)&&t<=end&&end-t<=1800000&&u.sessionDate===raw.collectionDateET&&optionTradeDate(u.asOf)===u.sessionDate&&f(u.sessionOpen)&&f(u.sessionClose)&&u.sessionOpen<u.sessionClose&&t/1000>=u.sessionOpen&&t/1000<=u.sessionClose;
 const rc=raw.cache,cache=(rc&&(rc.state==='hit'||rc.state==='miss')&&f(rc.ttlSec)&&rc.ttlSec>0&&f(rc.ageSec)&&rc.ageSec>=0)?{state:rc.state,ttlSec:rc.ttlSec,ageSec:rc.ageSec}:null;
 const windows=Array.isArray(raw.windows)?raw.windows.filter(w=>w&&f(w.startDays)&&f(w.endDays)).map(w=>({startDays:w.startDays,endDays:w.endDays,capPerSide:f(w.capPerSide)?w.capPerSide:null,call:f(w.call)?w.call:null,put:f(w.put)?w.put:null,truncated:!!w.truncated,strikeRange:f(w.strikeRange?.min)&&f(w.strikeRange?.max)&&w.strikeRange.min>0&&w.strikeRange.max>=w.strikeRange.min?{min:w.strikeRange.min,max:w.strikeRange.max}:null})):[];
 return {symbol:raw.symbol,spot:valid?u.price:null,underlyingReference:valid?{price:u.price,asOf:u.asOf,source:u.source,sessionDate:u.sessionDate,sessionOpen:u.sessionOpen,sessionClose:u.sessionClose}:null,marketDate:null,collectionDateET:raw.collectionDateET,asOf:raw.asOf,source:'Alpaca Indicative',feed:'indicative',oiDate:null,scope:'partial',truncated:!!raw.truncated||windows.some(w=>w.truncated),windows,cache,contracts,
 anomalies:Array.isArray(raw.anomalies)?raw.anomalies.filter(a=>a&&typeof a.contract==='string'&&seen.has(a.contract)&&Number.isSafeInteger(a.volume)).slice(0,30):[],
 anomalyCount:Number.isSafeInteger(raw.anomalyCount)?raw.anomalyCount:0,
 volumeOi:raw.volumeOi&&typeof raw.volumeOi==='object'?{oiStatus:typeof raw.volumeOi.oiStatus==='string'?raw.volumeOi.oiStatus:null,currentVolumeCoverage:Number.isSafeInteger(raw.volumeOi.currentVolumeCoverage)?raw.volumeOi.currentVolumeCoverage:null,status:String(raw.volumeOi.status||'unavailable'),tradeDelayMin:15,oiDate:date(raw.volumeOi.oiDate)?raw.volumeOi.oiDate:null,totalVolume:Number.isSafeInteger(raw.volumeOi.totalVolume)?raw.volumeOi.totalVolume:null,volumeCoverage:Number.isSafeInteger(raw.volumeOi.volumeCoverage)?raw.volumeOi.volumeCoverage:null,oiCoverage:Number.isSafeInteger(raw.volumeOi.oiCoverage)?raw.volumeOi.oiCoverage:null}:null};
}
function optionCoverage(rows){const n=rows.length,count=k=>rows.filter(x=>x[k]!=null).length;return {n,quote:rows.filter(x=>f(x.bid)&&f(x.ask)).length,trade:count('tradeAt'),iv:count('iv'),volume:count('volume'),oi:count('oi')}}
function optionExpiryDays(expiry,reference){return date(expiry)&&date(reference)?Math.round((Date.parse(expiry)-Date.parse(reference))/86400000):null}
// Same-contract observations between two authorized snapshots, not trade flow.
function optionChanges(previous,current){
 if(!previous||!current||previous.symbol!==current.symbol||previous.feed!=='indicative'||current.feed!==previous.feed||!(Date.parse(previous.asOf)<Date.parse(current.asOf)))return null;
 const old=new Map(previous.contracts.map(x=>[x.contract,x])),rows=[];
 const mid=x=>f(x.bid)&&f(x.ask)&&x.bid>0&&x.ask>=x.bid?(x.bid+x.ask)/2:null;
 let matched=0;
 for(const x of current.contracts){const p=old.get(x.contract);if(!p)continue;matched++;
 const freshTrade=!!(x.tradeAt&&p.tradeAt&&Date.parse(x.tradeAt)>Date.parse(p.tradeAt)&&Date.parse(x.tradeAt)>Date.parse(previous.asOf)-30*60000&&Date.parse(x.tradeAt)<=Date.parse(current.asOf)&&Date.parse(current.asOf)-Date.parse(x.tradeAt)<=45*60000&&optionTradeDate(x.tradeAt)===current.collectionDateET);
 const a=mid(p),b=mid(x),quoteChanged=!!(p.quoteAt&&x.quoteAt&&Date.parse(x.quoteAt)>Date.parse(p.quoteAt)&&Date.parse(x.quoteAt)>Date.parse(previous.asOf)-30*60000&&Date.parse(x.quoteAt)<=Date.parse(current.asOf)&&Date.parse(current.asOf)-Date.parse(x.quoteAt)<=45*60000&&optionTradeDate(x.quoteAt)===current.collectionDateET);
 const pct=quoteChanged&&f(a)&&a>0&&f(b)?(b/a-1)*100:null;
 const spread=z=>{const m=mid(z);return f(m)&&m>0?(z.ask-z.bid)/m*100:null};
 const spreadBefore=spread(p),spreadAfter=spread(x);
 const ivChangePp=quoteChanged&&f(p.iv)&&f(x.iv)?(x.iv-p.iv)*100:null;
 const spreadChangePp=quoteChanged&&f(spreadBefore)&&f(spreadAfter)?spreadAfter-spreadBefore:null;
 const flags=[freshTrade?'new_latest_trade':null,f(pct)&&Math.abs(pct)>=10?'mid_change':null,
  f(ivChangePp)&&Math.abs(ivChangePp)>=2?'iv_change':null,
  f(spreadChangePp)&&spreadChangePp>=10?'spread_widening':null].filter(Boolean);
 if(flags.length)rows.push({...x,freshTrade,midChangePct:pct,ivChangePp,spreadBeforePct:spreadBefore,spreadAfterPct:spreadAfter,spreadChangePp,flags,flag:flags[0]});
 }
 return {previousAt:previous.asOf,currentAt:current.asOf,matched,previousCount:previous.contracts.length,currentCount:current.contracts.length,rows:rows.sort((a,b)=>Number(b.freshTrade)-Number(a.freshTrade)||Math.abs(b.ivChangePp??0)-Math.abs(a.ivChangePp??0)||Math.abs(b.midChangePct??0)-Math.abs(a.midChangePct??0))};
}
function optionTradeDate(ts){if(typeof ts!=='string'||!f(Date.parse(ts)))return null;try{const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ts)),get=k=>p.find(x=>x.type===k)?.value;return get('year')+'-'+get('month')+'-'+get('day')}catch{return null}}
// Price geometry only: an observed contract strike close to an existing technical zone.
// Not an independent confirmation of direction, positioning, or a historical signal.
function optionZoneOverlap(changes,day,week,price,sessionDate){
 if(!changes||!day||!date(sessionDate)||!date(day.date)||day.date>sessionDate||week&&(!date(week.date)||week.date>sessionDate)||optionTradeDate(changes.currentAt)!==sessionDate||!f(price)||price<=0||!f(day.ind?.atr)||day.ind.atr<=0)return [];
 const zones=confluence(day,week,price),tol=day.ind.atr*.25,out=[];
 for(const row of changes.rows){const ts=row.freshTrade?row.tradeAt:row.quoteAt;if(optionTradeDate(ts)!==sessionDate||!f(row.strike))continue;
 const zone=zones.map(z=>({z,d:Math.max(z.low-row.strike,0,row.strike-z.high)})).sort((a,b)=>a.d-b.d)[0];
 if(zone&&zone.d<=tol)out.push({contract:row.contract,expiry:row.expiry,type:row.type,strike:row.strike,tradeAt:row.freshTrade?row.tradeAt:null,observedAt:ts,flag:row.flag,zoneLow:zone.z.low,zoneHigh:zone.z.high,families:zone.z.families,labels:zone.z.labels,distanceATR:zone.d/day.ind.atr});
 }
 return out.sort((a,b)=>a.distanceATR-b.distanceATR);
}
// Indicative 30-day ATM variance interpolation, not VIX or an official IV index.
// Requires a verified spot; interpolates between nearby ATM expiries when
// bracketed, otherwise falls back to the nearest ATM expiry as a labelled estimate.
function optionIV30(c){
 if(!c||!f(c.spot)||c.spot<=0)return null;
 const ref=c.marketDate||c.collectionDateET;
 const points=[...new Set(c.contracts.map(x=>x.expiry))].map(expiry=>{
 const days=optionExpiryDays(expiry,ref),z=optionSummary(c,expiry);
 return {expiry,days,iv:z.iv,strike:z.atm};
 }).filter(x=>f(x.days)&&x.days>=3&&x.days<=75&&f(x.iv)&&x.iv>0&&f(x.strike)&&Math.abs(x.strike/c.spot-1)<=.06).sort((a,b)=>a.days-b.days);
 const exact=points.find(x=>x.days===30);
 if(exact)return {iv:exact.iv,lower:exact.expiry,upper:exact.expiry,method:'exact_30d_atm'};
 const lo=points.filter(x=>x.days<30).at(-1),hi=points.find(x=>x.days>30);
 if(!lo||!hi){const near=[...points].sort((a,b)=>Math.abs(a.days-30)-Math.abs(b.days-30))[0];return near?{iv:near.iv,lower:near.expiry,upper:near.expiry,method:'nearest_atm_estimate'}:null}
 const w=(30-lo.days)/(hi.days-lo.days),variance=((1-w)*lo.iv**2*lo.days+w*hi.iv**2*hi.days)/30;
 return {iv:Math.sqrt(variance),lower:lo.expiry,upper:hi.expiry,method:'atm_total_variance'};
}
// Contract-level completed daily volume and dated OI; never substitute a single print or another contract.
function contractVolOI(c,x){
 if(!c||!x||!c.contracts?.some(row=>row.contract===x.contract))return null;
 const ref=c.collectionDateET||c.marketDate;
 if(c.feed==='indicative'){
  if(Number.isSafeInteger(x.volume)&&x.volume>=0&&Number.isSafeInteger(x.oi)&&x.oi>0&&date(x.oiDate)&&date(x.volumeDate)&&(x.oiDate===x.volumeDate||(x.oiDate===x.prevVolumeDate&&x.oiDate<x.volumeDate)))
   return {value:x.volume/x.oi,date:x.oiDate,volumeDate:x.volumeDate,kind:'delayed_volume_dated_oi'};
  const v=x.dailyVolume,o=x.datedOI;
  if(!date(ref)||!date(v?.date)||!date(o?.date)||v.date!==o.date||v.date>=ref||!Number.isSafeInteger(v.value)||v.value<0||!Number.isSafeInteger(o.value)||o.value<=0)return null;
  return {value:v.value/o.value,date:v.date,kind:'completed_day'};
 }
 if(!date(ref)||c.oiDate!==ref||!Number.isSafeInteger(x.volume)||x.volume<0||!Number.isSafeInteger(x.oi)||x.oi<=0)return null;
 return {value:x.volume/x.oi,date:ref,kind:'dated_snapshot'};
}
function optionSampleStats(c){
 const pairs=new Map();
 for(const x of c.contracts){
  // Sample C/P and Vol/OI are completed-day pairs (dailyVolume + datedOI).
  // Cloud delayed volume/OI contracts have neither field; admitting them here
  // threw on dailyVolume.value and froze strategy rendering (pinned
  // current-research never updated). Their ratio is shown per contract instead.
  const r=contractVolOI(c,x);if(!r||r.kind!=='completed_day')continue;
  const key=x.expiry+'|'+x.strike+'|'+r.date,z=pairs.get(key)||{date:r.date};
  z[x.type]=x;pairs.set(key,z);
 }
 const all=[...pairs.values()].filter(x=>x.call&&x.put),date=all.map(x=>x.date).sort().at(-1);
 const same=all.filter(x=>x.date===date);if(!same.length)return null;
 const cv=same.reduce((a,x)=>a+x.call.dailyVolume.value,0),pv=same.reduce((a,x)=>a+x.put.dailyVolume.value,0);
 const oi=same.reduce((a,x)=>a+x.call.datedOI.value+x.put.datedOI.value,0);
 return {date,pairs:same.length,cp:pv>0?cv/pv:null,volOi:oi>0?(cv+pv)/oi:null};
}
function strategyOptionStats(c){
 if(!c)return null;
 const ref=c.collectionDateET||c.marketDate;
 const expiry=[...new Set(c.contracts.map(x=>x.expiry))].map(e=>({e,n:optionExpiryDays(e,ref)})).filter(x=>x.n!=null&&x.n>=7&&x.n<=60).sort((a,b)=>Math.abs(a.n-30)-Math.abs(b.n-30)||a.n-b.n)[0];
 if(!expiry)return {expiry:null,iv:null,cp:null,volOi:null,contracts:c.contracts.length};
 const z=optionSummary(c,expiry.e),vol=f(z.calls)&&f(z.puts)?z.calls+z.puts:null,oi=f(z.callOI)&&f(z.putOI)?z.callOI+z.putOI:null;
 const sample=c.feed==='indicative'?optionSampleStats(c):null;
 return {expiry:expiry.e,dte:expiry.n,iv:z.iv,sample,cp:f(z.calls)&&f(z.puts)&&z.puts>0?z.calls/z.puts:null,volOi:f(vol)&&f(oi)&&oi>0&&c.oiDate?vol/oi:null,contracts:c.contracts.filter(x=>x.expiry===expiry.e).length,oiDate:c.oiDate};
}
// Long-dated contract research, not a recommendation or liquidity guarantee.
function leapsResearch(c,expiry,side='all'){
 if(!c)return [];
 const ref=c.collectionDateET||c.marketDate;
 return c.contracts.filter(x=>x.expiry===expiry&&optionExpiryDays(x.expiry,ref)>=365&&(side==='all'||x.type===side)).map(x=>{
 const mid=f(x.bid)&&f(x.ask)&&x.bid>0&&x.ask>=x.bid?(x.bid+x.ask)/2:null;
 const spreadPct=f(mid)&&mid>0?(x.ask-x.bid)/mid*100:null;
 const spot=f(c.spot)&&c.spot>0&&alignedOptionQuote(c,x)?c.spot:null;
 const moneyness=f(spot)?(x.strike/spot-1)*100:null;
 const intrinsic=f(spot)?Math.max(0,x.type==='call'?spot-x.strike:x.strike-spot):null;
 const extrinsic=f(mid)&&f(intrinsic)&&mid>=intrinsic?mid-intrinsic:null;
 return {...x,dte:optionExpiryDays(x.expiry,ref),mid,spreadPct,moneyness,intrinsic,extrinsic};
 }).sort((a,b)=>a.strike-b.strike||a.type.localeCompare(b.type));
}
// Private snapshot calculations require option quotes in the same regular session and within 30 minutes of the IEX reference.
function alignedOptionQuote(c,x){
 if(c.feed!=='indicative')return true;
 const u=c.underlyingReference,t=Date.parse(x?.quoteAt),ref=Date.parse(u?.asOf);
 return !!u&&f(t)&&f(ref)&&t<=Date.parse(c.asOf)&&t/1000>=u.sessionOpen&&t/1000<=u.sessionClose&&Math.abs(t-ref)<=1800000;
}
function optionSummary(c,expiry){let rows=c.contracts.filter(x=>x.expiry===expiry),calls=rows.filter(x=>x.type==='call'),puts=rows.filter(x=>x.type==='put'),metricDate=k=>c.feed==='indicative'?rows.filter(x=>f(x[k])&&date(x[k+'Date'])).map(x=>x[k+'Date']).sort().at(-1):null,volumeDate=metricDate('volume'),oiDate=metricDate('oi'),sum=(a,k)=>{const v=a.filter(x=>f(x[k])&&(c.feed!=='indicative'||((k==='volume'?volumeDate:oiDate)&&x[k+'Date']===(k==='volume'?volumeDate:oiDate))));return v.length?v.reduce((s,x)=>s+x[k],0):null},cv=sum(calls,'volume'),pv=sum(puts,'volume'),co=sum(calls,'oi'),po=sum(puts,'oi'),oiMax=a=>{const v=a.filter(x=>f(x.oi)&&x.oi>0&&(c.feed!=='indicative'||(oiDate&&x.oiDate===oiDate)));return v.length?[...v].sort((x,y)=>y.oi-x.oi)[0].strike:null},by=new Map();for(const x of rows){let z=by.get(x.strike)||{strike:x.strike};z[x.type]=x;by.set(x.strike,z)}let levels=[...by.values()].sort((a,b)=>a.strike-b.strike),nearest=f(c.spot)&&c.spot>0?[...levels].sort((a,b)=>Math.abs(a.strike-c.spot)-Math.abs(b.strike-c.spot))[0]:null,nearEnough=!!nearest&&(c.feed!=='indicative'||Math.abs(nearest.strike/c.spot-1)<=.06),atm=nearEnough&&((nearest.call&&alignedOptionQuote(c,nearest.call))||(nearest.put&&alignedOptionQuote(c,nearest.put)))?nearest:null,mid=x=>f(x?.bid)&&f(x?.ask)&&x.bid>0&&x.ask>=x.bid?(x.bid+x.ask)/2:null,cm=alignedOptionQuote(c,atm?.call)?mid(atm?.call):null,pm=alignedOptionQuote(c,atm?.put)?mid(atm?.put):null;return {nearestStrike:nearest?.strike??null,atmReason:!f(c.spot)||c.spot<=0?'unverified_spot':!nearEnough?'atm_not_sampled':!atm?'unaligned_quote':null,calls:cv,puts:pv,callOI:co,putOI:po,volumeDate,oiDate,pcr:f(cv)&&cv>0&&f(pv)?pv/cv:null,callWall:oiMax(calls),putWall:oiMax(puts),atm:atm?.strike??null,iv:atm?(()=>{const v=[atm.call,atm.put].filter(x=>alignedOptionQuote(c,x)).map(x=>x?.iv).filter(x=>f(x)&&x>0);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null})():null,straddle:f(cm)&&f(pm)?cm+pm:null,levels}}
function optionImportBatch(raw){
 const batch=raw?.schema==='jt-options-bundle-v1';
 if(batch&&(raw.scope!=='personal_import'||!Array.isArray(raw.snapshots)||!raw.snapshots.length||raw.snapshots.length>32))throw Error('批量快照格式无效或为空');
 const rows=(batch?raw.snapshots:[raw]).map(x=>x?.feed==='indicative'?privateOptionChain(x):optionChain(x));
 const keys=new Set(),symbols=new Set();
 for(const c of rows){const key=c.symbol+'|'+Date.parse(c.asOf);if(keys.has(key))throw Error('重复期权快照');keys.add(key);symbols.add(c.symbol)}
 if(symbols.size>16)throw Error('最多导入16只股票');
 return rows.sort((a,b)=>Date.parse(a.asOf)-Date.parse(b.asOf));
}
return {analyse,stats,structure,gaps,zones,series,nearest,confluence,mergeLevels,labels,distance,optionChain,optionSummary,privateOptionChain,optionCoverage,optionExpiryDays,optionChanges,optionTradeDate,optionZoneOverlap,strategyOptionStats,contractVolOI,leapsResearch,optionIV30,optionImportBatch};
});
