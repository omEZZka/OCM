(function(){
const O=window.OCM,h=O.h,S=O.S,api=O.api,bus=O.bus;
let built=false,tab='chat',sideTab='term',T={},P={},B={},SP={},SB={};
const wide=()=>innerWidth>=820;

O.tr=(en,ru)=>(O.store.get('lang','ru')==='en'?en:ru);

// Основная навигация по рабочим панелям.
const DEFAULT_NAV=[
  {id:'chat',action:'chat',icon:'chat',label:()=>O.tr('Chat','Чат')},
  {id:'files',action:'files',icon:'files',label:()=>O.tr('Files','Файлы')},
  {id:'term',action:'term',icon:'term',label:()=>O.tr('Terminal','Терминал')},
  {id:'changes',action:'changes',icon:'changes',label:()=>O.tr('Changes','Изменения')}
];
const navItems=()=>{
  const base=DEFAULT_NAV.map(x=>Object.assign({},x,{label:x.label()}));
  const items=O.uiConfigItems?O.uiConfigItems('tabs',base):base;
  if(!items.some(x=>x.id==='chat'))items.unshift(Object.assign({},base[0],{order:-1}));
  return items;
};

function build(){
  if(built)return;built=true;
  const app=O.$('#app');

  // Шапка: стеклянные капсулы — меню слева, Лира по центру (liry.js), голос+ещё справа.
  T.menu=h('button',{class:'top-menu-btn','aria-label':O.tr('Menu','Меню'),onclick:()=>O.openSessions()},O.icon('menu'));
  T.tokens=h('button',{class:'session-token-chip',title:O.tr('Session tokens','Токены сессии'),onclick:()=>O.openTokensModal()});
  const topLeft=h('div',{class:'top-left-box'},T.menu);
  // скрытый слот для совместимости: liry.js ищет .top-status-btn
  T.status=h('span',{class:'top-status-btn',style:{display:'none'},'aria-hidden':'true'});
  T.voice=h('button',{class:'pill-ibtn session-voice-chip','aria-label':O.tr('Voice mode','Голосовой режим'),title:O.tr('Voice mode','Голосовой режим'),onclick:()=>O.openVoiceChat&&O.openVoiceChat()},O.icon('wave'));
  T.more=h('button',{class:'pill-ibtn','aria-label':O.tr('More','Ещё'),title:O.tr('More','Ещё'),onclick:openMore},O.icon('dots'));
  T.topChips=h('div',{class:'top-session-chips'});
  const topRight=h('div',{class:'top-right-wrap'},h('div',{class:'top-right-pill'},T.more),T.topChips);
  const top=h('div',{id:'top',class:'liry-top'},topLeft,h('div',{class:'liry-slot','aria-hidden':'true'}),topRight);

  T.banner=h('div',{id:'banner',class:'hide'});

  // Панели: файлы, чат, лента новостей, боковая (терминал/изменения).
  P.files=h('div',{id:'pane-files',class:'pane'});
  P.chat=h('div',{id:'pane-chat',class:'pane'});
  P.side=h('div',{id:'pane-side',class:'pane'});

  SP.term=h('div',{class:'side-pane'});
  SP.changes=h('div',{class:'side-pane'});
  SB.term=h('button',{onclick:()=>O.setTab('term')},O.tr('Terminal','Терминал'));
  SB.changes=h('button',{onclick:()=>O.setTab('changes')},O.tr('Changes','Изменения'));
  P.side.append(h('div',{id:'side-tabs'},SB.term,SB.changes),SP.term,SP.changes);

  const main=h('div',{id:'main'},P.files,P.chat,P.side);

  // Нижняя стеклянная панель-навигация: активная вкладка — чистый тёмный круг (без WebGL-капли, она давала артефакт-«полумесяц»).
  B.tabs={};
  const glassTabs=h('div',{class:'glass-tabs'});
  O.mountTabs(glassTabs);
  renderNav(glassTabs);
  const bottomBar=h('div',{id:'bottom-bar'},glassTabs);

  // Живой фон: серая матовая масса в правом нижнем углу, видна только пока агент работает (html[data-busy=1])
  const aur=h('div',{class:'aur','aria-hidden':'true'},h('i'),h('i'),h('i')),mat=h('div',{class:'mat','aria-hidden':'true'});
  app.append(aur,mat,top,T.banner,main,bottomBar);

  O.filesInit(P.files);
  O.chatInit(P.chat);
  O.termInit(SP.term);
  O.changesInit(SP.changes);
  O.openFileManager=O.openFileManager||(dir=>{O.setTab('files');if(dir&&dir!==S.dir)O.setDir(dir);if(O.toast)O.toast(O.tr('Downloads: ','Загрузки: ')+(dir||'/sdcard/Download'),2600)});
  installNavigationGestures(app);
  renderTopChips();
  if(O.on)O.on('ui_config',()=>{renderNav(glassTabs);renderTopChips();renderMore();layout()});

  addEventListener('resize',O.debounce(layout,100));
  ['open','session','sessions','status','msg','vcs','dir','meta','diff'].forEach(e=>bus.on(e,O.debounce(updateTop,40)));
  bus.on('conn',updateBanner);
  bus.on('statuspanel',refreshStatus);
  layout();
  updateTop();
}

function installNavigationGestures(app){
  if(app._navGestures)return; app._navGestures=true;
  const tabs=()=>navItems().filter(x=>['chat','files','term','changes'].includes(x.action||x.id)).map(x=>x.action||x.id);
  let sx=0,sy=0,st=0,tracking=false;
  const ignored=e=>e.target.closest('input,textarea,button,a,[contenteditable="true"],.sheet,.sh-root,.graph-board,.xterm,.tool-stack');
  let startTarget=null;
  app.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'||ignored(e))return;
    if(e.target.closest('.lcd-scroll,.lcd-children'))return;
    sx=e.clientX;sy=e.clientY;st=Date.now();startTarget=e.target;tracking=true;
  },{passive:true});
  app.addEventListener('pointerup',e=>{
    if(!tracking)return;tracking=false;
    const t=e;if(!t)return;
    const dx=t.clientX-sx,dy=t.clientY-sy,dt=Date.now()-st;
    if(dt>850||Math.abs(dx)<48||Math.abs(dx)<Math.abs(dy)*1.35)return;
    if(dx>0){O.openSessions();return}
    const current=O.getTab();
    const list=tabs(),i=list.indexOf(current);if(i<0)return;
    const next=dx<0?list[Math.min(list.length-1,i+1)]:list[Math.max(0,i-1)];
    if(next&&next!==current){O.playSfx&&O.playSfx('tab');O.setTab(next)}
  },{passive:true});
}

