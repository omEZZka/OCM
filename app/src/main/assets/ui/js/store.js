(function(){
const O=window.OCM,api=O.api;
const bus=O.bus={h:{},on(n,f){(this.h[n]=this.h[n]||[]).push(f);return()=>this.off(n,f)},off(n,f){const a=this.h[n];if(!a)return;const i=a.indexOf(f);if(i>=0)a.splice(i,1)},emit(n,...a){(this.h[n]||[]).slice().forEach(f=>{try{f(...a)}catch(e){console.error(n,e)}})}};
const S=O.S={dir:'',sessions:[],childSessions:{},sid:null,status:{},unread:O.store.get('session_unread',{}),perms:[],questions:[],todos:{},diffs:{},
  providers:[],defaults:{},agents:[],commands:[],cfg:{},agent:'build',model:null,variant:null,mcp:{},lsp:[],branch:'',
  offline:false,up:false,gstatus:{},account:{email:null,checked:false},opts:Object.assign({thinking:true,details:true,theme:'light',accent:'auto',fs:14,glass:true,anim:true,reveal:true,aura:true},O.store.get('opts',{}))};
// тема по умолчанию идёт за временем телефона: днём светлая, с 21:00 до 7:00 тёмная
if((S.opts.themeV||0)<4){S.opts.theme='auto';S.opts.themeV=4;delete S.opts.themeUntil}
const activeWork=new Set(),seenUnreadMsgs=new Map();
const rootSid=sid=>{let cur=sid,seen=new Set();while(cur&&S.childSessions&&S.childSessions[cur]&&!seen.has(cur)){seen.add(cur);cur=S.childSessions[cur].parentID}return cur||sid};
const isViewing=sid=>!!(sid&&sid===S.sid&&(!O.getTab||O.getTab()==='chat'||innerWidth>=820)&&!document.hidden);
O.isSessionBusy=sid=>{const st=S.status&&S.status[sid];if(st&&st.type!=='idle')return true;return Object.values(S.childSessions||{}).some(c=>c.parentID===sid&&S.status&&S.status[c.id]&&S.status[c.id].type!=='idle')};
O.hasUnreadMessages=sid=>Number((S.unread&&S.unread[sid])||0);
O.markSessionUnread=(sid,msgId)=>{
  const rsid=rootSid(sid);
  if(!rsid||isViewing(rsid))return;
  if(msgId){
    let set=seenUnreadMsgs.get(rsid);
    if(!set){set=new Set();seenUnreadMsgs.set(rsid,set)}
    if(set.has(msgId))return;
    set.add(msgId);
  }else if(Number(S.unread[rsid]||0)>0){
    bus.emit('sessions');
    return;
  }
  S.unread[rsid]=Number(S.unread[rsid]||0)+1;
  O.store.set('session_unread',S.unread);
  bus.emit('sessions');
};
O.markSessionRead=sid=>{
  const rsid=rootSid(sid);
  if(!rsid)return;
  seenUnreadMsgs.delete(rsid);
  if(!S.unread||!S.unread[rsid])return;
  delete S.unread[rsid];
  O.store.set('session_unread',S.unread);
  bus.emit('sessions');
};
const THEME_ACCENTS={opencode:'#a1a1aa',light:'#52525b'};
const parseHex=hex=>{
  const m=/^#([0-9a-f]{6})$/i.exec(String(hex||'').trim());
  if(!m)return null;
  const n=parseInt(m[1],16);
  return{r:(n>>16)&255,g:(n>>8)&255,b:n&255,hex:'#'+m[1].toLowerCase()};
};
const mixHex=(c,target,amt)=>{
  const mix=(a,b)=>Math.max(0,Math.min(255,Math.round(a+(b-a)*amt)));
  const r=mix(c.r,target.r),g=mix(c.g,target.g),b=mix(c.b,target.b);
  return '#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('');
};
const relLum=c=>{
  const ch=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};
  return 0.2126*ch(c.r)+0.7152*ch(c.g)+0.0722*ch(c.b);
};
// Ночь: с 21:00 до 07:00 по местному времени.
O.isNight=()=>{const hr=new Date().getHours();return hr>=21||hr<7};
// кнопка в меню меняет тему до следующей смены дня и ночи, потом тема снова идёт за часами
const nextSwitch=()=>{const d=new Date(),h=d.getHours();d.setHours(h<7?7:h<21?21:31,0,0,0);return d.getTime()};
O.setThemeTemp=t=>{S.opts.theme=t;S.opts.themeUntil=nextSwitch();O.saveOpts()};
O.effectiveTheme=()=>{
  if(S.opts&&S.opts.themeUntil&&Date.now()>=S.opts.themeUntil){S.opts.theme='auto';delete S.opts.themeUntil}
  const t=(S.opts&&S.opts.theme)||'auto';return t==='auto'?(O.isNight()?'opencode':'light'):t};
const followClock=()=>{if(S.opts&&document.documentElement.dataset.theme!==O.effectiveTheme())O.applyAppearance()};
setInterval(followClock,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)followClock()});
O.resolveAccentHex=()=>{
  const raw=S.opts&&S.opts.accent;
  if(raw&&raw!=='auto'&&parseHex(raw))return parseHex(raw).hex;
  const et=O.effectiveTheme();
  if(et!=='light'&&et!=='opencode'&&O.themeById){try{const ti=O.themeById(et);if(ti&&ti.acc)return ti.acc}catch(_){}}
  return THEME_ACCENTS[et]||'#a1a1aa';
};
O.applyAppearance=()=>{
  const theme=O.effectiveTheme();
  let packT=null;
  if(theme!=='light'&&theme!=='opencode'&&O.themeById){try{packT=O.themeById(theme)}catch(_){}}
  const isLight=theme==='light'||!!(packT&&packT.light);
  const root=document.documentElement;
  root.dataset.theme=theme;
  root.dataset.lcg='off';   // жидкое стекло убрано: все поверхности плотные
  root.dataset.anim=S.opts.anim===false?'off':'on';root.dataset.aura=S.opts.aura===false?'off':'on';
  root.style.setProperty('--fs',((S.opts&&S.opts.fs)||14)+'px');
  const raw=parseHex(O.resolveAccentHex())||{r:161,g:161,b:170,hex:'#a1a1aa'};
  const packAcc=!!(packT&&packT.acc);
  const lum=relLum(raw);
  root.style.setProperty('--frost',String(Math.max(78,S.opts.frost||90)/100));
  const custom=S.opts.accent!=='auto'||packAcc;
  root.style.setProperty('--lc-pr',custom?raw.hex:'');
  root.style.setProperty('--lc-op',custom?(lum>.179?'#08080a':'#fff'):'');
  // Ensure primary fill contrast and legible accent text on both light and obsidian dark themes
  let textAcc=raw.hex;
  if(isLight&&lum>0.42)textAcc=mixHex(raw,{r:15,g:23,b:42},0.48);
  else if(!isLight&&lum<0.18)textAcc=mixHex(raw,{r:226,g:232,b:240},0.55);
  const priFg=lum>0.36?'#0d0d0f':'#f4f4f5';
  root.style.setProperty('--acc',textAcc);
  root.style.setProperty('--accent',textAcc);
  root.style.setProperty('--pri',raw.hex);
  root.style.setProperty('--pri-fg',priFg);
  root.style.setProperty('--acc-soft',`rgba(${raw.r},${raw.g},${raw.b},${isLight?0.12:0.14})`);
  root.style.setProperty('--acc-border',`rgba(${raw.r},${raw.g},${raw.b},${isLight?0.34:0.32})`);
  root.style.setProperty('--acc-ring',`rgba(${raw.r},${raw.g},${raw.b},0.28)`);
  // Цвет значков системных панелей и фон окна — под тему.
  try{if(window.OC&&OC.setTheme&&O._nativeTheme!==theme){O._nativeTheme=theme;OC.setTheme(!isLight)}}catch(e){}
};
// Отступы системных панелей и выреза приходят из Android (edge-to-edge), в CSS это --sai-* и --kb
O.setInsets=d=>{if(!d)return;const r=document.documentElement.style;
  r.setProperty('--sai-t',(d.t||0)+'px');r.setProperty('--sai-b',(d.b||0)+'px');
  r.setProperty('--sai-l',(d.l||0)+'px');r.setProperty('--sai-r',(d.r||0)+'px');r.setProperty('--kb',(d.kb||0)+'px')};
