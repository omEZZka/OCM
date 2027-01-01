(function(){
const O=window.OCM;
const PATH='/root/.config/opencode/ui.json';
const TPL_DIR='/root/.config/opencode/ui-templates';
const BLANK={version:1,
  top:[{id:'tokens',hidden:true},{id:'speed',hidden:true},{id:'voice',hidden:true}],
  home:[{id:'idea_0',hidden:true},{id:'idea_1',hidden:true},{id:'idea_2',hidden:true},{id:'idea_3',hidden:true}],
  chips:[],
  widgets:[{id:'session',hidden:true},{id:'project',hidden:true},{id:'quick',hidden:true}]
};
// Полный пользовательский профиль: все чипы композера, живая скорость, идеи и виджеты.
const FULL={version:1,
  top:[{id:'tokens'},{id:'speed'},{id:'voice'}],
  home:[],
  chips:[
    {id:'c_new',label:'Новый чат',icon:'plus',action:'new_chat'},
    {id:'c_files',label:'Файлы',icon:'files',action:'files'},
    {id:'c_term',label:'Терминал',icon:'term',action:'term'},
    {id:'c_changes',label:'Изменения',icon:'changes',action:'changes'},
    {id:'c_settings',label:'Настройки',icon:'sliders',action:'settings'},
    {id:'c_appearance',label:'Оформление',icon:'palette',action:'appearance'},
    {id:'c_models',label:'Модели',icon:'cpu',action:'models'}
  ],
  widgets:[]
};
const AREAS=new Set(['tabs','top','more','home','chips','widgets']);
const ACTIONS=new Set(['chat','files','term','changes','settings','appearance','models','new_chat','open_files','open_term','prompt','open_url','open_app','preview','restart_server','voices','local_models']);
let current={},signature='',timer=0,started=false,activeId='__default';

const cleanItem=x=>{
  if(!x||typeof x!=='object'||Array.isArray(x))return null;
  const id=String(x.id||'').trim().slice(0,48),action=String(x.action||'').trim().toLowerCase();
  if(!/^[a-z0-9_-]+$/i.test(id)||(action&&!ACTIONS.has(action)))return null;
  const item={id};if(action)item.action=action;
  for(const k of ['label','icon','text','target','sub','title'])if(typeof x[k]==='string')item[k]=x[k].slice(0,240);
  if(typeof x.hidden==='boolean')item.hidden=x.hidden;
  if(Number.isFinite(x.order))item.order=Math.max(-1000,Math.min(1000,x.order));
  return item;
};
function validate(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.version!==1)throw new Error('Expected ui.json version 1');
  const out={version:1};
  for(const area of AREAS){
    const src=raw[area];if(src==null)continue;
    if(!Array.isArray(src))throw new Error(area+' must be an array');
    const seen=new Set(),items=[];
    for(const x of src){
      if(x&&typeof x==='object'&&x.hidden===true&&typeof x.id==='string'&&/^[a-z0-9_-]+$/i.test(x.id)){
        if(!seen.has(x.id)){seen.add(x.id);items.push({id:x.id,hidden:true})}continue;
      }
      const item=cleanItem(x);if(!item||seen.has(item.id))continue;seen.add(item.id);items.push(item)
    }
    out[area]=items;
  }
  if(typeof raw.profile==='string'&&/^[a-z0-9_-]{1,48}$/i.test(raw.profile))out.profile=raw.profile;
  return out;
}
O.uiConfig=()=>current;
O.uiProfile=()=>current.profile||activeId;
O.uiConfigValidate=validate;
O.BLANK_UI_TEMPLATE=()=>JSON.parse(JSON.stringify(BLANK));
O.uiConfigItems=(area,defaults)=>{
  const patch=current[area];if(!Array.isArray(patch))return defaults;
  const result=defaults.map(x=>Object.assign({},x));
  for(const p of patch){
    const i=result.findIndex(x=>x.id===p.id);
    if(p.hidden){if(i>=0)result.splice(i,1);continue}
    if(i>=0)Object.assign(result[i],p);
    else result.push(p);
  }
  return result.sort((a,b)=>(a.order??0)-(b.order??0));
};
O.uiAction=(item)=>{
  if(!item)return;
  const target=String(item.target||item.text||'');
  switch(item.action){
    case'chat':case'files':case'term':case'changes':O.setTab(item.action);break;
    case'settings':O.openSettings();break;
    case'appearance':O.openThemes();break;
    case'models':O.openModels();break;
    case'new_chat':O.dispatchAction('new_chat');break;
    case'open_files':O.setTab('files');break;
    case'open_term':O.setTab('term');break;
    case'prompt':if(target)O.dispatchAction('prompt',target);break;
    case'open_url':if(target)O.openUrl(target);break;
    case'open_app':if(target)O.native.openApp(target);break;
    case'preview':O.openPreview(target||undefined);break;
    case'restart_server':O.dispatchAction('restart_server');break;
    case'voices':O.openVoiceSettings();break;
    case'local_models':O.openLocalModels();break;
  }
};
const applyEmpty=()=>{current={};signature='{}';O.emit('ui_config',current);if(O.refreshNavigation)O.refreshNavigation()};
O.uiConfigReload=async({quiet=false}={})=>{
  const r=O.native.readText(PATH);
  if(!r||!r.ok){if(signature!=='{}')applyEmpty();return false}
  const sig=r.text;
  if(sig===signature)return false;
  let next;
  try{next=validate(JSON.parse(sig))}
  catch(e){if(!quiet&&O.toast)O.toast('Интерфейсный конфиг: '+(e.message||e),3000);return false}
  current=next;signature=sig;
  activeId=next.profile||'__default';
  O.emit('ui_config',current);
  if(O.refreshNavigation)O.refreshNavigation();
  return true;
};
O.uiConfigReset=()=>{
  current={};signature='';
  try{const r=O.native.fs('delete',PATH,'');if(!r||!r.ok)throw new Error(r&&r.err||'Не удалось удалить ui.json')}
  catch(e){O.toast(e.message||'Не удалось сбросить интерфейс');return false}
  O.emit('ui_config',current);if(O.refreshNavigation)O.refreshNavigation();O.toast('Интерфейс сброшен');return true;
};
const tplList=()=>{
  const list=[
    {id:'__default',name:'Стандартный',desc:'Предустановленный интерфейс',patch:{version:1},builtin:true},
    {id:'__custom',name:'Пользовательский',desc:'Все чипы, скорость ответа и виджеты',patch:JSON.parse(JSON.stringify(FULL)),builtin:true},
    {id:'__blank',name:'Пустой лист',desc:'Только композер чата и базовая навигация',patch:JSON.parse(JSON.stringify(BLANK)),builtin:true}
  ];
  const ls=O.native.ls(TPL_DIR);
  if(ls&&ls.ok&&Array.isArray(ls.items)){
    ls.items.filter(x=>x&&!x.dir&&/\.json$/i.test(x.name)).sort((a,b)=>String(a.name).localeCompare(String(b.name))).forEach(f=>{
      const r=O.native.readText(TPL_DIR+'/'+f.name);if(!r||!r.ok)return;
      try{
        const raw=JSON.parse(r.text),patch=validate(raw);
        list.push({id:f.name,name:String(raw.name||f.name.replace(/\.json$/i,'')),desc:'Свой шаблон',patch,file:f.name,builtin:false});
      }catch(_){}
    });
  }
  return list;
};
O.uiTemplates=()=>tplList().map(t=>Object.assign({},t,{active:t.id===(current.profile||activeId)}));
O.uiTemplateApply=async(tpl)=>{
  if(!tpl)return false;
  if(tpl.id==='__default'){
    const ok=O.uiConfigReset();
    activeId='__default';
    if(ok){O.emit('ui_config',current);if(O.refreshNavigation)O.refreshNavigation()}
    return ok;
  }
  let patch;try{patch=validate(tpl.patch||{version:1})}catch(e){O.toast(e.message);return false}
  patch.profile=tpl.id;
  const r=O.native.writeText(PATH,JSON.stringify(patch,null,2));
  if(!r||!r.ok){O.toast(r&&r.err||'Не удалось применить шаблон');return false}
  activeId=tpl.id;
  await O.uiConfigReload({quiet:true});
  O.toast('Шаблон: '+tpl.name);return true;
};
O.uiTemplateCreate=(base)=>{
  const custom=tplList().filter(x=>!x.builtin),n=custom.length+1;
  let num=n;while(custom.some(x=>x.name==='Новый шаблон '+num))num++;
  const file='tpl-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6)+'.json';
  const data=Object.assign({name:'Новый шаблон '+num},JSON.parse(JSON.stringify(base&&base.patch?base.patch:BLANK)));
  data.profile='';
  const dir=O.native.fs('mkdir',TPL_DIR,'');
  if(dir&&dir.ok===false){O.toast(dir.err||'Не удалось создать папку шаблонов');return null}
  const r=O.native.writeText(TPL_DIR+'/'+file,JSON.stringify(data,null,2));
  if(!r||!r.ok){O.toast(r&&r.err||'Не удалось создать шаблон');return null}
  const tpl={id:file,name:data.name,desc:'Свой шаблон',patch:validate(data),file,builtin:false};
  O.uiTemplateApply(tpl);
  return tpl;
};
O.uiTemplateSave=(tpl,name,raw)=>{
  if(!tpl||!tpl.file)return false;
  let patch;try{patch=validate(raw)}catch(e){O.toast('Шаблон: '+e.message,3000);return false}
  const nm=String(name||tpl.name||'').trim();if(!nm){O.toast('Введи название шаблона');return false}
  const r=O.native.writeText(TPL_DIR+'/'+tpl.file,JSON.stringify(Object.assign({},patch,{name:nm}),null,2));
  if(!r||!r.ok){O.toast(r&&r.err||'Не удалось сохранить шаблон');return false}
  O.toast('Шаблон сохранён');return true;
};
O.uiTemplateDelete=tpl=>{
  if(!tpl||!tpl.file)return false;
  const r=O.native.fs('delete',TPL_DIR+'/'+tpl.file,'');
  if(r&&r.ok===false){O.toast(r.err||'Не удалось удалить шаблон');return false}
  return true;
};
O.uiConfigStart=()=>{
  if(started)return;started=true;
  O.uiConfigReload({quiet:true});
  const poll=()=>{if(!document.hidden)O.uiConfigReload({quiet:true});timer=setTimeout(poll,1600)};
  timer=setTimeout(poll,1600);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)O.uiConfigReload({quiet:true})});
};
})();
