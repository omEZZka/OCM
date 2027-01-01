(function(){
const O=window.OCM;
const PATH='/root/.config/opencode/ui.json';
const TPL_DIR='/root/.config/opencode/ui-templates';
const STYLE_ID='ocm-ui-custom';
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

// Реестр частей интерфейса. id — то, чем элемент называется в ui.json (elements),
// sel — реальный CSS-селектор в разметке. Скрытие и стили работают и по сырому sel.
const ELEMENTS=[
  {id:'app',name:'Всё приложение',sel:'#app'},
  {id:'main',name:'Область панелей',sel:'#main'},
  {id:'header',name:'Шапка',sel:'#top'},
  {id:'header_left',name:'Левая кнопка шапки',sel:'.top-left-box'},
  {id:'menu_btn',name:'Кнопка меню',sel:'.top-menu-btn'},
  {id:'mascot_slot',name:'Маскот в шапке',sel:'.liry-slot'},
  {id:'mascot_ring',name:'Кольцо маскота',sel:'.liry-ring'},
  {id:'mascot_pill',name:'Табличка с именем и статусом',sel:'.liry-pill'},
  {id:'more_btn',name:'Кнопка «Ещё»',sel:'.top-right-pill'},
  {id:'top_chips',name:'Чипы в шапке',sel:'.top-session-chips'},
  {id:'tokens_chip',name:'Чип токенов',sel:'.top-session-chips .session-token-chip:not(.speed-chip):not(.session-voice-chip)'},
  {id:'speed_chip',name:'Чип скорости',sel:'.speed-chip'},
  {id:'voice_chip',name:'Чип голоса',sel:'.top-session-chips .session-voice-chip'},
  {id:'banner',name:'Баннер подключения',sel:'#banner'},
  {id:'bottom_bar',name:'Нижняя панель вкладок',sel:'#bottom-bar'},
  {id:'tabs_bar',name:'Полоса вкладок',sel:'.glass-tabs'},
  {id:'tab_btn',name:'Кнопка вкладки',sel:'.glass-tab'},
  {id:'tab_icon',name:'Иконка вкладки',sel:'.glass-tab .ic'},
  {id:'tab_badge',name:'Бейдж вкладки',sel:'.glass-tab .tab-badge'},
  {id:'tab_dot',name:'Точка вкладки',sel:'.glass-tab .tab-dot'},
  {id:'bg_aur',name:'Живой фон (свечение)',sel:'.aur'},
  {id:'bg_mat',name:'Матовая подложка',sel:'.mat'},
  {id:'pane_files',name:'Панель файлов',sel:'#pane-files'},
  {id:'pane_chat',name:'Панель чата',sel:'#pane-chat'},
  {id:'pane_side',name:'Боковая панель',sel:'#pane-side'},
  {id:'side_tabs',name:'Переключатель терминал/изменения',sel:'#side-tabs'},
  {id:'msgs',name:'Лента сообщений',sel:'#msgs'},
  {id:'msg_user',name:'Сообщения пользователя',sel:'.msg.user'},
  {id:'msg_assistant',name:'Сообщения ассистента',sel:'.msg.assistant'},
  {id:'msg_body',name:'Тело сообщения',sel:'.msg .m-body'},
  {id:'msg_meta',name:'Подпись под сообщением',sel:'.m-meta'},
  {id:'msg_text',name:'Текст ответа',sel:'.msg.assistant .p-text'},
  {id:'code_block',name:'Блоки кода',sel:'.codeblock'},
  {id:'tool_stack',name:'Столбик действий агента',sel:'.tool-stack'},
  {id:'response_metrics',name:'Строка метрик ответа',sel:'.response-metrics'},
  {id:'status_line',name:'Строка статуса (thinking)',sel:'.status-line'},
  {id:'thinking_status',name:'Индикатор thinking',sel:'.thinking-status'},
  {id:'errbox',name:'Блок ошибки',sel:'.errbox'},
  {id:'dock',name:'Док под лентой',sel:'#dock'},
  {id:'jump_btn',name:'Кнопка вниз',sel:'#jump'},
  {id:'child_sessions',name:'Кнопки дочерних чатов',sel:'.chat-child-sessions'},
  {id:'hub',name:'Заставка пустого чата',sel:'.empty.hub'},
  {id:'hub_title',name:'Приветствие',sel:'.hub-title'},
  {id:'hub_sub',name:'Подзаголовок заставки',sel:'.hub-sub'},
  {id:'hub_grid',name:'Сетка идей',sel:'.hub-grid'},
  {id:'hub_card',name:'Карточка идеи',sel:'.hub-card'},
  {id:'hub_children',name:'Дочерние чаты на заставке',sel:'.hub-children'},
  {id:'composer',name:'Композер',sel:'#composer'},
  {id:'cbox',name:'Коробка ввода',sel:'.cbox'},
  {id:'attach_btn',name:'Кнопка скрепки',sel:'.attach-btn'},
  {id:'plus_menu',name:'Меню скрепки',sel:'.plus-menu'},
  {id:'agent_pill',name:'Чип агента',sel:'.agent-pill'},
  {id:'model_pill',name:'Чип модели',sel:'.model-pill'},
  {id:'mic_btn',name:'Кнопка микрофона',sel:'.mic-btn'},
  {id:'send_btn',name:'Кнопка отправки',sel:'#send'},
  {id:'custom_chips',name:'Свои чипы композера',sel:'.ui-custom-chips'},
  {id:'attachments',name:'Прикреплённые файлы',sel:'.atts'},
  {id:'nokey',name:'Предупреждение о моделях',sel:'.nokey'},
  {id:'drawer',name:'Меню сессий (drawer)',sel:'.lcd'},
  {id:'drawer_search',name:'Поиск в меню сессий',sel:'.lcd-srch'},
  {id:'drawer_profile',name:'Профиль в меню сессий',sel:'.lcd-prof'},
  {id:'drawer_list',name:'Список сессий',sel:'.lcd-list'},
  {id:'sheet',name:'Шторка/меню',sel:'.sheet'},
  {id:'toast',name:'Всплывающее сообщение',sel:'#toast'},
  {id:'widget_card',name:'Карточка виджета',sel:'.ocm-w-card'},
  {id:'widget_chips',name:'Чипы виджета',sel:'.ocm-w-chips'}
];
const ELEMENT_IDS=new Set(ELEMENTS.map(x=>x.id));

const MAX_CSS=24000, MAX_VAR=160;
// Селектор из конфига: только безопасные символы, без фигурных скобок и @.
const SEL_RE=/^[A-Za-z0-9_.#>+~*,\-\s:=\(\)"'\[\]]+$/;
const cleanSel=s=>{s=String(s||'').trim().slice(0,200);return s&&SEL_RE.test(s)&&!/[{};@\\]/.test(s)?s:''};
const cleanCss=s=>String(s==null?'':s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').slice(0,MAX_CSS);
const cleanVarName=k=>/^--[A-Za-z0-9_-]{1,60}$/.test(String(k||''))?String(k):'';
const cleanVarValue=v=>{const s=String(v==null?'':v).replace(/[\x00-\x1f]/g,'').trim();return /[;{}<>]/.test(s)?'':s.slice(0,MAX_VAR)};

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
// Элемент интерфейса: id из реестра или свой селектор (sel), скрытие и свой CSS.
const cleanElement=x=>{
  if(!x||typeof x!=='object'||Array.isArray(x))return null;
  const out={};
  const id=String(x.id||'').trim().slice(0,60);
  if(id&&ELEMENT_IDS.has(id))out.id=id;
  else if(id&&cleanSel(id))out.sel=cleanSel(id);
  const sel=x.sel!=null&&x.sel!==''?cleanSel(x.sel):'';
  if(sel)out.sel=sel;
  if(!out.id&&!out.sel)return null;
  if(typeof x.hidden==='boolean')out.hidden=x.hidden;
  if(typeof x.css==='string'&&x.css.trim())out.css=cleanCss(x.css);
  return out;
};
const cleanVars=v=>{
  if(!v||typeof v!=='object'||Array.isArray(v))return null;
  const out={};let n=0;
  for(const k of Object.keys(v)){
    if(n>=80)break;
    const name=cleanVarName(k);if(!name)continue;
    const val=cleanVarValue(v[k]);if(!val)continue;
    out[name]=val;n++;
  }
  return n?out:null;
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
  if(Array.isArray(raw.elements)){
    const list=[];
    for(const x of raw.elements){const e=cleanElement(x);if(e)list.push(e)}
    if(list.length)out.elements=list.slice(0,200);
  }
  if(typeof raw.css==='string'&&raw.css.trim())out.css=cleanCss(raw.css);
  const vars=cleanVars(raw.vars);if(vars)out.vars=vars;
  if(typeof raw.profile==='string'&&/^[a-z0-9_-]{1,48}$/i.test(raw.profile))out.profile=raw.profile;
  return out;
}
O.uiConfig=()=>current;
O.uiProfile=()=>current.profile||activeId;
O.uiConfigValidate=validate;
O.BLANK_UI_TEMPLATE=()=>JSON.parse(JSON.stringify(BLANK));
O.uiElements=()=>ELEMENTS.map(x=>Object.assign({},x));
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

// ---- применение стилей: :root-переменные, скрытие и CSS элементов, сырой CSS ----
const regSel=id=>{const r=ELEMENTS.find(x=>x.id===id);return r?r.sel:''};
O.uiElementSel=id=>regSel(id);
const styleText=(cfg)=>{
  const out=[];
  const vars=cfg.vars||{};
  const vk=Object.keys(vars);
  if(vk.length)out.push(':root{'+vk.map(k=>k+':'+vars[k]+' !important').join(';')+'}');
  const items=Array.isArray(cfg.elements)?cfg.elements:[];
  for(const e of items){
    const sel=e.id?regSel(e.id):(e.sel||'');
    if(!sel)continue;
    if(e.hidden)out.push(sel+'{display:none !important}');
    if(e.css)out.push(sel+'{'+e.css+'}');
  }
  if(typeof cfg.css==='string'&&cfg.css.trim())out.push(cfg.css);
  return out.join('\n');
};
O.uiStyleText=()=>styleText(current);
let styleEl=null;
function applyStyle(){
  const text=styleText(current);
  const doc=typeof document!=='undefined'?document:null;
  if(!doc||!doc.head||!doc.createElement)return text;
  if(!styleEl||!styleEl.isConnected){
    styleEl=doc.getElementById(STYLE_ID);
    if(!styleEl){styleEl=doc.createElement('style');styleEl.id=STYLE_ID}
  }
  if(!text){if(styleEl){styleEl.remove();styleEl=null}return ''}
  styleEl.textContent=text;
  doc.head.appendChild(styleEl); // в конец, чтобы наши переменные побеждали темы
  return text;
}
O.uiApplyStyle=applyStyle;

const applyEmpty=()=>{current={};signature='{}';applyStyle();O.emit('ui_config',current);if(O.refreshNavigation)O.refreshNavigation()};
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
  applyStyle();
  O.emit('ui_config',current);
  if(O.refreshNavigation)O.refreshNavigation();
  return true;
};
O.uiConfigReset=()=>{
  current={};signature='';
  try{const r=O.native.fs('delete',PATH,'');if(!r||!r.ok)throw new Error(r&&r.err||'Не удалось удалить ui.json')}
  catch(e){O.toast(e.message||'Не удалось сбросить интерфейс');return false}
  applyStyle();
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
    if(ok){applyStyle();O.emit('ui_config',current);if(O.refreshNavigation)O.refreshNavigation()}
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