try{if(window.OC&&OC.insets)O.setInsets(JSON.parse(OC.insets()))}catch(e){}
O.saveOpts=()=>{O.store.set('opts',S.opts);O.applyAppearance()};
window.addEventListener('online',()=>bus.emit('conn'));
window.addEventListener('offline',()=>bus.emit('conn'));

// ---- IndexedDB key/value cache (cached reading) ----
let dbp;const db=()=>dbp||(dbp=new Promise((res,rej)=>{const r=indexedDB.open('ocm',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}));
O.kv={async get(k){try{const d=await db();return await new Promise(res=>{const q=d.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>res(undefined)})}catch{return undefined}},
  async set(k,v){try{const d=await db();await new Promise(res=>{const t=d.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=res;t.onerror=res;t.onabort=res})}catch{}}};

// ---- message store ----
const M=new Map();
O.msgs=sid=>{let x=M.get(sid);if(!x){x={list:[],idx:new Map()};M.set(sid,x)}return x};
const cmp=(a,b)=>a.info.id<b.info.id?-1:a.info.id>b.info.id?1:0;
O.upsertMsg=info=>{const s=O.msgs(info.sessionID);let m=s.idx.get(info.id);
  if(m)m.info=info;else{m={info,parts:[]};s.idx.set(info.id,m);s.list.push(m);if(s.list.length>1&&cmp(s.list[s.list.length-2],m)>0)s.list.sort(cmp)}return m};
O.upsertPart=part=>{const s=O.msgs(part.sessionID);let m=s.idx.get(part.messageID);
  if(!m)m=O.upsertMsg({id:part.messageID,sessionID:part.sessionID,role:'assistant',time:{created:Date.now()}});
  if(m.local){m.parts=[];m.local=false}
  const i=m.parts.findIndex(p=>p.id===part.id);
  if(i>=0){
    const prev=m.parts[i];
    const done=Boolean(part.time&&part.time.end);
    // Prevent stale/polling snapshots from truncating live streamed text or reasoning
    if(!done&&(part.type==='text'||part.type==='reasoning')){
      const prevTxt=String(prev.text||prev.reasoning||prev.thinking||'');
      const nextTxt=String(part.text||part.reasoning||part.thinking||'');
      if(prevTxt.length>nextTxt.length&&prevTxt.startsWith(nextTxt)){
        part=Object.assign({},part,{text:prevTxt});
        if(part.type==='reasoning')part.reasoning=prev.reasoning||prevTxt;
      }else if(prevTxt.length>nextTxt.length&&!nextTxt.trim()){
        part=Object.assign({},part,{text:prevTxt});
        if(part.type==='reasoning')part.reasoning=prev.reasoning||prevTxt;
      }
    }
    m.parts[i]=part;
  }else{m.parts.push(part);if(m.parts.length>1&&m.parts[m.parts.length-2].id>part.id)m.parts.sort((a,b)=>a.id<b.id?-1:1)}return m};
O.visibleMsgs=sid=>{const s=O.msgs(sid),ses=S.sessions.find(x=>x.id===sid)||O.child(sid),rv=ses&&ses.revert&&ses.revert.messageID;
  return rv?s.list.filter(m=>m.info.id<rv):s.list};
O.child=sid=>S.childSessions&&S.childSessions[sid];
const saveMsgs=O.debounce(sid=>{const l=O.msgs(sid).list.slice(-250).map(m=>({info:m.info,parts:m.parts}));O.kv.set('msgs:'+sid,l)},2000);

// ---- server events ----
let liveSyncTimer=null;
O.syncSessionMessages=async(sid)=>{
  if(!sid||sid!==S.sid)return;
  try{
    const arr=await api('GET','/session/'+sid+'/message',null,{timeout:15000});
    if(!Array.isArray(arr))return;
    // Incremental update: touch only messages whose content really changed.
    // (A full 'open' re-render every poll rebuilt the whole chat and replayed
    // the message-in animation -> visible jitter after sending.)
    const changed=[];
    for(const m of arr){
      const mm=O.upsertMsg(m.info);
      if(Array.isArray(m.parts)){
        for(const pt of m.parts) O.upsertPart(pt);
      }
      const sig=(mm.info.time&&mm.info.time.completed||0)+'#'+mm.parts.map(p=>p.id+':'+(p.text?p.text.length:(p.reasoning?String(p.reasoning).length:0))+':'+(p.state&&p.state.status||'')).join('|');
      if(mm._sig!==sig){mm._sig=sig;changed.push(mm)}
    }
    changed.forEach(mm=>bus.emit('msg',sid,mm));
    saveMsgs(sid);
  }catch(e){}
};
O.startLiveSync=(sid)=>{
  if(liveSyncTimer)return;
  liveSyncTimer=setInterval(async()=>{
    if(!S.sid){O.stopLiveSync();return}
    try{
      const stMap=await api('GET','/session/status',null,{timeout:4000});
      if(stMap){
        for(const k in stMap)S.status[k]=stMap[k];
        if(!stMap[S.sid]||stMap[S.sid].type==='idle'){
          S.status[S.sid]={type:'idle'};
          bus.emit('status',S.sid);
          O.stopLiveSync();
          O.syncSessionMessages(S.sid);
          return;
        }
      }
    }catch(_){}
    const st=S.status[S.sid];
    if(!st||st.type==='idle'){O.stopLiveSync();return}
    O.syncSessionMessages(S.sid);
  },3000);
};
O.stopLiveSync=()=>{
  if(liveSyncTimer){clearInterval(liveSyncTimer);liveSyncTimer=null;}
};

O.onServerEvent=raw=>{let o;try{o=JSON.parse(raw)}catch{return}
  const ev=o.payload||o,p=ev.properties||{};
  const targetSid=p.sessionID||(p.info&&p.info.sessionID)||(p.part&&p.part.sessionID);
  if(o.directory&&o.directory!=='global'&&S.dir&&o.directory!==S.dir&&targetSid!==S.sid&&!/^(permission|question)\./.test(ev.type))return;
  if(O.hidden){                                        // служебные сессии «OCM: …» не показываем
    const i=p.info;
    if(i&&/^session\./.test(ev.type)&&/^OCM:/.test(i.title||''))O.hidden.add(i.id);
    if(O.hidden.has(targetSid)||(i&&O.hidden.has(i.id)))return;
  }
  switch(ev.type){
  case'server.connected':S.up=true;bus.emit('conn');break;
  case'session.created':case'session.updated':{const i=p.info;if(!i)break;
    if(i.parentID){(S.childSessions=S.childSessions||{})[i.id]=i;bus.emit('sessions');if(i.parentID===S.sid)bus.emit('session');break}
    const k=S.sessions.findIndex(x=>x.id===i.id);if(k>=0)S.sessions[k]=i;else S.sessions.unshift(i);
    S.sessions.sort((a,b)=>b.time.updated-a.time.updated);bus.emit('sessions');if(i.id===S.sid)bus.emit('session');break}
  case'session.deleted':{const did=p.info&&p.info.id;S.sessions=S.sessions.filter(x=>x.id!==did);if(did&&S.unread&&S.unread[did]){delete S.unread[did];O.store.set('session_unread',S.unread)}bus.emit('sessions');if(did===S.sid){S.sid=null;bus.emit('open',null)}break}
  case'session.status':
    S.status[p.sessionID]=p.status;
    if(p.status&&p.status.type!=='idle')activeWork.add(p.sessionID);
    bus.emit('status',p.sessionID);
    if(p.sessionID===S.sid&&p.status&&p.status.type!=='idle')O.startLiveSync(p.sessionID);
    break;
  case'session.idle':{
    S.status[p.sessionID]={type:'idle'};
    if(activeWork.has(p.sessionID)){activeWork.delete(p.sessionID);O.markSessionUnread(p.sessionID)}
    bus.emit('status',p.sessionID);bus.emit('idle',p.sessionID);
    if(p.sessionID===S.sid){O.stopLiveSync();O.syncSessionMessages(p.sessionID)}
    break}
  case'session.error':bus.emit('serror',p);break;
  case'session.diff':S.diffs[p.sessionID]=p.diff||[];bus.emit('diff',p.sessionID);break;
  case'message.updated':{const m=O.upsertMsg(p.info);if(p.info&&p.info.role==='assistant')O.markSessionUnread(p.info.sessionID,p.info.id);bus.emit('msg',p.info.sessionID,m);saveMsgs(p.info.sessionID);break}
  case'message.removed':{const s=O.msgs(p.sessionID);s.list=s.list.filter(m=>m.info.id!==p.messageID);s.idx.delete(p.messageID);bus.emit('msg-removed',p.sessionID,p.messageID);break}
  case'message.part.updated':{const m=O.upsertPart(p.part);if(m&&m.info&&m.info.role==='assistant')O.markSessionUnread(p.part.sessionID,m.info.id);bus.emit('part',p.part.sessionID,m,p.part);saveMsgs(p.part.sessionID);break}
  case'message.part.delta':{
    const s=O.msgs(p.sessionID);let m=s.idx.get(p.messageID);
    if(!m)m=O.upsertMsg({id:p.messageID,sessionID:p.sessionID,role:'assistant',time:{created:Date.now()}});
    let pt=m.parts.find(x=>x.id===p.partID);
    const isThink=(p.field==='reasoning'||p.field==='thinking'||(pt&&pt.type==='reasoning'));
    if(!pt){
      pt={id:p.partID,sessionID:p.sessionID,messageID:p.messageID,type:isThink?'reasoning':'text',text:'',time:{start:Date.now()}};
      if(p.field)pt[p.field]='';
      m.parts.push(pt);
    }
    const f=p.field||'text';
    const chunk=typeof p.delta==='string'?p.delta:'';
    if(chunk){
      pt[f]=(pt[f]||'')+chunk;
      if(isThink){
        pt.type='reasoning';
        if(f!=='text')pt.text=(pt.text||'')+chunk;
        else pt.text=pt[f];
      }
    }
    if(m.info&&m.info.role==='assistant')O.markSessionUnread(p.sessionID,m.info.id);
    bus.emit('part',p.sessionID,m,pt);break}
  case'message.part.removed':{const m=O.msgs(p.sessionID).idx.get(p.messageID);if(m){m.parts=m.parts.filter(x=>x.id!==p.partID);bus.emit('part-removed',p.sessionID,m,p.partID)}break}
  case'permission.updated':case'permission.asked':{
    const q=normPerm(p);
    if(O.store.get('allowAllPermissions',false)){
      if(!S.autoAllowPending)S.autoAllowPending=new Set();
      if(!S.autoAllowPending.has(q.id)){
        S.autoAllowPending.add(q.id);
        O.autoApprove(q).catch(()=>{
          if(!S.perms.some(x=>x.id===q.id))S.perms.push(q);
          bus.emit('perm');
        }).finally(()=>S.autoAllowPending.delete(q.id));
      }
    }else if(!S.perms.some(x=>x.id===q.id))S.perms.push(q);
    bus.emit('perm');break}
  case'permission.replied':{const id=p.permissionID||p.requestID||p.id;S.perms=S.perms.filter(x=>x.id!==id);bus.emit('perm');break}
  case'question.asked':{if(!S.questions.some(x=>x.id===p.id))S.questions.push(p);bus.emit('perm');break}
  case'question.replied':case'question.rejected':{const id=p.requestID||p.id;S.questions=S.questions.filter(x=>x.id!==id);bus.emit('perm');break}
  case'todo.updated':S.todos[p.sessionID]=p.todos||[];bus.emit('todo',p.sessionID);break;
  case'file.edited':case'file.watcher.updated':bus.emit('files');break;
  case'vcs.branch.updated':S.branch=p.branch||'';bus.emit('vcs');break;
  case'mcp.tools.changed':case'lsp.updated':bus.emit('statuspanel');break;
  case'pty.exited':case'pty.deleted':bus.emit('pty',p);break}};
const normPerm=p=>({id:p.id,sessionID:p.sessionID,title:p.title||p.permission||p.type||'Разрешение',patterns:[].concat(p.patterns||p.pattern||[]),metadata:p.metadata||{},tool:p.tool,raw:p});

// Brief SSE drops (app frozen in background for a second) must not flash the reconnect banner:
// delay it, cancel when the stream comes back.
let upT=null;
O.on('sse',d=>{if(d.t==='data')O.onServerEvent(d.d);else if(d.t==='open'){if(upT){clearTimeout(upT);upT=null}S.up=true;bus.emit('conn')}
  else if(d.t==='close'){S.up=false;if(!upT)upT=setTimeout(()=>{upT=null;if(!S.up)bus.emit('conn')},5000)}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(!S.up){try{OC.sseStart()}catch(e){}}if(isViewing(S.sid))O.markSessionRead(S.sid)}});