function openTab(id){
  if(id==='menu'){O.playSfx('tab');O.openSessions();return}
  if(O.getTab()===id)return;
  O.playSfx('tab');
  O.setTab(id);
}

function renderNav(bar){
  if(!bar)return;
  bar.querySelectorAll('.glass-tab').forEach(x=>x.remove());B.tabs={};
  navItems().filter(item=>item.id==='chat'||item.hidden!==true).forEach(item=>{
    const action=item.action||item.id,label=item.label||item.id,ic=item.icon||item.id;
    const b=h('button',{class:'glass-tab','aria-label':label,title:label,onclick:()=>{
      if(['chat','files','term','changes'].includes(action))openTab(action);
      else if(O.uiAction)O.uiAction(item);
    }},O.tabIcon(ic),h('span',{class:'tab-dot'}),h('span',{class:'tab-badge'}));
    b.dataset.navId=item.id;B.tabs[item.id]=b;bar.append(b);
  });
}

function renderTopChips(){
  if(!T.topChips)return;
  const base=[{id:'tokens'},{id:'speed'},{id:'voice'}];
  const items=O.uiConfigItems?O.uiConfigItems('top',base):base;
  T.tokens=null;T.speed=null;T.voice=null;
  T.topChips.textContent='';
  items.forEach(item=>{
    if(item.id==='tokens'&&!item.action&&!item.hidden){T.tokens=h('button',{class:'session-token-chip',title:O.tr('Session tokens','Токены сессии'),onclick:()=>O.openTokensModal()});T.topChips.append(T.tokens);return}
    if(item.id==='speed'&&!item.action&&!item.hidden){T.speed=h('button',{class:'session-token-chip speed-chip',title:O.tr('Live speed & response time','Скорость и время ответа'),onclick:()=>{if(O.openUsage)O.openUsage()}});T.topChips.append(T.speed);return}
    if(item.id==='voice'&&!item.action&&!item.hidden){T.voice=h('button',{class:'pill-ibtn session-voice-chip','aria-label':O.tr('Voice mode','Голосовой режим'),title:O.tr('Voice mode','Голосовой режим'),onclick:()=>O.openVoiceChat&&O.openVoiceChat()},O.icon('wave'));T.topChips.append(T.voice);return}
    if(!item.action)return;
    T.topChips.append(h('button',{class:'session-token-chip ui-top-chip',title:item.title||item.label||item.id,onclick:()=>O.uiAction&&O.uiAction(item)},
      item.icon?O.icon(item.icon):null,h('span',null,item.label||item.title||item.id)));
  });
  updateTop();
  updateSpeedChip();
}
let speedTimer=0;
function currentTurn(){
  if(!S.sid)return null;
  const msgs=O.visibleMsgs?O.visibleMsgs(S.sid):[];
  for(let i=msgs.length-1;i>=0;i--)if(msgs[i]&&msgs[i].info&&msgs[i].info.role==='assistant')return msgs[i];
  return null;
}
const turnTextLen=m=>{let n=0;for(const p of (m&&m.parts)||[])if(p.type==='text')n+=String(p.text||'').length;return n};
function speedState(){
  const st=S.status&&S.status[S.sid];
  const busy=!!(st&&st.type!=='idle')||!!(O.isSessionBusy&&O.isSessionBusy(S.sid));
  const m=currentTurn(),i=m&&m.info||{};
  const start=Number(i.time&&i.time.created)||0,end=Number(i.time&&i.time.completed)||0;
  if(busy){
    if(!start)return {phase:'start'};
    const len=turnTextLen(m),now=Date.now();
    const prev=m._spd||(m._spd={t0:now,len:0,rate:0,last:now});
    if(now-prev.last>=200){const dt=(now-prev.last)/1000,dl=len-prev.len;if(dt>0&&dl>=0){const r=dl/dt;prev.rate=prev.rate?prev.rate*0.55+r*0.45:r}prev.len=len;prev.last=now}
    return {phase:'live',chars:len,rate:prev.rate,elapsed:(now-start)/1000};
  }
  if(start&&end>start&&i.tokens){return {phase:'done',elapsed:(end-start)/1000,tokens:Number(i.tokens.output)||0}}
  return null;
}
function paintSpeedChip(){
  if(!T.speed)return;
  const x=speedState();
  if(!x){T.speed.textContent='';T.speed.classList.add('empty');T.speed.removeAttribute('title');return}
  T.speed.classList.remove('empty');
  if(x.phase==='start'){T.speed.textContent=O.tr('starting','старт…')}
  else if(x.phase==='live'){
    const tps=x.chars/4/Math.max(x.elapsed,0.05);
    T.speed.textContent=(x.rate>0?Math.round(x.rate/4)+' т/с':'…')+' · '+x.elapsed.toFixed(1)+' с';
    T.speed.title=O.tr('Live speed','Скорость')+': ~'+Math.round(tps)+' '+O.tr('tokens/s','ток/с');
  }else{
    T.speed.textContent=x.tokens?Math.round(x.tokens/Math.max(x.elapsed,0.05))+' т/с · '+x.elapsed.toFixed(1)+' с':'';
  }
}
function updateSpeedChip(){
  paintSpeedChip();
  clearTimeout(speedTimer);
  const x=speedState();
  if(x&&(x.phase==='live'||x.phase==='start'))speedTimer=setTimeout(updateSpeedChip,250);
}
O.on('status',()=>updateSpeedChip());
if(O.bus&&O.bus.on){O.bus.on('part',()=>updateSpeedChip());O.bus.on('idle',()=>updateSpeedChip());O.bus.on('open',()=>updateSpeedChip())}
O.uiSpeedState=speedState;
let moreItems=[];
function renderMore(){
  const items=[];
  items.push({icon:'server',label:O.tr('Server & MCP status','Статус сервера и MCP'),sub:O.tr('Core, providers, MCP servers','Ядро, провайдеры, MCP-серверы'),fn:()=>O.openStatus()});
  items.push({icon:'folder',label:O.tr('Projects','Проекты'),sub:O.tr('New project, agent studio','Новый проект, студия агентов'),fn:()=>O.openProjects()});
  items.push({icon:'cpu',label:O.tr('Usage','Расход'),sub:O.tr('Context usage of this chat','Заполненность контекста чата'),fn:()=>O.openUsage()});
  items.push({icon:'refresh',label:O.tr('Compact session','Сжать контекст'),sub:O.tr('Summarize the current session','Сжать текущую сессию'),fn:()=>O.compactSession&&O.compactSession()});
  if(O.openMemory)items.push({icon:'memory',label:O.tr('Memory','Память'),sub:O.tr('What Liry remembers across chats','Что Лири помнит между чатами'),fn:()=>O.openMemory()});
  if(O.openTeam)items.push({icon:'bot',label:O.tr('Subagent team','Команда субагентов'),sub:O.tr('Choose how Liry delegates work','Настроить делегирование задач'),fn:()=>O.openTeam()});
  if(O.openArcade)items.push({icon:'play',label:O.tr('Liry arcade','Игровая комната'),sub:O.tr('Mini-games with Liry','Мини-игры с Лири'),fn:()=>O.openArcade()});
  if(O.openConnectors)items.push({icon:'plug',label:O.tr('Connectors','Коннекторы'),sub:O.tr('GitHub, Magnific, Meshy and more','GitHub, Magnific, Meshy и другие сервисы'),fn:()=>O.openConnectors()});
  if(O.openThemes)items.push({icon:'palette',label:O.tr('Appearance','Оформление'),sub:O.tr('Theme and accent','Тема и акцент'),fn:()=>O.openThemes()});
  // Большой каталог тем убран из основного меню; доступно обычное оформление.
  if(O.openGraphs)items.push({icon:'branch',label:O.tr('Project graph','Граф проекта'),sub:O.tr('Scenarios and connections','Сценарии и связи'),fn:()=>O.openGraphs()});
  if(O.openRemoteBuilds)items.push({icon:'cloud',label:O.tr('Remote builds','Удалённая сборка'),sub:O.tr('CI tokens: GitHub, GitLab…','Токены CI: GitHub, GitLab…'),fn:()=>O.openRemoteBuilds()});
  items.push({icon:'branch',label:O.tr('Changes','Изменения'),sub:O.tr('Session diff and git status','Диффы сессии и статус git'),fn:()=>O.setTab('changes')});
  if(O.openApiProbe)items.push({icon:'wave',label:O.tr('API probe','Прозвон по API'),sub:O.tr('Speed and first token of models','Скорость и первый токен у моделей'),fn:()=>O.openApiProbe()});
  items.push({icon:'sliders',label:O.tr('Settings','Настройки'),fn:()=>O.openSettings()});
  const defaults=items.map((x,i)=>({id:'more_'+i,icon:x.icon,label:x.label,sub:x.sub,action:'__builtin_'+i}));
  const configured=O.uiConfigItems?O.uiConfigItems('more',defaults):defaults;
  moreItems=configured.map(x=>{
    if(String(x.action||'').startsWith('__builtin_')){
      const fn=items[Number(String(x.action).slice(10))]?.fn;
      return Object.assign({},x,{_defaultFn:fn,action:null});
    }
    return x;
  });
}
function openMore(){
  O.playSfx('tab');renderMore();
  O.actions(O.tr('More','Ещё'),moreItems.map(x=>Object.assign({},x,{fn:()=>x.action?O.uiAction&&O.uiAction(x):x._defaultFn&&x._defaultFn()})));
}

