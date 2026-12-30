// NODE_PATH=/tmp/opencode/node_modules node --test tests/warp-attach-dom.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom');

// Harness similar to tests/chat-dom.js: linkedom document, chat.js runs in a vm.
// Timers are real (waits are short) so async WARP retry can be observed.
function fixture(){
  const {window}=parseHTML('<html><head></head><body><main></main></body></html>'),{document}=window;
  const events={},msgs=[];
  const S={sid:'sid-warp',sessions:[{id:'sid-warp',title:'Warp'}],status:{'sid-warp':{type:'idle'}},opts:{thinking:true,reveal:false,anim:false},
    model:{providerID:'vendor',modelID:'original'},variant:'low',agent:'build',agents:[],up:true,dir:'/root'};
  const apiCalls=[],toasts=[],limits=[],quotaModals=[];
  function h(tag,attrs,...kids){
    const e=document.createElement(tag);
    for(const [k,v] of Object.entries(attrs||{})){
      if(k.startsWith('on'))e[k]=v;else e.setAttribute(k,v);
    }
    e.append(...kids.flat().filter(x=>x!=null));return e;
  }
  const visible=()=>msgs;
  const listeners={};
  let midSeq=0;
  const O=window.OCM={
    S,h,child:()=>null,visibleMsgs:visible,msgs:()=>({list:msgs,idx:new Map(msgs.map(m=>[m.info.id,m]))}),
    bus:{on:(k,f)=>{events[k]=f;}},
    on:(n,f)=>{(listeners[n]=listeners[n]||[]).push(f);return ()=>{const a=listeners[n]||[],i=a.indexOf(f);if(i>=0)a.splice(i,1)}},
    off:(n,f)=>{const a=listeners[n]||[],i=a.indexOf(f);if(i>=0)a.splice(i,1)},
    emit:(n,d)=>{(listeners[n]||[]).slice().forEach(f=>f(d))},
    mid:()=>'msg_new_'+(++midSeq)+'_'+Date.now(),
    api:(method,path,body)=>{
      apiCalls.push({method,path,body});
      if(/prompt_async$/.test(path))return Promise.resolve({});
      return Promise.resolve({});
    },
    toast:(...a)=>toasts.push(a.join(' ')),
    notifyLimit:(t,x)=>limits.push([t,x]),
    showQuotaAccountModal:t=>quotaModals.push(t),
    store:{get:(k,d)=>d,set(){}},
    tr:x=>x,icon:()=>h('i'),fmtK:String,basename:p=>String(p).split('/').pop(),
    dirname:p=>String(p).split('/').slice(0,-1).join('/')||'/',
    ext:p=>(String(p).split('.').pop()||'').toLowerCase(),fileIcon:()=>h('i'),fileBadge:()=>h('i'),
    mdInto:(el,s)=>{el.textContent=s},
    modelInfo:()=>({id:'original',name:'Original',attachment:true}),
    modelOnline:()=>true,
    native:{state:()=>({ready:true})},
  };
  const src=fs.readFileSync(require.resolve('../app/src/main/assets/ui/js/chat.js'),'utf8');
  const setup=`msgsEl=document.querySelector('main');statusEl=h('div');jumpEl=h('button');
    bindMessages=bindMessages;O.refresh=refreshStatusLine;O.pause=()=>stick=false;
    renderDock=renderRevert=renderTodos=()=>{};`;
  // Skip only the session-open plumbing that needs a full app; keep chatInit and its registrations.
  const patched=src
    .replace('O.chat={',setup+'O.chat={')
    .replace("  renderChildSessions();\n  bus.on('open'", "  renderChildSessions();\n  bus.on('open'")
    .replace("  renderChildSessions();\n  bus.on('open',()=>{renderAll();if(pending)showPending()});", "  renderChildSessions();\n  bus.on('open',()=>{renderAll();if(pending)showPending()});");
  const timers=new Set();
  const realSet=setTimeout,realClear=clearTimeout;
  const context=vm.createContext({
    window,document,console,performance,URL,AbortController,
    requestAnimationFrame:f=>{f();return 1},
    setTimeout:(f,ms)=>{const t=realSet(f,Math.min(ms||0,40));timers.add(t);return t},
    clearTimeout:t=>{timers.delete(t);realClear(t)},
    setInterval:()=>0,clearInterval(){},
    addEventListener:window.addEventListener.bind(window),
  });
  vm.runInContext(patched,context);
  O.chatInit(document.querySelector('main'));
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  return {window,document,O,S,msgs,events,apiCalls,toasts,limits,quotaModals,wait,context,timers};
}

test('picked_path shows an attachment chip in the composer and enables send',()=>{
  const f=fixture(),{O,document}=f;
  O.emit('picked_path',{ok:true,path:'/root/attachments/a.txt',name:'a.txt'});
  const chip=document.querySelector('#composer .atts .att-item');
  assert(chip,'attachment chip missing after picked_path');
  assert(chip.textContent.includes('a.txt'),'chip should show file name: '+chip.textContent);
  const send=document.querySelector('#send');
  assert(send,'send button missing');
  assert(!send.disabled,'send must be enabled after attachment');
  assert(send.className.includes('ready'),'send should be in ready state, got: '+send.className);
});

// Verifies that quota retry preserves text while changing messageID.
// Regression location: app/src/main/assets/ui/js/chat.js

// The spec: retry after rotation must use a NEW messageID (O.mid()), not the old one,

test('WARP retry re-sends prompt_async with a NEW messageID and preserves text',async()=>{
  const f=fixture(),{O,document,S,msgs,apiCalls,wait}=f;
  let rotates=[];
  O.native.warpStatus=()=>({mode:'warp',activeMode:'warp',status:'connected',enabled:true,autoRotate:true});
  O.native.warpRotate=sid=>{rotates.push(sid);return true};
  // last user message with text, and session status busy before rotation finishes.
  msgs.push({info:{role:'user',id:'msg_original',time:{created:1},providerID:'vendor',modelID:'original'},parts:[{type:'text',id:'t0',text:'fix the bug'}]});
  S.status[S.sid]={type:'idle'};
  O.emit('serror',{sessionID:S.sid,error:{name:'FreeUsageLimitError',data:{message:'quota exceeded'}}});
  assert.equal(rotates.length,1,'warpRotate must be called exactly once');
  assert.equal(rotates[0],S.sid);
  // session is idle after rotation; the handler may wait on timers, so poll briefly
  O.emit('warp_rotated',{sessionID:S.sid,ok:true});
  let prompts=[];
  for(let i=0;i<30&&prompts.length===0;i++){await wait(15);prompts=apiCalls.filter(c=>/prompt_async$/.test(c.path))}
  assert.equal(prompts.length,1,'exactly one prompt_async after warp_rotated, got '+prompts.length);
  const p=prompts[0];
  assert.equal(p.method,'POST');
  assert.notEqual(p.body.messageID,'msg_original','retry must use a NEW messageID');
  assert(p.body.messageID,'retry messageID must be non-empty');
  assert.equal(JSON.stringify(p.body.parts),JSON.stringify([{type:'text',text:'fix the bug'}]),'original prompt text must be preserved');
});