// Подписка Go в приложении не продаётся и не показывается; бесплатные модели Zen — провайдер 'opencode'.
const notGo=p=>p.id!=='opencode-go';

// ---- Hyxem: захардкоженный провайдер рядом с бесплатными моделями Zen ----
// Ключ не встроен: его вводит пользователь, пока ключа нет — модели не выбираются.
const HYXEM_BASE_URL='https://api.hyxem.xyz/v1';
const HYXEM_MODEL_IDS=['deepseek-v4.1-flash-1017','deepseek-v4.1-flash-1214','glm-5.4','qwen4-max','kimi-k3.1-pro','minimax-m4','gpt-6.2-sol','gemini-4-carbon','gemini-4-neon','claude-opus-5.5','gpt-6.3-astra','claude-fable-5.2','claude-opus-5.6'];
O.HYXEM={id:'hyxem',name:'Hyxem',baseURL:HYXEM_BASE_URL,modelIDs:HYXEM_MODEL_IDS.slice()};
O.hyxemModels=()=>Object.fromEntries(HYXEM_MODEL_IDS.map(id=>[id,{id,name:id,attachment:true,temperature:true,tool_call:true,cost:{input:0,output:0},limit:{context:128000,output:8192}}]));
O.hyxemHasKey=()=>{
  try{
    const a=O.native&&O.native.readText?O.native.readText('/root/.local/share/opencode/auth.json'):null;
    if(a&&a.ok&&a.text){const o=JSON.parse(a.text||'{}'),k=o&&o.hyxem&&o.hyxem.key;if(k&&String(k).trim()&&!/^(dummy|sk-local|ollama)$/.test(String(k).trim()))return true}
  }catch(_){}
  try{
    const c=O.readCfgObj&&O.readCfgObj(),prov=c&&c.provider&&c.provider.hyxem,k=prov&&prov.options&&prov.options.apiKey;
    if(k&&String(k).trim()&&!/^(dummy|sk-local|ollama)$/.test(String(k).trim()))return true;
  }catch(_){}
  return false;
};
O.hyxemInject=()=>{
  if(!Array.isArray(S.providers))S.providers=[];
  let p=S.providers.find(x=>x&&x.id==='hyxem');
  if(!p){p={id:'hyxem',name:'Hyxem',source:'config',models:{}};S.providers.push(p)}
  p.name='Hyxem';p.models=p.models||{};
  for(const [id,m] of Object.entries(O.hyxemModels()))if(!p.models[id])p.models[id]=m;
};
O.hyxemProviderDef=(key,shimUrl)=>{
  const k=String(key||'').trim();
  const shim=String(shimUrl||'').trim().replace(/\/+$/,'');
  const local=/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/v1)?$/i.test(shim);
  const baseURL=local?(/\/v1$/i.test(shim)?shim:shim+'/v1'):HYXEM_BASE_URL;
  const options={baseURL,apiKey:k};
  if(baseURL!==HYXEM_BASE_URL)options.upstreamBaseURL=HYXEM_BASE_URL;
  return {name:'Hyxem',npm:'@ai-sdk/openai-compatible',options,models:O.hyxemModels()};
};
O.hyxemSaveKey=async key=>{
  const k=String(key||'').trim();
  if(!k)throw new Error('Вставь API-ключ');
  let shim='';
  try{shim=window.OC&&OC.shimUrl?OC.shimUrl():''}catch(_){}
  const def=O.hyxemProviderDef(k,shim);
  const res=await O.saveProviderConfig('hyxem',def,k);
  try{await O.loadMeta({preserveSelection:true})}catch(_){}
  O.hyxemInject();
  bus.emit('meta');
  return res;
};
// ---- loaders (network first, IndexedDB fallback) ----
O.loadMeta=async({previewProvider,preserveSelection=false}={})=>{
  if(previewProvider){
    const results=await Promise.allSettled(['/config/providers','/provider'].map(path=>api('GET',path,null,{timeout:15000})));
    let catalog=null;
    for(const {value} of results){
      const providers=value?.all||value?.providers;
      if(!Array.isArray(providers))continue;
      const models=providers.find(p=>p.id===previewProvider)?.models;
      if(models&&typeof models==='object'&&!Array.isArray(models))catalog={...catalog,...models};
    }
    if(!catalog&&results.every(r=>r.status==='rejected'))throw new Error('Сервер недоступен. Проверьте подключение и повторите поиск.');
    return catalog;
  }
  const [cp,ag,cm,cf,pr,br]=await Promise.allSettled([api('GET','/config/providers'),api('GET','/agent'),api('GET','/command'),api('GET','/config'),api('GET','/project',null,{dir:false}),api('GET','/vcs')]);
  if(cp.status==='fulfilled'){S.providers=(cp.value.providers||[]).filter(notGo);S.defaults=cp.value.default||{};O.kv.set('providers',cp.value)}
  else{const c=await O.kv.get('providers');if(c){S.providers=(c.providers||[]).filter(notGo);S.defaults=c.default||{}}}
  O.hyxemInject();
  if(ag.status==='fulfilled'){S.agents=ag.value;O.kv.set('agents',ag.value)}else S.agents=(await O.kv.get('agents'))||[];
  if(cm.status==='fulfilled'){S.commands=cm.value;O.kv.set('commands',cm.value)}else S.commands=(await O.kv.get('commands'))||[];
  if(cf.status==='fulfilled'){S.cfg=cf.value;O.kv.set('cfg',cf.value)}else S.cfg=(await O.kv.get('cfg'))||{};
  S.projects=pr.status==='fulfilled'?pr.value:((await O.kv.get('projects'))||[]);
  if(pr.status==='fulfilled')O.kv.set('projects',pr.value);
  if(br.status==='fulfilled')S.branch=br.value&&br.value.branch||'';
  if(!preserveSelection||!S.model)O.pickDefaults();
  bus.emit('meta');return cp.status==='fulfilled'};