function syncTabs(){
  if(!B.tabs)return;
  navItems().forEach(item=>{
    const b=B.tabs[item.id];if(!b)return;
    const on=(item.action||item.id)===tab;
    const was=b.classList.contains('active');b.classList.toggle('active',on);
    if(was&&!on){b.classList.add('leaving');setTimeout(()=>b.classList.remove('leaving'),420)}
  });
}

function layout(){
  const app=O.$('#app');
  const w=wide();
  app.dataset.mode=w?'wide':'narrow';
  P.files.classList.toggle('show',!w&&tab==='files');
  P.chat.classList.toggle('show',!w&&tab==='chat');
  P.side.classList.toggle('show',!w&&(tab==='term'||tab==='changes'));
  SP.term.classList.toggle('show',sideTab==='term');
  SP.changes.classList.toggle('show',sideTab==='changes');
  SB.term.classList.toggle('on',sideTab==='term');
  SB.changes.classList.toggle('on',sideTab==='changes');
  syncTabs();
  if(O.moveLens)O.moveLens();
  if(O.termShown)O.termShown();
}

O.getTab=()=>tab;
O.setTab=t=>{
  if(t!=='chat'&&t!=='files'&&t!=='term'&&t!=='changes')return;
  tab=t;
  if(t==='term'||t==='changes')sideTab=t;
  layout();
  if(t==='chat'&&S.sid&&O.markSessionRead)O.markSessionRead(S.sid);
  if(t==='files')O.refreshFiles(false);
  if(t==='changes')O.refreshChanges();
};
O.refreshNavigation=()=>{if(built){const bar=document.querySelector('.glass-tabs');renderNav(bar);layout()}};

