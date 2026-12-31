(function(){
const O=window.OCM;
const pend=new Map(),extPend=new Map(),mediaPend=new Map();let seq=0;const L={};
O.on=(n,f)=>{(L[n]=L[n]||[]).push(f);return ()=>O.off(n,f)};
O.off=(n,f)=>{const a=L[n];if(!a)return;const i=a.indexOf(f);if(i>=0)a.splice(i,1)};
O.emit=(n,d)=>{(L[n]||[]).slice().forEach(f=>{try{f(d)}catch(e){console.error(n,e)}})};
window.OCEvent=(n,d)=>{
  if(n==='http'){finishHttp(d);return}
  if(n==='exthttp'){finishExtHttp(d);return}
  if(n==='media_cached'&&d&&d.id&&mediaPend.has(d.id)){const p=mediaPend.get(d.id);mediaPend.delete(d.id);p.res(d);return}
  if(n==='mediaNet'){finishMediaNet(d);return}
  (L[n]||[]).forEach(f=>{try{f(d)}catch(e){console.error(n,e)}})
};
O.dir='';
// api(method, path, body, {dir:false|string, timeout, raw})
const getCache=new Map();      // key -> {t, data}
const getInflight=new Map();   // key -> Promise
function cacheKey(path,opt){
  const d=opt.dir===false?'':(typeof opt.dir==='string'?opt.dir:O.dir);
  return d+'#'+path;
}
function cachedGet(method,path,body,opt){
  if(method!=='GET'||!opt.cache)return null;
  const ttl=opt.ttl||1000;
  const key=cacheKey(path,opt);
  const hit=getCache.get(key);
  if(hit&&Date.now()-hit.t<ttl)return Promise.resolve(hit.data);
  const inflight=getInflight.get(key);
  if(inflight)return inflight;
  const pr=rawApi(method,path,body,opt).then(data=>{
    getCache.set(key,{t:Date.now(),data});
    if(getCache.size>200){const now=Date.now();for(const [k,v] of getCache)if(now-v.t>30000)getCache.delete(k)}
    return data;
  }).finally(()=>getInflight.delete(key));
  getInflight.set(key,pr);
  return pr;
}
O.invalidateCache=prefix=>{
  if(!prefix){getCache.clear();return}
  for(const k of getCache.keys())if(k.includes('#'+prefix))getCache.delete(k);
};
O.api=(method,path,body,opt)=>{
  opt=opt||{};
  if(method!=='GET')O.invalidateCache('/file');
  const c=cachedGet(method,path,body,opt);
  return c||rawApi(method,path,body,opt);
};
function rawApi(method,path,body,opt){opt=opt||{};
  return new Promise((res,rej)=>{
  const id='r'+(++seq)+'_'+Date.now().toString(36);let p=path;
  if(opt.dir!==false){const d=typeof opt.dir==='string'?opt.dir:O.dir;if(d)p+=(p.includes('?')?'&':'?')+'directory='+encodeURIComponent(d)}
  const timer=setTimeout(()=>{if(pend.has(id)){pend.delete(id);rej(Object.assign(new Error(O.tr?O.tr('The server did not answer in time','Сервер не ответил вовремя'):'Сервер не ответил вовремя'),{net:true,code:'timeout'}))}},opt.timeout||60000);
  pend.set(id,{res,rej,raw:opt.raw,m:method,u:path,timer});
  try{OC.http(id,method,p,body==null?'':JSON.stringify(body))}catch(e){pend.delete(id);rej(e);return}
});
}
async function finishHttp(d){const p=pend.get(d.id);if(!p)return;pend.delete(d.id);clearTimeout(p.timer);
  if(d.err){p.rej(Object.assign(new Error(d.err),{status:0,net:true}));return}
  let text=d.body||'';
  if(d.file){try{text=await(await fetch('/_resp/'+d.id)).text()}catch(e){p.rej(e);return}finally{try{OC.drop(d.id)}catch{}}}
  let data=text;if(!p.raw&&text&&(d.ct||'').includes('json')){try{data=JSON.parse(text)}catch{}}
  if(d.status>=200&&d.status<300)p.res(data);
  else{if(d.status!==404&&d.status!==405)O.logErr('api',p.m+' '+String(p.u).split('?')[0]+' -> '+d.status+' '+((data&&data.data&&data.data.message)||(data&&data.message)||(typeof data==='string'?data.slice(0,160):'')),'');
  p.rej(Object.assign(new Error((data&&data.data&&data.data.message)||(data&&data.message)||(typeof data==='string'&&data.slice(0,200))||('HTTP '+d.status)),{status:d.status,data}))}}
async function finishExtHttp(d){const p=extPend.get(d.id);if(!p)return;extPend.delete(d.id);
  if(d.err&&!d.status){p.rej(Object.assign(new Error(d.err),{status:0,net:true}));return}
  let text=d.body||'';
  if(d.file){try{text=await(await fetch('/_resp/'+d.id)).text()}catch(e){p.rej(e);return}finally{try{OC.drop(d.id)}catch{}}}
  let data=text;
  if(text&&((d.ct||'').includes('json')||text.trim().startsWith('{')||text.trim().startsWith('['))){try{data=JSON.parse(text)}catch{}}
  p.res({ok:Boolean(d.ok||(d.status>=200&&d.status<300)),status:d.status||0,ct:d.ct||'',text,data});
}
O.extFetch=(url,opt)=>{opt=opt||{};
  const method=(opt.method||'GET').toUpperCase();
  const headers=opt.headers||{};
  const body=opt.body==null?'':(typeof opt.body==='string'?opt.body:JSON.stringify(opt.body));
  const ms=opt.timeout||15000;
  if(window.OC&&typeof OC.extHttp==='function'){
    return new Promise((res,rej)=>{
      const id='e'+(++seq)+'_'+Date.now().toString(36);
      extPend.set(id,{res,rej});
      try{OC.extHttp(id,method,url,JSON.stringify(headers),body)}catch(e){extPend.delete(id);rej(e);return}
      setTimeout(()=>{if(extPend.has(id)){extPend.delete(id);rej(new Error('Таймаут запроса к '+url))}},ms);
    });
  }
  const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),ms);
  return fetch(url,{method,headers,body:(method==='POST'||method==='PUT'||method==='PATCH')?body:undefined,signal:ctrl.signal})
    .then(async r=>{clearTimeout(t);const text=await r.text();let data=text;try{data=JSON.parse(text)}catch{};return{ok:r.ok,status:r.status,ct:r.headers.get('content-type')||'',text,data}})
    .catch(e=>{clearTimeout(t);throw e});
};
function finishMediaNet(d){const p=mediaPend.get(d.id);if(!p)return;mediaPend.delete(d.id);clearTimeout(p.timer);
  try{const r=JSON.parse(d.result||'{}');if(r.ok)p.res(r);else p.rej(Object.assign(new Error(r.err||('HTTP '+(r.status||0))),{status:r.status||0,data:r}))}
  catch(e){p.rej(e)}}
