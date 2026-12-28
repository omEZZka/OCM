// NODE_PATH=/tmp/opencode/node_modules node --test tests/warp-models-dom.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
function fixture(){
  const {window}=parseHTML('<html><body></body></html>'),{document}=window;
  // These checks drive bridge events synchronously; background settings jobs are out of scope.
  const context=vm.createContext({window,document,console,setTimeout:()=>0,clearTimeout(){},URL,AbortController,
    addEventListener:window.addEventListener.bind(window),setInterval:()=>0,clearInterval(){}});
  const load=name=>vm.runInContext(fs.readFileSync(require.resolve('../app/src/main/assets/ui/js/'+name+'.js'),'utf8'),context);
  load('util');const O=window.OCM,calls=[],toasts=[];
  O.S={sid:'session-fixture',providers:[],opts:{}};
  O.store={get:(_,v)=>v,set(){}};O.tr=(en,ru)=>ru;
  O.toast=(...v)=>toasts.push(v);O.bus={on(){}};
  O.sheet=(_,body)=>{document.body.append(body);return {root:body,box:body,close:()=>body.remove()}};
  O.toggleRow=(icon,title,sub,on,fn)=>O.h('button',{onclick:()=>fn(!on)},title);
  O.listRow=(icon,title,sub,end,fn)=>O.h('button',{onclick:fn},title);
  load('icons');
  return {window,document,context,load,O,calls,toasts};
}
test('WARP native wrappers serialize config, preserve session and parse JSON with safe fallback',()=>{
  const f=fixture(),{O,calls}=f;
  f.window.OC={warpStatus:()=>JSON.stringify({status:'connected',ip:'192.0.2.1'}),
    warpSetConfig:s=>calls.push(['config',s]),warpRotate:s=>calls.push(['rotate',s]),
    warpImportWg:(n,c)=>{calls.push(['import',n,c]);return '{"ok":true}'}};
  f.context.OC=f.window.OC;f.load('native');
  assert.equal(O.native.warpStatus().ip,'192.0.2.1');
  O.native.warpSetConfig({mode:'warp_scan',autoRotate:false});O.native.warpRotate('session-fixture');
  assert.deepEqual(JSON.parse(calls[0][1]),{mode:'warp_scan',autoRotate:false});
  assert.deepEqual(calls[1],['rotate','session-fixture']);
  assert.equal(O.native.warpImportWg('Fixture','fixture-config').ok,true);
  assert.deepEqual(calls[2],['import','Fixture','fixture-config']);
  f.window.OC.warpStatus=()=>'{invalid';assert.equal(O.native.warpStatus().status,'idle');
  delete f.window.OC;delete f.context.OC;assert.equal(O.native.warpStatus().mode,'direct');
});
test('WARP actions give visible feedback and native events repaint status and errors',()=>{
  const f=fixture(),{O,document,calls,toasts}=f;
  let state={mode:'warp',activeMode:'direct',status:'idle'};
  f.window.OC={warpStatus:()=>JSON.stringify(state),warpRefreshGeo:()=>calls.push(['geo']),
    warpRotate:s=>calls.push(['rotate',s]),warpSetConfig:s=>calls.push(['config',JSON.parse(s)])};
  f.context.OC=f.window.OC;f.load('native');f.load('settings');
  O.openWarpSettings();
  const button=text=>{const el=[...document.querySelectorAll('button')].find(e=>e.textContent.includes(text));assert(el,'missing button '+text);return el};
  button('Сменить IP').click();assert.deepEqual(calls.at(-1),['rotate','session-fixture']);assert(toasts.at(-1)[0].includes('IP'));
  button('Проверить IP').click();assert.deepEqual(calls.at(-1),['geo']);assert(toasts.at(-1)[0].includes('IP'));
  button('WARP + Scanner').click();assert.deepEqual(calls.at(-1),['config',{mode:'warp_scan'}]);assert(toasts.at(-1)[0].includes('WARP'));
  f.window.OCEvent('warp',{mode:'warp_scan',activeMode:'warp_scan',status:'connected',ip:'192.0.2.42',city:'Fixture City',country:'ZZ'});
  assert(document.body.textContent.includes('192.0.2.42'));assert(document.body.textContent.includes('Fixture City'));assert(document.querySelector('.dot.ok'));
  f.window.OCEvent('warp',{mode:'warp',status:'error',error:'Fixture tunnel failure'});
  assert(document.body.textContent.includes('Fixture tunnel failure'));assert(document.querySelector('.dot.err'));
  O.openWarpSettings();f.window.OCEvent('warp',{mode:'warp',status:'connected',ip:'192.0.2.99'});
  assert(document.body.lastElementChild.textContent.includes('192.0.2.99'),'reopened sheet receives status events');
});
test('common model list renders accessible SVG capabilities from metadata, not model names',()=>{
  const f=fixture(),{O,document}=f,selected=[];
  const definitions=[
    ['attachment',{attachment:true},1],['modalities',{modalities:{input:['text','image']}},1],
    ['capabilities',{capabilities:{input:{image:true},reasoning:true}},2],
    ['reasoning',{reasoning:true},1],['vision-reasoning-name-only',{},0]
  ];
  O.allModels=()=>definitions.map(([mid,m])=>({pid:'fixture',mid,name:mid,m}));
  O.modelOnline=()=>true;O.isModelFree=()=>true;O.brandIcon=()=>null;O.readCfgObj=()=>({provider:{}});
  O.setModel=(...v)=>selected.push(v);f.load('pickers');O.openModels();
  const rows=[...document.querySelectorAll('.model-row')];assert.equal(rows.length,definitions.length);
  for(const [name,,count] of definitions){
    const row=rows.find(r=>r.querySelector('.model-row-title').textContent===name);assert(row);
    const caps=[...row.querySelectorAll('.model-capability')];assert.equal(caps.length,count,name);
    for(const cap of caps){assert(cap.querySelector('svg path,svg circle,svg rect'),'missing actual SVG geometry');assert(cap.getAttribute('aria-label'));assert(cap.title)}
  }
  rows.find(r=>r.querySelector('.model-row-title').textContent==='reasoning').click();
  assert.deepEqual(selected,[['fixture','reasoning']]);
});
