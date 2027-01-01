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

  // full-UI engine: registry ids, raw selectors, per-element css, root vars, global css
  const reg=O.uiElements();
  assert(reg.length>=40,'registry should cover the whole UI');
  assert(reg.every(x=>x.id&&x.sel&&x.name),'registry rows need id/sel/name');
  assert.equal(new Set(reg.map(x=>x.id)).size,reg.length,'registry ids must be unique');
  assert(O.uiElementSel('composer')==='#composer');
  assert.equal(O.uiElementSel('nope'),'');
  files[PATH]=JSON.stringify({version:1,
    elements:[
      {id:'tabs_bar',hidden:true},
      {id:'speed_chip',css:'color:red;'},
      {sel:'.my-widget > b',css:'background:url(javascript:alert(1))'},
      {id:'bad id {',hidden:true},
      {sel:'body{display:none}',css:'x:y'},
      {id:'composer',css:''}
    ],
    vars:{'--lc-pr':'#6250ad','--lc-font':'Inter, sans-serif','--bad':'a;b{c}','not-a-var':'1'},
    css:'.hub-card{border-radius:0}'
  });
  assert.equal(await O.uiConfigReload({quiet:true}),true);
  const els=O.uiConfig().elements;
  assert.equal(els.map(x=>x.id||x.sel).join('|'),'tabs_bar|speed_chip|.my-widget > b|composer');
  const st=O.uiStyleText();
  assert(st.includes('.glass-tabs{display:none !important}'));
  assert(st.includes('.speed-chip{color:red;}'));
  assert(st.includes('.my-widget > b{background:url(javascript:alert(1))}'));
  assert(st.includes(':root{--lc-pr:#6250ad !important;--lc-font:Inter, sans-serif !important}'));
  assert(st.includes('.hub-card{border-radius:0}'));
  assert(!st.includes('not-a-var'));
  assert(!st.includes('body{display:none'));
  assert.equal(O.uiApplyStyle(),st);

  // template with the new keys round-trips through save/apply
  files[PATH]=JSON.stringify({version:1,elements:[{id:'banner',hidden:true}],vars:{'--lc-pr':'#111'},css:'#top{opacity:.9}'});
  assert.equal(await O.uiConfigReload({quiet:true}),true);
  const cur=JSON.parse(JSON.stringify(O.uiConfig()));
  const t2=O.uiTemplateCreate({patch:cur});
  assert(t2&&t2.file);
  const saved2=JSON.parse(files[TPL+'/'+t2.file]);
  assert.equal(saved2.elements[0].id,'banner');
  assert.equal(saved2.vars['--lc-pr'],'#111');
  assert.equal(saved2.css,'#top{opacity:.9}');
  await O.uiTemplateApply(O.uiTemplates().find(x=>x.id===t2.id));
  assert(O.uiStyleText().includes('#banner{display:none !important}'));
  O.uiTemplateDelete(t2);

  // plain version-1 config without the new keys still works and emits nothing extra
  files[PATH]=JSON.stringify({version:1,chips:[{id:'x',label:'X',action:'prompt',text:'hi'}]});
  assert.equal(await O.uiConfigReload({quiet:true}),true);
  assert.equal(O.uiStyleText(),'');
  assert.equal(O.uiConfigItems('chips',[]).map(x=>x.id).join('|'),'x');
  console.log('ui-config-dom: OK');
})().catch(e=>{console.error(e);process.exitCode=1});