O.readCfgObj=()=>{
  const t=(O.native&&O.native.cfgRead?O.native.cfgRead():'')||'';
  let obj={};
  try{if(t&&t.trim())obj=O.parseJsonc(t)}catch(_){}
  if(!obj||typeof obj!=='object'||Array.isArray(obj))obj={};
  obj.provider=obj.provider||{};
  return obj;
};
O.saveProviderConfig=async(pid,provDef,apiKey,{appendOnly=false,selected}={})=>{
  const obj=O.readCfgObj();
  const hadPrev=Boolean(obj.provider&&obj.provider[pid]);
  let patch=provDef;
  if(appendOnly){
    const prev=obj.provider[pid]||{},models=prev.models||{};
    const ids=(selected||Object.keys(provDef.models||{})).filter(id=>!Object.hasOwn(models,id)&&Object.hasOwn(provDef.models,id));
    const additions=Object.fromEntries(ids.map(id=>[id,provDef.models[id]]));
    patch={models:additions};
    if(provDef.whitelist)patch.whitelist=[...new Set([...(prev.whitelist||[]),...provDef.whitelist])];
    provDef={...prev,...patch,models:{...models,...additions}};
  }
  const fullObj=Object.assign({},obj,{provider:Object.assign({},obj.provider,{[pid]:provDef})});

  // Remove previous entry on disk first so PATCH /global/config replaces models cleanly and invalidates cachedGlobal
  if(hadPrev&&!appendOnly){
    const cleanObj=Object.assign({},obj,{provider:Object.assign({},obj.provider)});
    delete cleanObj.provider[pid];
    const pw=O.native.cfgWrite(JSON.stringify(cleanObj,null,2));
    if(!pw.ok)throw new Error(pw.err||'Ошибка записи конфигурации');
  }

  let hotLoaded=false;
  if(S.up){
    try{
      await api('PATCH','/global/config',{provider:{[pid]:patch}},{dir:false,timeout:10000});
      hotLoaded=true;
    }catch(_){}
  }

  if(!hotLoaded){
    const w=O.native.cfgWrite(JSON.stringify(fullObj,null,2));
    if(!w.ok)throw new Error(w.err||'Ошибка записи конфигурации');
  }

  if(!appendOnly&&apiKey)try{await api('PUT','/auth/'+pid,{type:'api',key:apiKey})}catch(_){}
  try{await api('POST','/instance/dispose',null)}catch(_){}
  await new Promise(r=>setTimeout(r,300));
  const live=await O.loadMeta({preserveSelection:appendOnly});
  if(appendOnly&&selected)return {loaded:!!live&&selected.every(id=>!!O.modelInfo(pid,id))};
  const loadedProv=S.providers.find(p=>p.id===pid&&p.models&&Object.keys(p.models).length>0);
  if(loadedProv)return{loaded:true};

  if(!appendOnly)O.native.cfgWrite(JSON.stringify(fullObj,null,2));
  return{loaded:false};
};
O.removeProviderConfig=async pid=>{
  const cc=O.readCfgObj();
  const existed=Boolean(cc.provider&&cc.provider[pid]);
  delete cc.provider[pid];
  try{
    const ar=O.native.readText('/root/.local/share/opencode/auth.json');
    if(ar&&ar.ok&&ar.text){
      const ao=JSON.parse(ar.text||'{}');
      if(ao[pid]){delete ao[pid];O.native.writeText('/root/.local/share/opencode/auth.json',JSON.stringify(ao,null,2))}
    }
  }catch(_){}
  const schemaUrl=cc.$schema||'https://opencode.ai/config.json';
  const diskObj=Object.assign({},cc);delete diskObj.$schema;
  O.native.cfgWrite(JSON.stringify(diskObj,null,2));
  if(S.up){
    try{await api('PATCH','/global/config',{$schema:schemaUrl},{dir:false,timeout:8000})}catch(_){}
  }
  try{await api('POST','/instance/dispose',null)}catch(_){}
  await new Promise(r=>setTimeout(r,200));
  await O.loadMeta();
  if(S.providers.some(p=>p.id===pid)){
    O.native.cfgWrite(JSON.stringify(Object.assign({$schema:schemaUrl},diskObj),null,2));
    if(window.OC&&OC.restartServer)OC.restartServer();
  }
  return existed;
};
O.removeCustomModel=async(pid,mid)=>{
  const cfg=O.readCfgObj(),def=cfg.provider&&cfg.provider[pid];
  if(!def||!def.models||!Object.prototype.hasOwnProperty.call(def.models,mid))throw new Error('Это не отдельная пользовательская модель');
  delete def.models[mid];
  if(!Object.keys(def.models).length){await O.removeProviderConfig(pid);return true}
  const schema=cfg.$schema||'https://opencode.ai/config.json',disk=Object.assign({},cfg);delete disk.$schema;
  const wr=O.native.cfgWrite(JSON.stringify(disk,null,2));if(!wr||wr.ok===false)throw new Error(wr&&wr.err||'Не удалось сохранить конфигурацию');
  if(S.up){try{await api('PATCH','/global/config',{$schema:schema,provider:disk.provider},{dir:false,timeout:10000})}catch(e){}}
  try{await api('POST','/instance/dispose',null)}catch(e){}
  await O.loadMeta();return true;
};
O.customProviderIds=()=>{
  try{
    const prov=O.readCfgObj().provider||{};
    return new Set(Object.keys(prov).filter(k=>k!=='opencode'&&(!prov[k]?.whitelist||prov[k].npm||prov[k].options?.baseURL)));
  }catch(_){return new Set()}
};
O.isModelFree=x=>{
  if(!x)return false;
  if(x.free===true)return true;
  const m=x.m||x;
  if(m.free===true)return true;
  const c=m.cost;
  if(c&&typeof c.input==='number'&&typeof c.output==='number'){
    if(c.input===0&&c.output===0)return true;
    if(c.input>0||c.output>0)return false;
  }
  const str=((x.name||'')+' '+(x.mid||'')+' '+(x.pid||'')).toLowerCase();
  if(/\bfree\b|бесплатн/i.test(str))return true;
  if(x.pid==='opencode'&&(!c||(!c.input&&!c.output)))return true;
  return false;
};
O.primaryAgents=()=>S.agents.filter(a=>a.mode!=='subagent'&&!a.hidden);
O.modelInfo=(pid,mid)=>{
  const p=S.providers.find(x=>x.id===pid);
  if(!p||!p.models)return null;
  if(p.models[mid])return p.models[mid];
  return Object.values(p.models).find(m=>m&&m.id===mid)||null;
};
O.allModels=()=>{
  const customIds=O.customProviderIds();
  return S.providers.flatMap(p=>{
    const isCustom=(customIds.has(p.id)||p.source==='config')&&p.id!=='opencode';
    return Object.entries(p.models||{}).map(([k,m])=>({pid:p.id,pname:O.provLabel(p.id,p.name),mid:(m&&m.id)||k,name:(m&&(m.name||m.id))||k,isCustom,m}));
  });
};
O.pickDefaults=()=>{
  const prim=O.primaryAgents();if(!prim.some(a=>a.name===S.agent))S.agent=(prim[0]&&prim[0].name)||'build';
  const ok=m=>m&&(!O.modelOnline||O.modelOnline({pid:m.providerID,mid:m.modelID}))&&O.modelInfo(m.providerID,m.modelID)&&!(m.providerID==='hyxem'&&!O.hyxemHasKey());
  let m=null;
  if(S.sid){
    const sesSaved=O.store.get('session.model.'+S.sid);
    if(ok(sesSaved))m=sesSaved;
  }
  if(!m){
    const saved=O.store.get('model.'+S.agent);
    if(ok(saved))m=saved;
  }
  const ag=S.agents.find(a=>a.name===S.agent);
  if(!m&&ag&&ag.model&&ok(ag.model))m=ag.model;
  if(!m&&typeof S.cfg.model==='string'&&S.cfg.model.includes('/')){const[i,...r]=S.cfg.model.split('/');const c={providerID:i,modelID:r.join('/')};if(ok(c))m=c}
  if(!m){
    // картиночная модель никогда не подставляется сама: только явный выбор пользователя выше
    const isImg=x=>O.imggen&&O.imggen.isImageEntry?O.imggen.isImageEntry(x):/(^|\/)liry-photo$/.test(x.mid||'');
    let all=O.allModels().filter(x=>(!O.modelOnline||O.modelOnline(x))&&!isImg(x));
    if(!O.hyxemHasKey())all=all.filter(x=>x.pid!=='hyxem');
    const onlyFree=O.store.get('onlyFreeModels',true);
    let d=null;
    if(onlyFree){
      d=all.find(x=>O.isModelFree(x)&&S.defaults[x.pid]===x.mid)||all.find(x=>O.isModelFree(x)||x.isCustom);
    }
    if(!d)d=all.find(x=>S.defaults[x.pid]===x.mid)||all[0];
    if(d)m={providerID:d.pid,modelID:d.mid};
  }
  S.model=m||null;
  let v=null;
  if(S.sid){
    const sesV=O.store.get('session.variant.'+S.sid);
    if(sesV&&m&&O.modelInfo(m.providerID,m.modelID)&&O.modelInfo(m.providerID,m.modelID).variants&&O.modelInfo(m.providerID,m.modelID).variants[sesV])v=sesV;
  }
  if(!v){
    const globalV=O.store.get('variant.'+(m?m.providerID+'/'+m.modelID:''));
    if(globalV&&m&&O.modelInfo(m.providerID,m.modelID)&&O.modelInfo(m.providerID,m.modelID).variants&&O.modelInfo(m.providerID,m.modelID).variants[globalV])v=globalV;
  }
  S.variant=v;
};
O.setModel=(pid,mid)=>{
  S.model={providerID:pid,modelID:mid};
  O.store.set('model.'+S.agent,S.model);
  if(S.sid)O.store.set('session.model.'+S.sid,S.model);
  O.pickDefaults();
  if(O.updateReadmeForModel) O.updateReadmeForModel(mid);
  bus.emit('meta');
};
O.setAgent=n=>{S.agent=n;O.pickDefaults();bus.emit('meta')};
O.setVariant=v=>{
  S.variant=v;
  if(S.model)O.store.set('variant.'+S.model.providerID+'/'+S.model.modelID,v);
  if(S.sid)O.store.set('session.variant.'+S.sid,v);
  bus.emit('meta');
};

