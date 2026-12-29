// NODE_PATH=/tmp/opencode/node_modules node --test tests/permissions-dom.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {parseHTML}=require('linkedom');
const js=name=>fs.readFileSync(require.resolve('../app/src/main/assets/ui/js/'+name+'.js'),'utf8');

function fixture(){
  const {window}=parseHTML('<html><body></body></html>'),{document}=window;
  const context=vm.createContext({window,document,console,innerWidth:400,indexedDB:undefined,
    setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},URL,AbortController,
    addEventListener:window.addEventListener.bind(window)});
  const load=name=>vm.runInContext(js(name),context);
  load('util');
  const O=window.OCM,calls=[],toasts=[],store=new Map();
  let handler=()=>Promise.resolve(true);
  O.store={get:(k,d)=>store.has(k)?store.get(k):d,set:(k,v)=>store.set(k,v)};
  O.api=(method,p,body)=>{calls.push({method,p,body});return handler(method,p,body)};
  O.toast=(...a)=>toasts.push(a);
  O.on=()=>()=>{};O.off=()=>{};   // подписка на поток событий живёт в native.js, здесь она не нужна
  load('store');
  const ask=(id,permission)=>O.onServerEvent(JSON.stringify({type:'permission.asked',
    properties:{id,sessionID:'ses_1',permission,patterns:['a.txt'],metadata:{}}}));
  return {window,document,O,calls,toasts,store,ask,setApi:fn=>{handler=fn}};
}
const settle=()=>new Promise(r=>setImmediate(()=>setImmediate(()=>setImmediate(r))));

test('«Разрешить всё» approves non-command permission requests too',async()=>{
  const f=fixture();
  f.O.store.set('allowAllPermissions',true);
  f.ask('per_edit','edit');
  await settle();
  const replies=f.calls.filter(c=>/permission/.test(c.p));
  assert.ok(replies.length>=1,'no reply was sent');
  assert.equal(replies[0].body.reply,'always');
  assert.equal(f.O.S.perms.length,0,'approved permission must not stay pending');
});

test('«Разрешить всё» falls back to a one-time approval when the server rejects always',async()=>{
  const f=fixture();
  f.O.store.set('allowAllPermissions',true);
  f.setApi((method,p,body)=>{
    const kind=body&&(body.reply||body.response);
    if(kind==='always')return Promise.reject(Object.assign(new Error('bad request'),{status:400}));
    return Promise.resolve(true);
  });
  f.ask('per_web','webfetch');
  await settle();
  const kinds=f.calls.filter(c=>/permission/.test(c.p)).map(c=>c.body.reply);
  assert.ok(kinds.includes('always'),'always must be tried first');
  assert.ok(kinds.includes('once'),'once must be used as fallback');
  assert.equal(f.O.S.perms.length,0);
});

test('without the toggle every request stays pending',async()=>{
  const f=fixture();
  f.ask('per_bash','bash');
  await settle();
  assert.equal(f.calls.filter(c=>/permission/.test(c.p)).length,0);
  assert.equal(f.O.S.perms.length,1);
  assert.equal(f.O.S.perms[0].id,'per_bash');
});

test('pending requests are approved when the toggle is switched on',async()=>{
  const f=fixture();
  f.ask('per_read','read');
  await settle();
  assert.equal(f.O.S.perms.length,1);
  f.O.store.set('allowAllPermissions',true);
  f.O.allowPendingPermissions();
  await settle();
  assert.ok(f.calls.some(c=>/permission/.test(c.p)&&c.body.reply==='always'));
  assert.equal(f.O.S.perms.length,0);
});

test('gate publishes WARP methods even when the native claim list omits them',()=>{
  const {window}=parseHTML('<html><body></body></html>');
  const context=vm.createContext({window,console});
  window.OCG={claim:()=>JSON.stringify({key:'k',methods:['http']}),
    run:(key,name,args)=>JSON.stringify({v:name+'|'+args})};
  vm.runInContext(js('gate'),context);
  const OC=window.OC;
  assert.equal(typeof OC.http,'function');
  for(const n of ['warpStatus','warpRefreshGeo','warpSetConfig','warpRotate','warpClearBurned','warpImportWg','warpSelectWg','warpDeleteWg'])
    assert.equal(typeof OC[n],'function','missing bridge method '+n);
  assert.equal(OC.warpSetConfig('{"mode":"warp"}'),'warpSetConfig|["{\\"mode\\":\\"warp\\"}"]');
});

test('gate surfaces native errors instead of an empty answer',()=>{
  const {window}=parseHTML('<html><body></body></html>');
  const context=vm.createContext({window,console});
  window.OCG={claim:()=>JSON.stringify({key:'k',methods:[]}),
    run:()=>JSON.stringify({error:'IllegalStateException: warp is not initialised'})};
  vm.runInContext(js('gate'),context);
  assert.throws(()=>window.OC.warpStatus(),/warp is not initialised/);
});

test('agent actions column is anchored to the bottom of the chat viewport',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/ui/css/app.css'),'utf8');
  const block=css.slice(css.lastIndexOf('#msgs .tool-stack.is-live {'));
  assert.match(block,/position:\s*sticky/);
  assert.match(block,/bottom:\s*\d+px/);
  assert.match(block,/max-height:[^;]*vh/);
  const chat=js('chat');
  assert.match(chat,/queueStackPins\(\)/);
  assert.match(chat,/visualViewport/);
  assert.match(chat,/is-live/);
});