O.calcSessionTokens=sid=>{
  const msgs=O.visibleMsgs(sid||S.sid);
  let input=0,output=0,reasoning=0,cache=0,total=0;
  for(const m of msgs){
    const info=m.info;
    if(info&&info.tokens){
      input+=(info.tokens.input||0);
      output+=(info.tokens.output||0);
      reasoning+=(info.tokens.reasoning||0);
      cache+=((info.tokens.cache&&info.tokens.cache.read)||0)+((info.tokens.cache&&info.tokens.cache.write)||0);
    }
  }
  total=input+output+reasoning+cache;
  const usage=O.contextUsage(sid||S.sid);
  return{input,output,reasoning,cache,total,pct:usage?usage.pct:null,lim:usage?usage.lim:null};
};

const activeContext=sid=>{
  const u=O.contextUsage(sid),msgs=O.visibleMsgs(sid||S.sid);
  const last=[...msgs].reverse().find(m=>m.info.role==='assistant'&&m.info.tokens);
  let limit=Number(u&&u.lim)||0;
  if(!limit&&last)limit=Number(O.modelInfo(last.info.providerID,last.info.modelID)?.limit?.context)||0;
  const buffer=limit?Math.min(limit,Math.max(Math.round(limit*.15),limit>=32000?16000:0)):0,total=Number(u&&u.tot)||0;
  const tok=O.calcSessionTokens(sid),usedInput=tok.input+tok.cache;
  const prompt=total?Math.min(2200,Math.max(0,total-(tok.output+tok.reasoning))):0,messages=Math.max(0,(total||usedInput)-(prompt||0));
  return{used:total,limit,buffer,free:Math.max(0,limit-total-buffer),pct:limit?Math.round(total*100/limit):0,
    parts:{prompt,tools:0,mcp:0,skills:0,memory:0,messages},tok,measured:!!last,cost:msgs.reduce((n,m)=>n+(Number(m.info.cost)||0),0)};
};
const BUILTIN_TOOLS=new Set(['invalid','question','bash','read','glob','grep','edit','write','task','webfetch','todowrite','todoread','websearch','codesearch','skill','apply_patch','patch','list','lsp','batch','multiedit','plan_enter','plan_exit']);
async function measureContext(sid){
  const ctx=activeContext(sid),messages=O.visibleMsgs(sid||S.sid),last=[...messages].reverse().find(m=>m.info.role==='assistant'&&m.info.tokens),first=messages.find(m=>m.info.role==='assistant'&&m.info.tokens),firstUser=messages.find(m=>m.info.role==='user');
  if(!ctx.limit||!S.model||!last)return ctx;
  try{
    const info=S.model;
    const raw=await api('GET','/experimental/tool?provider='+encodeURIComponent(info.providerID)+'&model='+encodeURIComponent(info.modelID)+'&directory='+encodeURIComponent(S.dir||'/root'),null,{timeout:15000});
    const list=(Array.isArray(raw)?raw:[]).map(x=>{const id=x&&(x.id||x.name);if(!id)return null;return{id,chars:String(x.description||'').length+JSON.stringify(x.parameters||x.inputSchema||{}).length}}).filter(Boolean);
    const tokensBy=id=>Math.floor(list.filter(x=>x.id===id).reduce((n,x)=>n+x.chars,0)/4);
    const skill=tokensBy('skill'),tools=Math.floor(list.filter(x=>BUILTIN_TOOLS.has(x.id)&&x.id!=='skill').reduce((n,x)=>n+x.chars,0)/4),mcp=Math.floor(list.filter(x=>!BUILTIN_TOOLS.has(x.id)).reduce((n,x)=>n+x.chars,0)/4);
    let memory=0;try{memory=Math.floor((O.memoryPrompt?O.memoryPrompt():'').length/4)}catch(e){}
    const t=first&&first.info.tokens||last.info.tokens||{},firstInput=(Number(t.input)||0)+Number(t.cache&&t.cache.read)||0,firstCacheWrite=Number(t.cache&&t.cache.write)||0;
    const firstUserChars=firstUser?firstUser.parts.filter(p=>p.type==='text').reduce((n,p)=>n+String(p.text||'').length,0):0;
    let prompt=firstInput+firstCacheWrite-skill-tools-mcp-memory-Math.floor(firstUserChars/4);
    if(!(prompt>=500&&prompt<=20000))prompt=2200;
    const used=ctx.used,parts={prompt,tools,mcp,skills:skill,memory,messages:Math.max(0,used-prompt-tools-mcp-skill-memory)};
    return Object.assign({},ctx,{parts});
  }catch(e){return ctx}
}
function contextGrid(ctx){
  const used=ctx.limit?Math.min(100,Math.round(ctx.used*100/ctx.limit)):0,buf=ctx.limit?Math.min(100-used,Math.round(ctx.buffer*100/ctx.limit)):0;
  const grid=h('div',{class:'usage-grid'});
  for(let i=0;i<100;i++)grid.append(h('i',{class:i<used?'used':i>=100-buf?'buffer':'free'}));
  return grid;
}
O.openUsage=()=>{
  const sid=S.sid,model=S.model&&O.modelInfo(S.model.providerID,S.model.modelID),name=model&&model.name||S.model&&S.model.modelID||'Модель';
  const holder=h('div',{class:'usage-card'});let sh,off=[];
  const paint=ctx=>{
    const chat=O.visibleMsgs(sid),you=chat.filter(m=>m.info.role==='user').length;
    const fmt=n=>O.fmtK(Math.max(0,Math.round(Number(n)||0)));
    const head=h('div',{class:'usage-head'},h('b',null,'Расход'),h('button',{class:'usage-see',onclick:()=>{sh.close();O.openTokenCenter()}},'Смотреть все →'));
    const title=h('div',{class:'usage-sub'},name+', лимитов нет');
    const chead=h('div',{class:'usage-context-head'},h('b',null,'Контекст'),h('span',null,ctx.limit?fmt(ctx.used)+' / '+fmt(ctx.limit)+', '+ctx.pct+'%':'Нет данных'));
    const parts=ctx.parts,rows=[['Системный промпт',parts.prompt],['Системные инструменты',parts.tools],['MCP-инструменты',parts.mcp],['Навыки',parts.skills],['Файлы памяти',parts.memory],['Сообщения',parts.messages],['Свободное место',ctx.free],['Автосжатие буфера',ctx.buffer]];
    const legend=h('div',{class:'usage-legend'},...rows.map(([label,n],i)=>h('div',{class:'usage-legend-row'},h('i',{class:'usage-mark mark-'+i}),h('span',{class:'grow'},label),h('b',null,fmt(n)),h('small',null,ctx.limit?(Math.max(0,n)*100/ctx.limit).toFixed(1)+'%':'—'))));
    const vals=[String(chat.length),'$'+(Number(ctx.cost)||0).toFixed(2),O.fmtK(ctx.tok.input+ctx.tok.cache),O.fmtK(ctx.tok.output)],labels=['Сообщения','Потрачено','Входящие токены','Исходящие токены'];
    const stats=h('div',{class:'usage-stats'},labels.map((label,i)=>h('div',{class:'usage-stat'},h('b',null,vals[i]),h('span',null,label))));
    holder.replaceChildren(head,title,chead,ctx.limit?contextGrid(ctx):h('div',{class:'mut'},'Лимит контекста для этой модели неизвестен.'),legend,h('div',{class:'usage-chat-title'},'Этот чат'),stats,h('div',{class:'usage-foot'},you+' от тебя, '+(chat.length-you)+' от OpenCode'),ctx.measured?'':h('div',{class:'usage-foot'},'Точная разбивка появится после первого ответа модели.'));
  };
  const initial=activeContext(sid);paint(initial);
  sh=O.sheet('Расход',holder,{full:true,hud:true,onClose:()=>off.forEach(fn=>fn())});
  let measured=initial;
  measureContext(sid).then(ctx=>{measured=ctx;if(sh.root.isConnected)paint(ctx)});
  const refresh=changedSid=>{
    if(changedSid&&changedSid!==sid)return;
    if(!sh.root.isConnected){off.forEach(fn=>fn());return}
    const live=activeContext(sid);
    if(measured.parts)live.parts=measured.parts;
    paint(live);
  };
  off=['msg','part','status','idle','open'].map(event=>O.bus.on(event,(eventSid)=>refresh(eventSid)));
};