O.loadSessions=async()=>{
  try{const l=await api('GET','/session');S.childSessions={};(l||[]).forEach(s=>{if(s.parentID)(S.childSessions=S.childSessions||{})[s.id]=s});S.sessions=(l||[]).filter(s=>!s.parentID&&!/^OCM:/.test(s.title||'')).sort((a,b)=>b.time.updated-a.time.updated);S.offline=false;O.kv.set('sessions:'+S.dir,S.sessions)}
  catch(e){const c=await O.kv.get('sessions:'+S.dir);if(c)S.sessions=c;S.offline=true}
  try{const st=await api('GET','/session/status');if(st&&typeof st==='object'){S.status={};for(const k in st)S.status[k]=st[k]}}catch{}
  bus.emit('sessions')};
O.loadPending=async()=>{
  try{const p=await api('GET','/permission');S.perms=(p||[]).map(normPerm)}catch{}
  try{const q=await api('GET','/question');S.questions=q||[]}catch{}
  bus.emit('perm')};
O.openSession=async(sid,fresh)=>{
  S.sid=sid;O.store.set('sid.'+S.dir,sid);
  if(sid)O.markSessionRead(sid);
  if(!sid){bus.emit('open',null);return}
  const ok=m=>m&&(!O.modelOnline||O.modelOnline({pid:m.providerID,mid:m.modelID}))&&O.modelInfo(m.providerID,m.modelID)&&!(m.providerID==='hyxem'&&!O.hyxemHasKey());
  const sesSaved=O.store.get('session.model.'+sid);
  if(ok(sesSaved)){
    S.model=sesSaved;
    S.variant=O.store.get('session.variant.'+sid)||null;
  }else{
    const s0=O.msgs(sid);
    const lastM=[...s0.list].reverse().find(x=>x.info&&x.info.providerID&&x.info.modelID);
    if(lastM&&ok({providerID:lastM.info.providerID,modelID:lastM.info.modelID})){
      S.model={providerID:lastM.info.providerID,modelID:lastM.info.modelID};
      O.store.set('session.model.'+sid,S.model);
    }else{
      O.pickDefaults();
    }
  }
  bus.emit('meta');
  const s=O.msgs(sid);
  if(!s.list.length){const c=await O.kv.get('msgs:'+sid);if(c)c.forEach(m=>{s.list.push(m);s.idx.set(m.info.id,m)})}
  bus.emit('open',sid);
  if(fresh)return;
  try{const arr=await api('GET','/session/'+sid+'/message',null,{timeout:120000});
    s.list=[];s.idx=new Map();for(const m of arr){const x={info:m.info,parts:m.parts};s.list.push(x);s.idx.set(m.info.id,x)}
    if(!sesSaved){
      const lastRemote=[...s.list].reverse().find(x=>x.info&&x.info.providerID&&x.info.modelID);
      if(lastRemote&&ok({providerID:lastRemote.info.providerID,modelID:lastRemote.info.modelID})){
        S.model={providerID:lastRemote.info.providerID,modelID:lastRemote.info.modelID};
        O.store.set('session.model.'+sid,S.model);
        bus.emit('meta');
      }
    }
    S.offline=false;bus.emit('open',sid);saveMsgs(sid)}catch(e){S.offline=true;bus.emit('conn')}
  api('GET','/session/'+sid+'/todo').then(t=>{S.todos[sid]=t;bus.emit('todo',sid)}).catch(()=>{});
  api('GET','/session/'+sid+'/diff').then(d=>{S.diffs[sid]=d;bus.emit('diff',sid)}).catch(()=>{});
  O.loadPending()};
