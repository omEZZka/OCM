const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');

const PATH='/root/.config/opencode/ui.json',TPL='/root/.config/opencode/ui-templates';
const files={};let deleted='';const listeners={};
const O={
  native:{
    readText:p=>p in files?{ok:true,text:files[p]}:{ok:false,err:'missing'},
    writeText:(p,t)=>{files[p]=t;return{ok:true}},
    fs:(op,p)=>{if(op==='mkdir')return{ok:true};if(op==='delete'){deleted='delete:'+p;if(p in files){delete files[p];return{ok:true}}return{ok:false,err:'missing'}}return{ok:false}},
    ls:dir=>{const pre=dir.replace(/\/$/,'')+'/';return{ok:true,items:Object.keys(files).filter(p=>p.startsWith(pre)&&!p.slice(pre.length).includes('/')).map(p=>({name:p.slice(pre.length),dir:false,size:files[p].length}))}}
  },
  emit:(name,data)=>{(listeners[name]||[]).forEach(fn=>fn(data))},
  on:(name,fn)=>(listeners[name]||=[]).push(fn),
  toast:text=>{O.toasts.push(text)},toasts:[],
  setTab:id=>{O.lastTab=id},openSettings(){},openThemes(){},openModels(){},
  dispatchAction:(...args)=>{O.lastDispatch=args},openVoiceSettings(){},openLocalModels(){}
};
const context={window:{OCM:O},document:{hidden:false,addEventListener(){}},setTimeout:()=>1,clearTimeout(){},JSON,Set,Number,String,Error,console};
vm.runInNewContext(fs.readFileSync(require.resolve('../app/src/main/assets/ui/js/ui-config.js'),'utf8'),context);

(async()=>{
  files[PATH]=JSON.stringify({version:1,tabs:[{id:'files',hidden:true},{id:'tools',label:'Tools',icon:'terminal',action:'term'}],chips:[{id:'quick',label:'Quick',action:'prompt',text:'inspect'}]});
  assert.equal(await O.uiConfigReload({quiet:true}),true);
  let tabs=O.uiConfigItems('tabs',[{id:'chat',action:'chat'},{id:'files',action:'files'}]);
  assert.deepEqual(tabs.map(x=>x.id),['chat','tools']);
  O.uiAction(O.uiConfigItems('chips',[])[0]);
  assert.deepEqual(O.lastDispatch,['prompt','inspect']);
  assert.equal(await O.uiConfigReload({quiet:true}),false);

  files[PATH]='{bad json';
  assert.equal(await O.uiConfigReload({quiet:true}),false);
  assert.equal(O.uiConfigItems('chips',[])[0].id,'quick');

  // bad action dropped, valid sibling kept
  files[PATH]=JSON.stringify({version:1,chips:[{id:'bad',label:'Bad',action:'run_cmd'},{id:'ok',label:'Ok',action:'chat'}]});
  assert.equal(await O.uiConfigReload({quiet:true}),true);
  assert.deepEqual(O.uiConfigItems('chips',[]).map(x=>x.id),['ok']);

  // missing file returns to default live
  delete files[PATH];
  assert.equal(await O.uiConfigReload({quiet:true}),false);
  assert.deepEqual(O.uiConfigItems('chips',[{id:'def'}]).map(x=>x.id),['def']);

  // templates: 1 default, 2 blank sheet
  const builtins=O.uiTemplates();
  assert.equal(builtins.map(x=>x.id).join(','),'__default,__custom,__blank');
  assert.equal(builtins[1].name,'Пользовательский');
  assert.equal(builtins[2].name,'Пустой лист');
  await O.uiTemplateApply(builtins[2]);
  const blank=JSON.parse(files[PATH]);
  assert.equal(blank.version,1);
  assert(blank.top.some(x=>x.id==='tokens'&&x.hidden));
  assert(blank.home.every(x=>x.hidden));
  assert(blank.widgets.every(x=>x.hidden));
  assert.equal(blank.chips.length,0);
  assert.equal(O.uiConfigItems('top',[{id:'tokens'},{id:'voice'}]).length,0);

  // create new makes a blank template file and applies it
  const created=O.uiTemplateCreate();
  assert(created&&created.file&&created.name.startsWith('Новый шаблон'));
  const raw=JSON.parse(files[TPL+'/'+created.file]);
  assert.equal(raw.name,created.name);assert.equal(raw.version,1);assert(raw.home.every(x=>x.hidden));
  assert.equal(O.uiTemplates().length,4);

  // edit/save custom template
  assert.equal(O.uiTemplateSave(created,'Мой', {version:1,chips:[{id:'x',label:'X',action:'prompt',text:'hi'}]}),true);
  const saved=JSON.parse(files[TPL+'/'+created.file]);
  assert.equal(saved.name,'Мой');assert.equal(saved.chips[0].id,'x');
  assert.equal(O.uiTemplateSave(created,'Мой',{version:2}),false);

  // default template resets ui.json (other templates remain)
  await O.uiTemplateApply(O.uiTemplates()[0]);
  assert.equal(PATH in files,false);
  assert.equal(deleted,'delete:'+PATH);

  // delete custom template
  assert.equal(O.uiTemplateDelete(created),true);
  assert.equal(TPL+'/'+created.file in files,false);
  assert.equal(O.uiTemplates().length,3);
  console.log('ui-config-dom: OK');
})().catch(e=>{console.error(e);process.exitCode=1});