O.openTokenCenter=()=>{
  const body=h('div',{class:'token-center'}),sessions=(S.sessions||[]).slice(0,80);
  const summary=h('div',{class:'token-center-summary'}),rows=h('div',{class:'token-center-list'});
  let total=0,input=0,output=0,reasoning=0,cache=0;
  sessions.forEach(s=>{const x=O.calcSessionTokens(s.id);total+=x.total;input+=x.input;output+=x.output;reasoning+=x.reasoning;cache+=x.cache});
  summary.append(h('div',{class:'token-center-total'},h('span',null,O.tr('Across loaded chats','По загруженным чатам')),h('b',null,O.fmtK(total)+' ток.')),
    h('div',{class:'token-center-split'},h('span',null,O.tr('Input','Вход'),h('b',null,O.fmtK(input))),h('span',null,O.tr('Output','Выход'),h('b',null,O.fmtK(output))),h('span',null,O.tr('Reasoning','Размышления'),h('b',null,O.fmtK(reasoning))),h('span',null,O.tr('Cache','Кэш'),h('b',null,O.fmtK(cache)))));
  const head=h('div',{class:'token-center-heading'},O.tr('Chats','Чаты'),h('span',null,O.tr('Tap for details','Нажми для подробностей')));
  sessions.forEach(s=>{const x=O.calcSessionTokens(s.id),row=h('button',{class:'token-session-row'},h('span',{class:'token-session-info'},h('b',null,O.sessionTitle(s)),h('small',null,O.tr('Input','Вход')+' '+O.fmtK(x.input)+' · '+O.tr('Output','Выход')+' '+O.fmtK(x.output)),x.pct!=null?h('i',{class:'token-progress'},h('em',{style:{width:Math.max(0,Math.min(100,x.pct))+'%'}})):null),h('strong',null,O.fmtK(x.total)+' tok'));
    row.onclick=async()=>{await O.openSession(s.id);O.openTokensModal()};rows.append(row)});
  if(!sessions.length)rows.append(h('div',{class:'token-center-empty'},O.tr('No chats loaded yet','Чаты ещё не загружены')));
  body.append(summary,head,rows);O.sheet(O.tr('Tokens and usage','Токены и расход'),body,{full:true});
};