O.newSession=async()=>{const s=await api('POST','/session',{});if(!S.sessions.some(x=>x.id===s.id))S.sessions.unshift(s);bus.emit('sessions');await O.openSession(s.id,true);return s};
O.setDir=async(dir)=>{
  S.dir=dir;O.dir=dir;O.store.set('dir',dir);
  const rec=O.store.get('recent',[]).filter(x=>x!==dir);rec.unshift(dir);O.store.set('recent',rec.slice(0,12));
  S.sessions=[];S.sid=null;S.perms=[];S.questions=[];S.diffs={};S.todos={};bus.emit('dir');
  await Promise.all([O.loadMeta(),O.loadSessions()]);
  const last=O.store.get('sid.'+dir);const pick=S.sessions.find(x=>x.id===last)||S.sessions[0];
  await O.openSession(pick?pick.id:null);bus.emit('files')};
// Как провайдер называется в интерфейсе (id остаются техническими)
O.provLabel=(id,name)=>({opencode:'Бесплатные','liry-cloud':'Liry Cloud','liry-device':'На телефоне'}[id]||name||id);
O.sessionTitle=s=>s?(s.title&&!/^(New session|Child session|Новая сессия) - /.test(s.title)?s.title:'Новая сессия'):'Liry Code';
 O.contextUsage=sid=>{const l=O.visibleMsgs(sid);for(let i=l.length-1;i>=0;i--){const x=l[i].info;if(x.role==='assistant'&&x.tokens&&(x.tokens.input||x.tokens.output)){
    const t=x.tokens,tot=(t.input||0)+((t.cache&&t.cache.read)||0)+((t.cache&&t.cache.write)||0)+(t.output||0);
   const mi=O.modelInfo(x.providerID,x.modelID),lim=mi&&mi.limit&&mi.limit.context;return{tot,lim:lim||null,pct:lim?Math.round(tot*100/lim):null}}}return null};