function mediaRequest(method,args,timeout){return mediaRequestC(method,args,timeout).promise}
function mediaRequestC(method,args,timeout){
  const id='m'+(++seq)+'_'+Date.now().toString(36);
  const promise=new Promise((res,rej)=>{
    if(!window.OC||typeof OC[method]!=='function'){rej(new Error('bridge '+method+' unavailable'));return}
    const timer=setTimeout(()=>{if(mediaPend.delete(id))rej(Object.assign(new Error('timeout'),{net:true}))},(timeout||60000)+10000);
    mediaPend.set(id,{res,rej,timer});
    try{OC[method](id,...args)}catch(e){clearTimeout(timer);mediaPend.delete(id);rej(e)}
  });
  return {promise,id};
}
// routes calls to methods that exist only in the full bridge; stays silent if the base omits them
const B=(name,fb,...args)=>{try{if(window.OC&&typeof OC[name]==='function')return OC[name](...args)}catch(_){}return fb};
const J=(s,fb)=>{try{return JSON.parse(s)}catch(_){return fb}};
let warpError='';
const warpAction=(name,...args)=>{
  try{
    if(!window.OC)throw new Error(O.tr('The native bridge is not initialised','Нативный мост не инициализирован'));
    if(typeof OC[name]!=='function')throw new Error(O.tr('Native method unavailable: ','Нативный метод недоступен: ')+name);
    OC[name](...args);
    warpError='';
    return true;
  }catch(e){
    warpError=String(e&&e.message||e);
    O.toast(O.tr('WARP error: ','Ошибка WARP: ')+warpError,3500);
    return false;
  }
};
// native helpers (sync, local)
const j=s=>{try{return JSON.parse(s)}catch{return null}};
O.native={
  ls:p=>j(OC.ls(p))||{err:'ls failed'},
  fs:(op,p,arg)=>j(OC.fs(op,p,arg||''))||{ok:false,err:'fs failed'},
  readText:p=>j(OC.readText(p))||{ok:false},
  writeText:(p,t)=>j(OC.writeText(p,t))||{ok:false},
  cfgRead:()=>OC.cfgRead(),cfgWrite:t=>j(OC.cfgWrite(t))||{ok:false},
  copy:t=>{try{OC.copy(t);O.toast('Скопировано',1200)}catch{}},share:t=>OC.share(t),open:u=>OC.openLink(u),
  openApp:t=>(window.OC&&OC.openApp?OC.openApp(t):false),
  preparePreview:p=>(window.OC&&OC.preparePreview?OC.preparePreview(p):''),
  notify:(kind,title,text)=>{try{if(window.OC&&OC.notify)OC.notify(kind,title,text)}catch(_){}},
  // While the voice chat is open the native side drops done/action/quota notifications and chimes.
  setVoiceChatActive:active=>{try{if(window.OC&&OC.setVoiceChatActive)OC.setVoiceChatActive(Boolean(active))}catch(_){}},
  state:()=>j(OC.state())||{},
  isOnline:()=>{try{return window.OC&&OC.isOnline?Boolean(OC.isOnline()):navigator.onLine!==false}catch{return navigator.onLine!==false}},
  pickPath:()=>{try{if(window.OC&&OC.pickPath)OC.pickPath()}catch{}},
  pickImage:()=>{try{if(window.OC&&OC.pickImage)OC.pickImage()}catch{}},
  cacheMedia:(src,filename)=>new Promise(res=>{
    if(!window.OC||typeof OC.cacheMediaImage!=='function'){res({ok:true,url:src,name:filename||'image.png'});return}
    const id='m'+(++seq)+'_'+Date.now().toString(36);
    mediaPend.set(id,{res});
    try{OC.cacheMediaImage(id,String(src||''),String(filename||'image.png'))}catch(e){mediaPend.delete(id);res({ok:false,error:e.message});return}
    setTimeout(()=>{if(mediaPend.has(id)){mediaPend.delete(id);res({ok:false,error:'timeout'})}},25000);
  }),
  saveImage:(src,filename)=>{try{if(window.OC&&OC.saveMediaImage)OC.saveMediaImage(String(src||''),String(filename||''))}catch{}},
  shareImage:(src,filename)=>{try{if(window.OC&&OC.shareImage)OC.shareImage(String(src||''),String(filename||''))}catch{}},
  notifyAction:(title,text,sid,qid)=>{try{if(window.OC&&OC.notifyAction)OC.notifyAction(title||'',text||'',sid||'',qid||'')}catch(_){}},
  autoBackupState:()=>J(B('autoBackupState',null),{})||{},
  autoBackupConfigure:(enabled,hours,password)=>J(B('autoBackupConfigure',null,!!enabled,hours|0,password||''),{ok:false})||{ok:false},
  autoBackupNow:password=>J(B('autoBackupNow',null,password||''),{ok:false})||{ok:false},
  backupProfileFull:(password,settingsJson)=>J(B('backupProfileFull',null,password||'',settingsJson||''),{ok:false})||{ok:false},
  gitRun:(dir,args)=>J(B('gitRun',null,dir||'',args||''),{ok:false})||{ok:false},
  checkpointCreate:(dir,label)=>J(B('checkpointCreate',null,dir||'',label||''),{ok:false})||{ok:false},
  checkpointList:()=>J(B('checkpointList',null),{ok:false,items:[]})||{ok:false,items:[]},
  checkpointRestore:(dir,sha)=>J(B('checkpointRestore',null,dir||'',sha||''),{ok:false})||{ok:false},
  startOverlay:()=>{},stopOverlay:()=>{},overlayState:()=>({}),setOverlayState:()=>{},
  sttStart:()=>{},sttStop:()=>{},sttAvailable:()=>false,callAudio:()=>{},
  netGet:(url,headers,timeout)=>J(B('netGet',null,url,JSON.stringify(headers||{}),timeout||20000),{ok:false,err:'bridge failed'})||{ok:false,err:'bridge failed'},
  netGetAsync:(url,headers,timeout)=>mediaRequest('netGetAsync',[url,JSON.stringify(headers||{}),timeout||20000],timeout||20000),
  netPostToFile:(url,headers,body,dest,timeout)=>J(B('netPostToFile',null,url,JSON.stringify(headers||{}),body||'',dest,timeout||180000),{ok:false})||{ok:false},
  netDownloadToFile:(url,headers,dest,timeout)=>J(B('netDownloadToFile',null,url,JSON.stringify(headers||{}),dest,timeout||180000),{ok:false})||{ok:false},
  netPostToFileAsync:(url,headers,body,dest,timeout)=>mediaRequest('netPostToFileAsync',[url,JSON.stringify(headers||{}),body||'',dest,timeout||180000],timeout||180000),
  netDownloadToFileAsync:(url,headers,dest,timeout)=>mediaRequest('netDownloadToFileAsync',[url,JSON.stringify(headers||{}),dest,timeout||180000],timeout||180000),
  writeDataUrlToFile:(data,dest)=>J(B('writeDataUrlToFile',null,data,dest),{ok:false})||{ok:false},
  writeDataUrlToFileAsync:(data,dest)=>mediaRequest('writeDataUrlToFileAsync',[data,dest],60000),
  readDataUrl:path=>mediaRequest('readDataUrl',[path],30000),
  netPostToFileC:(url,headers,body,dest,timeout)=>mediaRequestC('netPostToFileAsync',[url,JSON.stringify(headers||{}),body||'',dest,timeout||180000],timeout||180000),
  netDownloadToFileC:(url,headers,dest,timeout)=>mediaRequestC('netDownloadToFileAsync',[url,JSON.stringify(headers||{}),dest,timeout||180000],timeout||180000),
  netGetC:(url,headers,timeout)=>mediaRequestC('netGetAsync',[url,JSON.stringify(headers||{}),timeout||20000],timeout||20000),
  mediaNetCancel:id=>{try{if(window.OC&&OC.mediaNetCancel)OC.mediaNetCancel(id)}catch(_){}},
  voiceSampleStart:dest=>J(B('voiceSampleStart',null,dest),{ok:false})||{ok:false},
  voiceSampleStop:()=>J(B('voiceSampleStop',null),{ok:false})||{ok:false},
  notifyMedia:(title,text)=>{try{if(window.OC&&OC.notifyMedia)OC.notifyMedia(title||'',text||'')}catch(_){}},
  mediaServerStart:()=>{},mediaServerStop:()=>{},mediaAnswer:()=>{},
  ttsInit:(voice,rate,pitch)=>{try{if(window.OC&&OC.ttsSelect)OC.ttsSelect(voice||'irina')}catch(_){}},
  ttsSpeak:t=>{try{if(window.OC&&OC.ttsSpeak)OC.ttsSpeak(t||'',1)}catch(_){}},
  ttsStop:()=>{try{if(window.OC&&OC.ttsStop)OC.ttsStop()}catch(_){}},
  ttsConfigure:(voice)=>{try{if(window.OC&&OC.ttsSelect&&voice)OC.ttsSelect(voice)}catch(_){}},
  ttsVoices:()=>[{id:'irina',name:'Ирина (офлайн)'},{id:'dmitri',name:'Дмитрий (офлайн)'}],
  diagnose:()=>J(B('diagnose',null),{})||{},
  resourceStats:()=>J(B('resourceStats',null),{})||{},
  biometricAvailable:()=>Boolean(B('biometricAvailable',false)),
  haptic:kind=>{try{if(O.store.get('haptics',true)!==false&&window.OC&&OC.haptic)OC.haptic(kind||'light')}catch(_){}},
  biometricUnlock:(id,title)=>{try{if(window.OC&&OC.biometricUnlock)OC.biometricUnlock(id,title||'')}catch(_){}},
  securePut:(k,v)=>Boolean(B('securePut',false,k,v)),
  secureGet:k=>B('secureGet','',k)||'',
  secureRemove:k=>Boolean(B('secureRemove',false,k)),
  secureImportLegacy:o=>Boolean(B('secureImportLegacy',false,JSON.stringify(o||{}))),
  warpStatus:()=>J(B('warpStatus',null),{mode:'direct',activeMode:'direct',status:'idle',enabled:false})||{mode:'direct',activeMode:'direct',status:'idle',enabled:false},
  warpError:()=>warpError,
  warpRefreshGeo:()=>warpAction('warpRefreshGeo'),
  warpSetConfig:cfg=>warpAction('warpSetConfig',JSON.stringify(cfg||{})),
  warpRotate:sid=>warpAction('warpRotate',sid||''),
  warpClearBurned:()=>J(B('warpClearBurned',null),{})||{},
  warpImportWg:(name,conf)=>J(B('warpImportWg',null,name||'',conf||''),{ok:false})||{ok:false},
  warpSelectWg:id=>J(B('warpSelectWg',null,id||''),{})||{},
  warpDeleteWg:id=>J(B('warpDeleteWg',null,id||''),{})||{},
  openPreviewWindow:()=>false,
};
O.openUrl=u=>{if(/^https?:\/\//i.test(u)&&!/appassets\.androidplatform\.net/i.test(u))OC.openLink(u)};
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href]');if(!a)return;const u=a.getAttribute('href');e.preventDefault();if(/^https?:\/\//i.test(u))O.openUrl(u)});
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-copy]');if(!b)return;const pre=b.closest('.codeblock');if(pre)O.native.copy(pre.querySelector('pre').innerText)});
})();