O.openTokensModal=O.openUsage;

function updateTop(){
  if(!built)return;
  // Статус MCP: подсветка кнопки «ещё», если что-то требует внимания.
  const v=Object.values(S.mcp||{});
  const hasErr=v.some(x=>x.status==='failed'||x.status==='needs_auth');
  if(T.more)T.more.classList.toggle('active',hasErr);
  // Бейдж на вкладке «Чат», когда в другой сессии есть непрочитанное.
  if(B.tabs&&B.tabs.chat){
    const unreadHere=S.sid?((O.hasUnreadMessages&&O.hasUnreadMessages(S.sid))>0):false;
    const badge=B.tabs.chat.querySelector('.tab-badge');
    if(badge)badge.classList.toggle('show',unreadHere);
  }
  if(T.tokens){const u=O.contextUsage(S.sid),n=u&&u.tot||0;T.tokens.textContent=O.fmtK(n)+' tok';T.tokens.classList.toggle('empty',!n)}if(T.voice)T.voice.classList.toggle('session-voice-chip',true)
}

// если сервер долго не поднимается или упал с ошибкой, показываем это прямо в чате: журнал и перезапуск
let downT=null,stuck=false,bootErr='';
const restartCore=()=>{stuck=false;bootErr='';clearTimeout(downT);downT=null;updateBanner();try{OC.restartServer()}catch(e){}};
O.on('boot',d=>{bootErr=String(d.error||'');updateBanner()});
const serverDown=()=>!S.up&&!(O.native.state()||{}).ready;
function updateBanner(){
  if(!built)return;
  T.banner.textContent='';
  if(!serverDown()){stuck=false;bootErr='';clearTimeout(downT);downT=null}
  else if(!downT)downT=setTimeout(()=>{stuck=true;updateBanner()},25000);
  T.banner.classList.toggle('stuck',!!(stuck||bootErr)&&serverDown());
  if((stuck||bootErr)&&serverDown()){
    let tail='';try{tail=(bootErr||OC.readLog()||'').trim().split('\n').filter(Boolean).pop()||''}catch(e){}
    T.banner.append(h('b',null,O.tr('The local server does not start','Локальный сервер не запускается')),
      tail?h('small',{class:'mono'},tail.slice(0,160)):null,
      h('div',{class:'bn-acts'},
        h('button',{class:'btn sm',onclick:()=>O.openServerLog()},O.tr('Log','Журнал')),
        h('button',{class:'btn sm pri',onclick:restartCore},O.tr('Restart','Перезапустить'))));
    T.banner.classList.remove('hide');
  }else if(S.offline&&!S.up){
    T.banner.append(O.icon('wifiOff'),h('span',null,O.tr('No connection — showing cached chats','Нет соединения — показаны кэшированные чаты')));
    T.banner.classList.remove('hide');
  }else if(!S.up){
    T.banner.append(h('span',{class:'spin',style:{width:'12px',height:'12px'}}),h('span',null,O.tr('Connecting to local runtime...','Подключение к локальному серверу...')));
    T.banner.classList.remove('hide');
  }else{
    T.banner.classList.add('hide');
  }
}