O.replyPermission=async(p,r)=>{
  const tries=[()=>api('POST','/permission/'+p.id+'/reply',{reply:r}),()=>api('POST','/session/'+p.sessionID+'/permissions/'+p.id,{response:r}),()=>api('POST','/api/session/'+p.sessionID+'/permission/'+p.id+'/reply',{reply:r})];
  for(const t of tries){try{await t();S.perms=S.perms.filter(x=>x.id!==p.id);bus.emit('perm');return}catch(e){if(e.status!==404&&e.status!==405&&e.status!==400)throw e}}
   throw new Error('Ответ на разрешение не поддерживается этой версией сервера')};
 // «Разрешить всё»: сначала постоянное разрешение, если сервер его не принимает — разовое.
 O.autoApprove=async p=>{
   try{await O.replyPermission(p,'always');return 'always'}
   catch(e){
     try{await O.replyPermission(p,'once');return 'once'}
     catch(_){throw e}
   }
 };
 O.allowPendingPermissions=()=>{
   if(!O.store.get('allowAllPermissions',false))return;
   if(!S.autoAllowPending)S.autoAllowPending=new Set();
   S.perms.slice().forEach(p=>{
     if(S.autoAllowPending.has(p.id))return;
     S.autoAllowPending.add(p.id);
     O.autoApprove(p).catch(e=>{O.toast(e.message);bus.emit('perm')}).finally(()=>S.autoAllowPending.delete(p.id));
   });
 };
O.saveSessionMsgs=saveMsgs;
O.resolveMediaUrl=raw=>{
  const s=String(raw||'').trim();
  if(!s)return '';
  if(/^(?:https?:|data:|blob:)/i.test(s))return s;
  let p=s.replace(/^file:\/\//i,'');
  if(!p.startsWith('/'))p=(S.dir||'/root').replace(/\/+$/,'')+'/'+p.replace(/^\.\//,'');
  return 'https://appassets.androidplatform.net/_media/?path='+encodeURIComponent(p);
};
})();
