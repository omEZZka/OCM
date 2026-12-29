// NODE_PATH=/tmp/opencode/node_modules node tests/webview.js (linkedom 0.18.9)
const assert=require('node:assert/strict');
const {window}=require('linkedom').parseHTML('<html><body></body></html>');
const noop=()=>{},frames=new Map();let seq=0,observers=0;
Object.assign(global,{window,addEventListener:noop,document:window.document,MutationObserver:window.MutationObserver,
  devicePixelRatio:2,requestAnimationFrame:f=>{frames.set(++seq,f);return seq},cancelAnimationFrame:id=>frames.delete(id),
  ResizeObserver:class{observe(){observers++} disconnect(){observers--}}});
window.HTMLCanvasElement.prototype.getContext=()=>new Proxy({},{get:()=>noop});
const load=name=>require('../app/src/main/assets/ui/js/'+name+'.js');
load('util');const O=window.OCM;
Object.assign(O,{icon:()=>O.h('i'),store:{get:(_,v)=>v},toast:noop});
function profile(){
  const values=new Map([['permsSeen',true]]),st={installed:true,user:'',guest:false};
  O.store={get:(k,v)=>values.get(k)??v,set:(k,v)=>values.set(k,v)};
  window.OCM_LIRY_ASSETS={poster:''};
  let save=noop;
  window.OCG={claim:()=>JSON.stringify({key:'test',methods:['state','signInEmail']}),
    run:(key,name,args)=>{
      assert.equal(key,'test');
      if(name==='state')return JSON.stringify({v:JSON.stringify(st)});
      save(...JSON.parse(args));return '{}';
    }};
  load('gate');global.OC=window.OC;load('native');load('boot');O.bootRun();
  const email=document.querySelector('#boot input'),create=document.querySelector('#boot details button');
  email.value='Me@Example.org';
  const submit=()=>email.dispatchEvent(Object.assign(new window.Event('keydown'),{key:'Enter'}));
  const retry=()=>{
    assert(!create.disabled);assert(document.querySelector('#boot [role=alert]').textContent);
    assert.equal(email.value,'Me@Example.org');assert(email.isConnected);
  };
  create.click();retry();
  save=()=>{throw Error('bridge')};submit();retry();
  save=()=>{st.user='someone@example.org'};create.click();window.OCEvent('signin',{ok:true});retry();
  save=v=>{st.user=v.toLowerCase();st.guest=true};submit();retry();
  save=v=>{st.user=v.toLowerCase();st.guest=false};submit();
  const nick=document.querySelector('.nick-in');assert(nick);
  nick.value='Анна';nick.dispatchEvent(new window.Event('input'));
  window.OCEvent('signin',{ok:true});assert.equal(document.querySelector('.nick-in'),nick);
  let entered=0;O.enter=()=>entered++;window.OCEvent('ready',{});
  document.querySelector('.nick-ok').click();assert.equal(entered,1);assert.equal(O.nick(),'Анна');
  delete global.OC;delete window.OC;delete window.OCG;
  console.log('ok email retry, exact profile, lost and late signin, nickname');
}
profile();
load('games');load('chess');
const room=O.openArcade(),rows=()=>room.body.querySelectorAll('.settings-row');
assert.equal(rows().length,5);
for(let i=0;i<5;i++){
  const label=rows()[i].querySelector('b');const title=label.textContent;
  label.dispatchEvent(new window.Event('click',{bubbles:true}));
  assert.equal(room.box.querySelector('.sh-h b').textContent,title);
  assert(room.body.querySelector('canvas'));assert.equal(O.sheets.length,1);
  const baseline=frames.size,find=label=>[...room.body.querySelectorAll('button')].find(b=>b.textContent===label);
  assert.equal(room.body.querySelectorAll('.arcade-levels button').length,4);
  find('Сложно').click();assert.equal(find('Сложно').getAttribute('aria-pressed'),'true');
  const canvas=room.body.querySelector('canvas');
  canvas.getBoundingClientRect=()=>({left:0,top:0,width:800,height:800});
  if(title==='Шахматы'){
    const move=()=>{canvas.onclick({clientX:450,clientY:650});canvas.onclick({clientX:450,clientY:450})};
    const log=room.body.querySelector('.arcade-log');
    const set=global.setTimeout,clear=global.clearTimeout;let pending;
    try{
      global.setTimeout=fn=>pending=fn;global.clearTimeout=()=>pending=null;
      move();assert.match(log.textContent,/e2–e4/);find('Отменить ход').click();assert(!pending);
      move();pending();assert.equal(log.textContent.split('–').length,3);
      find('Отменить ход').click();assert.equal(log.textContent,'');
    }finally{global.setTimeout=set;global.clearTimeout=clear}
  }
  if(title==='Пинг-понг'){
    find('Подача').click();assert.equal(frames.size,baseline+1);
    find('Пауза').click();assert.equal(frames.size,baseline);
    find('Продолжить').click();find('Новая партия').click();assert.equal(frames.size,baseline);
    find('Подача').click();
  }
  if(title==='Бильярд'){
    canvas.onpointerdown({clientX:400,clientY:400,pointerId:1});
    canvas.onpointerup({clientX:400,clientY:650,pointerId:1});assert.equal(frames.size,baseline+1);
  }
  if(title==='Крестики-нолики'){
    const cv=room.body.querySelector('canvas');
    cv.getBoundingClientRect=()=>({left:0,top:0,width:300,height:300});
    const oldEvent=global.Event;
    try{global.Event=window.Event;cv.onclick({clientX:150,clientY:150})}finally{global.Event=oldEvent}
    assert.equal(room.body.querySelector('.arcade-note').textContent,'Твой ход · X');
  }
  if(i%2)O.back();else room.box.querySelector('.sh-h button').click();
  assert.equal(frames.size,baseline);assert.equal(observers,0);
  assert.equal(rows().length,5);console.log('ok',title);
}
O.back();assert.equal(O.sheets.length,0);
async function models(){
  const manual={name:'Manual',limit:{context:357},variants:{fast:{}}};
  let def={options:{baseURL:'https://mock.invalid/v1'},models:{manual,existing:{name:'Custom'}}};
  let result=['existing','manual','new','new','skip'],saved,meta=0,dispose=0;
  Object.assign(O,{S:{up:true},bus:{on:noop},brandIcon:noop,modelOnline:()=>true,isModelFree:()=>false,
    api:async(method,url)=>{assert.equal(url,'/instance/dispose');dispose++},loadMeta:async()=>{meta++},
    allModels:()=>[{pid:'demo',mid:'existing'}],readCfgObj:()=>({provider:{demo:def}}),
    customProviderIds:()=>new Set(['demo']),native:{readText:()=>({ok:false})},
    extFetch:async()=>result?{ok:true,data:{data:result}}:{ok:false},
    saveProviderConfig:async(pid,d,key,opts)=>{assert(opts.appendOnly);assert.equal(key,'');saved=d}});
  load('pickers');O.openModels();
  const top=()=>O.sheets.at(-1).body,tick=()=>new Promise(resolve=>setImmediate(resolve));
  top().querySelectorAll('.provider-chip')[1].click();
  const refresh=()=>top().querySelector('.provider-refresh').click();
  refresh();assert.match(top().textContent,/Обновляю/);await tick();
  const boxes=top().querySelectorAll('input');assert.equal(boxes.length,2);
  boxes[0].checked=true;boxes[0].dispatchEvent(new window.Event('change'));
  def.models.concurrent={name:'Added later'};
  top().querySelector('.pri').click();await tick();
  assert.deepEqual(saved.models.manual,manual);assert(saved.models.new&&saved.models.concurrent&&!saved.models.skip);
  result=[];refresh();await tick();assert.match(top().textContent,/пустой/);
  result=null;top().querySelector('.scan-actions button').click();await tick();assert.match(top().textContent,/Не удалось/);
  def=null;top().querySelector('.scan-actions button').click();await tick();assert.match(top().textContent,/управляет сервер/);
  assert.equal(dispose,0,'model refresh must not dispose the running server');assert.equal(meta,4);
  // Exercise the real store writer: append-only must preserve all previous provider data;
  // the legacy full replacement must still write the complete config.
  const storeCode=require('node:fs').readFileSync(require('node:path').join(__dirname,'../app/src/main/assets/ui/js/store.js'),'utf8');
  const start=storeCode.indexOf('O.saveProviderConfig='),end=storeCode.indexOf('\nO.removeProviderConfig=',start);
  assert(start>=0&&end>start);
  let writes=[];const old={provider:{demo:{models:{manual}}},other:{safe:true}};
  Object.assign(O,{readCfgObj:()=>JSON.parse(JSON.stringify(old)),native:{cfgWrite:text=>(writes.push(JSON.parse(text)),{ok:true})},S:{up:false},loadMeta:async()=>{}});
  O.S.providers=[];
  require('node:vm').runInNewContext(storeCode.slice(start,end),{O,S:O.S,api:async()=>({}),setTimeout});
  const originalSave=O.saveProviderConfig;
  await originalSave('demo',{models:{manual,added:{name:'Added'}}},'',{appendOnly:true});
  assert.equal(writes.length,1);assert.deepEqual(writes[0].provider.demo.models.manual,manual);assert(writes[0].other.safe);
  writes=[];await originalSave('demo',{models:{replacement:{name:'Replacement'}}},'');
  assert(writes.some(w=>w.provider.demo?.models.replacement));assert(!writes.some(w=>w.provider.demo?.models.manual));
  console.log('ok model scan, selection, metadata-preserving append, replacement, empty, error, server');
}
async function files(){
  let response,writeOK=false,copied;
  Object.assign(O,{S:{dir:'/test'},bus:{on:noop},api:async()=>response,codeView:text=>O.h('pre',null,text),
    native:{copy:v=>{copied=v},writeText:()=>({ok:writeOK})}});
  load('files');O.refreshFiles=noop;
  const body=()=>O.sheets.at(-1).body;
  const button=name=>[...body().querySelectorAll('.file-bottom-bar button')].find(b=>b.textContent===name);
  response={type:'text',content:'original'};await O.openFile('a.HTML');
  assert(button('Веб-предпросмотр'));button('Редактировать').click();
  body().querySelector('textarea').value='draft';button('Сохранить').click();
  assert.equal(body().querySelector('textarea').value,'draft');button('Отмена').click();
  assert.equal(body().querySelector('pre').textContent,'original');button('Редактировать').click();
  body().querySelector('textarea').value='edited';writeOK=true;button('Сохранить').click();
  assert.equal(body().querySelector('pre').textContent,'edited');O.back();
  response={type:'binary',encoding:'base64',content:'AA=='};await O.openFile('a.bin');
  assert(!button('Редактировать'));button('Копировать путь').click();assert.equal(copied,'/test/a.bin');O.back();
  response.mimeType='image/png';await O.openFile('a.png');assert(button('Поделиться'));O.back();
  assert.equal(O.sheets.length,0);console.log('ok file actions, edit, save failure, cancel and navigation');
}
files().then(models).catch(e=>{console.error(e);process.exitCode=1});