async function refreshStatus(){
  try{
    const m=await api('GET','/mcp');
    S.mcp=m;
    updateTop();
  }catch{}
}

O.enter=async opt=>{
  if(window.OC?.ttsSelect)OC.ttsSelect(O.store.get("voice","irina"));
  // женский офлайн-голос грузим заранее, чтобы он был готов к первому голосовому ответу
  if(window.OC?.ttsPrepare&&O.store.get("voice","irina")==="irina"&&!O._ttsWarm){O._ttsWarm=1;setTimeout(()=>{try{OC.ttsPrepare()}catch(e){}},5000)}
  if(O.uiConfigStart)O.uiConfigStart();
  build();
  O.saveOpts();
  S.up=false;
  updateBanner();
  OC.sseStart();
  await O.setDir(O.store.get('dir','/root'));
  updateBanner();
  updateTop();
  refreshStatus();
  O.iconsReady.then(()=>{O.refreshFiles(false)});
  if(!O.store.get("desktopSeen"))O.desktopTeaser();
  O.refreshShared();
};

O.reconnect=async()=>{
  if(!built)return;
  S.offline=false;
  S.up=true;
  updateBanner();
  try{OC.sseStart()}catch(e){}
  await O.setDir(S.dir||O.store.get('dir','/root'));
  updateBanner();
  refreshStatus();
};

O.on('server',d=>{
  if(!built)return;
  S.up=!!d.ready;
  updateBanner();
  if(d.ready){
    try{OC.sseStart()}catch(e){}
    refreshStatus();
  }
});

O.on('share',d=>{
  if(!d||(!d.text&&!(d.files&&d.files.length)))return;
  const go=()=>{
    if(!built){setTimeout(go,200);return}
    const apply=()=>{
      O.setTab('chat');
      if(d.text&&O.insertText)O.insertText(d.text);
      if(Array.isArray(d.files)&&d.files.length&&O.chatAttach){
        O.chatAttach(d.files);
        O.toast(O.tr('Attached files: ','Вложено файлов: ')+d.files.length,2000);
      }else if(d.text){
        O.toast(O.tr('Shared text inserted','Текст из другого приложения вставлен'),1800);
      }
    };
    const ses=(S.sessions||[]).slice(0,8);
    if(ses.length>1){
      O.actions(O.tr('Share to…','Поделиться в…'),[
        {label:O.tr('Current chat','Текущий чат'),sub:S.sid?O.sessionTitle(S.sessions.find(x=>x.id===S.sid)||{}):'',icon:'chat',fn:apply},
        {label:O.tr('New chat','Новый чат'),icon:'plus',fn:async()=>{try{await O.newSession();apply()}catch(e){O.toast(e.message)}}},
        {section:O.tr('Recent chats','Недавние чаты')},
        ...ses.filter(x=>x.id!==S.sid).slice(0,6).map(x=>({label:O.sessionTitle(x),icon:'chat',fn:async()=>{await O.openSession(x.id);apply()}}))
      ]);
    }else apply();
  };
  go();
});

O.on('widget_action',d=>{
  if(!d||!d.action)return;
  if(d.action==='open_chat'){
    O.setTab('chat');
    if(d.session){
      (async()=>{for(let i=0;i<15&&!S.up;i++)await new Promise(r=>setTimeout(r,1000));
        try{await O.openSession(d.session)}catch(_){}
        try{O.chat&&O.chat.focus&&O.chat.focus()}catch(_){}})();
    }else setTimeout(()=>{try{O.chat&&O.chat.focus&&O.chat.focus()}catch(_){}},150);
    return;
  }
  if(d.action==='status'){O.setTab('chat');return}
  if(d.action==='mm_reply'){
    try{
      const qid=OC.mmReplyQid&&OC.mmReplyQid();
      const text=OC.mmReplyText&&OC.mmReplyText();
      if(qid&&O.mmPendingAsks&&O.mmPendingAsks[qid]){O.mmPendingAsks[qid](text||'');delete O.mmPendingAsks[qid]}
    }catch(_){}
    return;
  }
  if(d.action==='abort_all'){
    (async()=>{
      const ids=Object.keys(S.status).filter(k=>S.status[k]&&S.status[k].type!=='idle');
      if(S.sid&&(!S.status[S.sid]||S.status[S.sid].type==='idle'))ids.push(S.sid);
      for(const id of [...new Set(ids)]){try{await O.api('POST','/session/'+id+'/abort',{})}catch(_){}}
      O.toast(O.tr('Stopped','Остановлено'),1500);
    })();
    return;
  }
});

const baseBack=O.back;
O.back=()=>{
  if(baseBack())return true;
  if(built&&!wide()&&tab!=='chat'){
    O.setTab('chat');
    return true;
  }
  return false;
};


// Звуки только в важных местах: вход в голосовой чат, начало записи, ошибка. Нажатия кнопок беззвучны.
// Мягкие двухнотные чимы, тихие. Родные звуки Google-распознавателя глушатся на нативной стороне.
O.playSfx=kind=>{
  try{
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return;
    const ctx=O._sfxCtx||(O._sfxCtx=new AC());
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    const now=ctx.currentTime+0.01;
    // [freq Hz, delay s, duration s, peak gain]
    const NOTES={
      'voice-open': [[659.25,0,0.30,0.042],[880.00,0.09,0.46,0.038]],   // E5 -> A5, rising
      'voice-start':[[587.33,0,0.22,0.038],[880.00,0.07,0.32,0.034]],   // D5 -> A5, short rising
      'error':      [[392.00,0,0.28,0.036],[311.13,0.10,0.46,0.034]],   // G4 -> Eb4
      'unlock':     [[880.00,0,0.14,0.032],[1108.73,0.09,0.18,0.030],[1318.51,0.18,0.42,0.030]] // A5-C#6-E6: админка
    };
    const notes=NOTES[kind];
    if(!notes)return;
    notes.forEach(([freq,delay,dur,vol])=>{
      const t0=now+delay,g=ctx.createGain();
      g.gain.setValueAtTime(0,t0);
      g.gain.linearRampToValueAtTime(vol,t0+0.022);                    // soft attack, no click
      g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);              // smooth tail
      g.connect(ctx.destination);
      [[freq,1],[freq*2,0.16]].forEach(([f,mul])=>{                    // fundamental + light harmonic
        const o=ctx.createOscillator(),og=ctx.createGain();
        o.type='sine';o.frequency.setValueAtTime(f,t0);
        og.gain.setValueAtTime(mul,t0);
        o.connect(og);og.connect(g);
        o.start(t0);o.stop(t0+dur+0.05);
      });
    });
  }catch(_){}
};

O.playChime=kind=>{
  try{if(window.OC&&window.OC.testSound){window.OC.testSound(kind);return}}catch(e){}
  try{
    const ctx=new (window.AudioContext||window.webkitAudioContext)();
    if(!ctx)return;
    const now=ctx.currentTime;
    const notes=kind==='done'?[[659.25,0,0.11],[880,0.11,0.13],[1318.5,0.24,0.36]]
      :(kind==='action'?[[784,0,0.11],[1046.5,0.11,0.28]]
      :[[587.33,0,0.15],[493.88,0.15,0.32]]);
    notes.forEach(([freq,delay,dur])=>{
      const osc=ctx.createOscillator();
      const gain=ctx.createGain();
      osc.type='sine';
      osc.frequency.setValueAtTime(freq,now+delay);
      gain.gain.setValueAtTime(0.0001,now+delay);
      gain.gain.exponentialRampToValueAtTime(0.045,now+delay+0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001,now+delay+dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now+delay);
      osc.stop(now+delay+dur+0.05);
    });
  }catch(e){}
};

addEventListener('unhandledrejection',e=>console.error(e.reason));
function initKeyboardShortcuts(){
  document.addEventListener('keydown',e=>{
    if(e.target&&(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.target.isContentEditable)){
      if(!(e.ctrlKey||e.metaKey))return;
    }
    const k=(e.key||'').toLowerCase();
    if(e.ctrlKey||e.metaKey){
      if(k==='enter'){
        e.preventDefault();
        const sb=O.$('#send');
        if(sb&&!sb.disabled){try{O.chat.focus()}catch(_){};setTimeout(()=>sb.click(),0)}
      }else if(k==='k'){
        e.preventDefault();
        const ta=O.$('#composer textarea');
        if(ta){ta.value='/';ta.dispatchEvent(new Event('input'));ta.focus()}
      }else if(k==='m'){
        e.preventDefault();O.openModels();
      }else if(k==='t'&&e.shiftKey){
        e.preventDefault();O.newSession();
      }else if(k==='s'&&e.shiftKey){
        e.preventDefault();O.openSessions();
      }else if(k==='/'){
        e.preventDefault();S.opts.thinking=!S.opts.thinking;O.saveOpts();if(O.chat&&O.chat.renderAll)O.chat.renderAll();
      }
    }else if(k==='escape'){
      if(O.back())e.preventDefault();
    }
  });
}
document.addEventListener('DOMContentLoaded',()=>{
  O.saveOpts();
  try{if(window.OC&&OC.uiHandshake)OC.uiHandshake()}catch(_){}
  O.bootRun();
  initKeyboardShortcuts();
});
})();
