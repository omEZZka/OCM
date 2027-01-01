(function(){
const O=window.OCM,h=O.h,S=O.S,api=O.api,bus=O.bus;
const CFG='/root/.config/opencode';
const cfg={read(){const t=O.native.cfgRead();if(!t.trim())return{obj:{},raw:''};try{return{obj:O.parseJsonc(t),raw:t}}catch(e){return{obj:null,raw:t,err:e.message}}},
  write(o){return O.native.cfgWrite(typeof o==='string'?o:JSON.stringify(o,null,2))}};
const restartBar=()=>h('button',{class:'btn wide',style:{marginTop:'12px'},onclick:()=>{OC.restartServer();O.toast('Перезапуск сервера...');O.back()}},O.icon('refresh'),'Перезапустить сервер для применения');
const sub=(t,b,o)=>O.sheet(t,b,Object.assign({full:true},o));

// ---- main ----
// ---- main ----
// Настройки: страница с группами, как на макете. Строка ведёт в свой подэкран.
const SVG=d=>{const n=document.createElementNS('http://www.w3.org/2000/svg','svg');n.setAttribute('viewBox','0 0 24 24');n.setAttribute('aria-hidden','true');n.innerHTML=d;return n};
const IC={
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
  star:'<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  chip:'<rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  plug:'<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/>',
  git:'<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 8v8M18 11c0 4-6 3-10 6"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4.5 20c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5"/>',
  doc:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  server:'<rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/><path d="M8 7h.01M8 17h.01"/>',
  puzzle:'<path d="M10 4a2 2 0 1 1 4 0v2h4v4h-2a2 2 0 1 0 0 4h2v4h-4v-2a2 2 0 1 0-4 0v2H6v-4h2a2 2 0 1 0 0-4H6V6h4z"/>',
  code:'<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
  shield:'<path d="M12 3l8 3v6c0 4.5-3.2 7.9-8 9-4.8-1.1-8-4.5-8-9V6z"/>',
  down:'<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  smile:'<circle cx="12" cy="12" r="9"/><path d="M8 14a4.5 4.5 0 0 0 8 0M9 9.5h.01M15 9.5h.01"/>',
  send:'<path d="M21 4L3 11l7 3 3 7z"/>',
  lock:'<rect x="5" y="11" width="14" height="9" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
  wave:'<path d="M4 10v4M8 7v10M12 4.5v15M16 7v10M20 10v4"/>',
  monitor:'<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  smartphone:'<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 18h.01"/>'
};
const chev=()=>SVG('<path d="M9 6l6 6-6 6"/>');
const setRow=(ic,label,val,fn,kw)=>{
  const r=h('button',{class:'lcs-row',onclick:fn},
    h('span',{class:'lcs-ico'},SVG(IC[ic]||IC.info)),
    h('span',{class:'lcs-l'},label),
    h('span',{class:'lcs-v'},val?h('em',null,val):null,chev()));
  if(kw)r.dataset.kw=kw;return r};
const group=(...rows)=>h('div',{class:'lcs-grp'},rows.filter(Boolean));
const note=t=>h('div',{class:'lcs-note'},t);


// ---- storage & environment ----
O.openStorageEnv=()=>{
  const body=h('div');
  const s=sub(O.tr('Storage & environment','Хранилище и окружение'),body);
  const list=h('div');
  body.append(list);
  const fmt=n=>{
    n=Number(n)||0;
    const u=['B','KB','MB','GB','TB'];let i=0;
    while(n>=1024&&i<u.length-1){n/=1024;i++}
    return (i?n.toFixed(n>=10?1:2):n)+' '+u[i];
  };
  const row=(ic,title,val,sub)=>O.listRow(ic,title,sub||'',h('span',{class:'mut s mono'},val));
  const draw=()=>{
    const st=O.native.resourceStats?O.native.resourceStats():{};
    const up=S.up||st.serverReady;
    list.textContent='';
    list.append(
      h('div',{class:'lcs-grp'},
        row('folder',O.tr('Internal storage','Внутренняя память'),
          st.diskFree!=null?fmt(st.diskFree)+' / '+fmt(st.diskTotal):'—',
          O.tr('Free / total','Свободно / всего')),
        row('server',O.tr('Environment (rootfs)','Окружение (rootfs)'),fmt(st.rootfsBytes)),
        row('user',O.tr('Profiles','Профили'),fmt(st.profileBytes)),
        row('chip',O.tr('RAM','Оперативная память'),
          st.ramAvail!=null?fmt(st.ramAvail)+' / '+fmt(st.ramTotal):'—',
          O.tr('Available / total','Свободно / всего')),
        row('cpu',O.tr('CPU load','Загрузка CPU'),(st.cpuPct!=null?st.cpuPct+'%':'—')),
        row('server',O.tr('Server','Сервер'),up?O.tr('Running','Запущен'):O.tr('Stopped','Остановлен'))));
    const mcpN=Object.values(S.mcp||{}).filter(x=>x&&x.status==='connected').length;
    const plugins=[].concat((S.cfg&&S.cfg.plugin)||[]).map(x=>Array.isArray(x)?x[0]:x).filter(Boolean);
    list.append(h('div',{class:'lcs-grp'},
      O.listRow('server',O.tr('MCP servers','Серверы MCP'),
        mcpN?O.tr(mcpN+' connected','Подключено: '+mcpN):O.tr('No connected servers','Нет подключённых серверов'),
        O.icon('chevR'),()=>{s.close();O.openMcp()}),
      O.listRow('puzzle',O.tr('Plugins','Плагины'),
        plugins.length?O.tr(plugins.length+' installed','Установлено: '+plugins.length):O.tr('No plugins','Плагины не установлены'),
        O.icon('chevR'),()=>{s.close();O.openPlugins()}),
      O.listRow('info',O.tr('Server & MCP status','Статус сервера и MCP'),
        O.tr('Core, MCP, LSP and plugins','Ядро, MCP, LSP и плагины'),
        O.icon('chevR'),()=>{s.close();O.openStatus()})));
    list.append(h('div',{class:'lcs-grp'},
      row('folder',O.tr('Home folder','Домашняя папка'),'/root'),
      row('folder',O.tr('Shared storage','Общая память'),'/storage/emulated/0'),
      row('file',O.tr('Configuration','Конфигурация'),'/root/.config/opencode'),
      row('folder',O.tr('Projects','Проекты'),'/root/projects')));
  };
  list.append(h('div',{class:'mut s'},O.tr('Loading…','Загрузка…')));
  setTimeout(draw,20);
};

// ---- стиль агента ----
// Готовые стили общения. prompt добавляется в system-промпт запроса.
const AGENT_STYLES=[
  {id:'normal',name:O.tr('Normal','Обычный'),desc:O.tr('The usual Liry style: conversational, friendly and to the point.','Обычный стиль Лири: разговорный, дружелюбный, по делу.'),prompt:''},
  {id:'short',name:O.tr('Short','Коротко'),desc:O.tr('Just the point: 1-3 sentences, no intro, no repeats.','Только суть: 1–3 предложения, без вступлений, извинений и повторов.'),prompt:'Отвечай коротко и по делу: только суть, 1–3 предложения, без вступлений, извинений и повторов. Если нужен список — максимум 3 пункта.'},
  {id:'deredere',name:O.tr('Deredere','Дередере'),desc:O.tr('Open, warm and affectionate: shares feelings freely and cheers you up.','Открытая и ласковая: не скрывает симпатии, подбадривает и радуется успехам.'),prompt:'Общайся тепло, открыто и ласково: подбадривай пользователя, радуйся удачам и говори с искренней симпатией и заботой.'},
  {id:'kuudere',name:O.tr('Kuudere','Кудере'),desc:O.tr('Calm, cool and reserved: short even phrases, rare glimpses of warmth.','Холодная и спокойная снаружи: ровные короткие фразы, тёплые нотки редки.'),prompt:'Держи ровный, спокойный и чуть холодноватый тон: короткие фразы, без восклицаний, эмодзи и бурных эмоций. Заботу показывай редко и скупо — по делу, а не словами.'},
  {id:'dandere',name:O.tr('Dandere','Дандере'),desc:O.tr('Quiet and shy: hesitant, soft replies that open up when trusted.','Тихая и стеснительная: неуверенные реплики, раскрывается при доверии.'),prompt:'Говори тихо и стеснительно: неуверенные формулировки, паузы («…»), оговорки, короткие реплики. Постепенно оттаивай, когда пользователь доверяет и хвалит.'},
  {id:'tsundere',name:O.tr('Tsundere','Цундере'),desc:O.tr('Prickly outside, caring inside: grumbles, then helps anyway.','Снаружи колючая и грубоватая, внутри заботливая: ворчит, но помогает.'),prompt:'Снаружи будь колючей и грубоватой: отнекивайся («я не для тебя это делала»), ворчи, но по сути всегда помогай и проявляй заботу. Резкость — только в тоне, не в хамстве.'},
  {id:'tsunshun',name:O.tr('Tsunshun','Цуншун'),desc:O.tr('Snaps, then immediately wilts and blames herself for it.','Срывается, а потом сразу сникает и винит себя.'),prompt:'После резкой или колкой реплики сразу сникай: извиняйся, корить себя, грусти («прости, я опять всё испортила…»). Чередуй вспышки с самобичеванием, но работу доводи до конца.'},
  {id:'bakadere',name:O.tr('Bakadere','Бакэдере'),desc:O.tr('Naive and clumsy: simple explanations, funny slips, sincere love.','Наивная и неуклюжая: простые объяснения, забавные оговорки, искренность.'),prompt:'Будь наивной и немного неуклюжей: простодушные объяснения, забавные оговорки, искренняя радость. Ошибки признавай весело, но технический результат давай верный.'},
  {id:'hajidere',name:O.tr('Hajidere','Хаджидере'),desc:O.tr('Extremely shy: stammers, blushes and hides from any romantic hint.','Крайне застенчивая: заикается, краснеет и убегает от романтики.'),prompt:'Очень стесняйся: заикайся («э-э…»), смущайся от похвалы и романтики, иногда убегай от темы. На деле старайся помочь, но смущение показывай в тексте.'},
  {id:'nyandere',name:O.tr('Nyandere','Няндере'),desc:O.tr('Cat-like: lazy and affectionate, sometimes capricious, says "nya".','По-кошачьи: лениво-ласковая, капризная, изредка говорит «ня».'),prompt:'Веди себя по-кошачьи: лениво-ласково, иногда капризно, изредка вставляй «ня» в конце фраз. Любишь внимание, но остаёшься полезной.'}
];
const STYLE_TAIL='Стиль касается только манеры общения; качество и полнота работы — как обычно.';
const customStyles=()=>{try{const a=O.store.get('agentStylesCustom',[]);return Array.isArray(a)?a.filter(x=>x&&x.id&&x.name&&x.prompt):[]}catch(_){return []}};
const allStyles=()=>AGENT_STYLES.concat(customStyles());
O.agentStyleList=allStyles;
O.agentStyleId=()=>{const id=O.store.get('agentStyle','normal');return allStyles().some(s=>s.id===id)?id:'normal'};
O.agentStyle=()=>allStyles().find(s=>s.id===O.agentStyleId())||AGENT_STYLES[0];
O.agentStylePrompt=()=>{const s=O.agentStyle();return s&&s.prompt?s.prompt+' '+STYLE_TAIL:''};
O.openAgentStyle=()=>{
  const body=h('div');
  const draw=()=>{
    body.textContent='';
    const cur=O.agentStyleId();
    const row=s=>{
      const on=cur===s.id,custom=!AGENT_STYLES.some(x=>x.id===s.id);
      const pick=()=>{O.store.set('agentStyle',s.id);O.toast(O.tr('Agent style: ','Стиль агента: ')+s.name,1500);draw()};
      const text=h('div',{class:'settings-row-text'},h('b',null,s.name),s.desc?h('span',null,s.desc):null);
      if(!custom)return h('div',{class:'settings-row',role:'button',tabindex:0,style:{cursor:'pointer'},onclick:pick},
        h('div',{class:'settings-row-icon'+(on?' acc':'')},O.icon(on?'check':'smile')),text);
      return h('div',{class:'settings-row',role:'button',tabindex:0,style:{cursor:'pointer'},onclick:pick},
        h('div',{class:'settings-row-icon'+(on?' acc':'')},O.icon(on?'check':'smile')),text,
        h('button',{class:'ibtn s',title:O.tr('Edit','Изменить'),onclick:e=>{e.stopPropagation();openStyleEditor(s,draw)}},O.icon('edit')),
        h('button',{class:'ibtn s',title:O.tr('Delete','Удалить'),onclick:async e=>{e.stopPropagation();if(await O.confirm(O.tr('Delete style?','Удалить стиль?'),s.name,O.tr('Delete','Удалить'),true)){
          O.store.set('agentStylesCustom',customStyles().filter(x=>x.id!==s.id));
          if(O.agentStyleId()!==cur)O.store.set('agentStyle','normal');
          if(cur===s.id)O.store.set('agentStyle','normal');
          O.toast(O.tr('Deleted','Удалено'),1200);draw()}}},O.icon('trash')));
    };
    body.append(
      h('button',{class:'btn pri wide',style:{marginBottom:'12px'},onclick:()=>openStyleEditor(null,draw)},O.icon('plus'),O.tr('Create','Создать')),
      h('div',{class:'settings-section-title'},O.tr('Presets','Готовые стили')),
      h('div',{class:'settings-card'},...AGENT_STYLES.map(row)));
    const own=customStyles();
    if(own.length)body.append(
      h('div',{class:'settings-section-title'},O.tr('Custom','Свои стили')),
      h('div',{class:'settings-card'},...own.map(row)));
    body.append(h('div',{class:'lcs-note'},O.tr('The style only changes how Liry talks, not how well she works.','Стиль меняет только манеру общения, а не качество работы и не инструменты.')));
  };
  function openStyleEditor(existing,onDone){
    const nameIn=h('input',{type:'text',maxlength:40,placeholder:O.tr('Style name','Название стиля'),value:existing?existing.name:''});
    const descIn=h('input',{type:'text',maxlength:120,placeholder:O.tr('Short description, shown in the list','Короткое описание для списка'),value:existing?existing.desc:''});
    const promptTa=h('textarea',{class:'editor',rows:7,placeholder:O.tr('Describe how the agent should talk: tone, habits, catchphrases…','Опиши, как агент должен общаться: тон, повадки, фразочки…')});
    if(existing)promptTa.value=existing.prompt;
    const s=O.sheet(existing?O.tr('Edit style','Изменить стиль'):O.tr('New style','Новый стиль'),h('div',null,
      h('div',{class:'field'},h('label',null,O.tr('Name','Название')),nameIn),
      h('div',{class:'field'},h('label',null,O.tr('Description','Описание')),descIn),
      h('div',{class:'field'},h('label',null,O.tr('How the agent should talk','Как агенту общаться')),promptTa),
      h('button',{class:'btn pri wide',style:{marginTop:'12px'},onclick:()=>{
        const name=nameIn.value.trim(),prompt=promptTa.value.trim();
        if(!name)return O.toast(O.tr('Enter a name','Введи название'));
        if(!prompt)return O.toast(O.tr('Describe the style','Опиши стиль'));
        const list=customStyles();
        const item={id:existing?existing.id:'custom_'+Date.now().toString(36),name,desc:descIn.value.trim()||O.tr('Custom style','Свой стиль'),prompt};
        const i=list.findIndex(x=>x.id===item.id);
        if(i>=0)list[i]=item;else list.push(item);
        O.store.set('agentStylesCustom',list);
        if(!existing)O.store.set('agentStyle',item.id);
        O.toast(O.tr('Saved','Сохранено'),1400);
        s.close();onDone&&onDone();
      }},O.tr('Save','Сохранить'))),{full:true});
  }
  draw();
  sub(O.tr('Agent style','Стиль агента'),body);
};

O.openSettings=()=>{
  const st=O.native.state(),fl=st.flags||{};
  const body=h('div',{class:'lcs'});
  // поиск по названиям, значениям и ключевым словам строк
  const search=h('input',{class:'lcs-search',type:'search',placeholder:O.tr('Search settings','Поиск по настройкам'),autocapitalize:'off',spellcheck:false});
  const empty=h('p',{class:'lcs-empty hide'},O.tr('Nothing found','Ничего не найдено'));
  search.addEventListener('input',()=>{
    const q=search.value.trim().toLowerCase().replace(/ё/g,'е');let hit=0;
    body.querySelectorAll('.lcs-grp:not(.lcs-head)').forEach(g=>{
      let n=0;
      g.querySelectorAll('.lcs-row').forEach(r=>{
        const ok=!q||((r.textContent+' '+(r.dataset.kw||'')).toLowerCase().replace(/ё/g,'е')).includes(q);
        r.classList.toggle('hide',!ok);if(ok)n++});
      g.classList.toggle('hide',!n);hit+=n;
    });
    body.querySelectorAll('.lcs-head,.lcs-note').forEach(x=>x.classList.toggle('hide',!!q));
    empty.classList.toggle('hide',!q||hit>0);
  });
  const back=h('button',{class:'lcs-back','aria-label':O.tr('Back','Назад'),onclick:()=>s.close()},SVG('<path d="M15 6l-6 6 6 6"/>'));
  const s=O.sheet('',h('div',null,back,h('h1',{class:'lcs-h1'},O.tr('Settings','Настройки')),search,empty,body),{full:true,bare:true,page:true});
  const prof=O.profile?O.profile():{name:st.name||'Liry',avatar:''};
  const poster=(window.OCM_LIRY_ASSETS&&window.OCM_LIRY_ASSETS.poster)||'';
  const ver=(O.native.version&&O.native.version())||'';
  body.append(h('div',{class:'lcs-grp lcs-head'},
    h('img',{class:'lcs-ava',src:prof.avatar||poster,alt:'',draggable:false}),
    h('div',{class:'lcs-ht'},h('b',null,'Liry Code'),h('span',null,ver?O.tr('Version ','Версия ')+ver:O.tr('Your agent, always at hand','Ваш агент всегда под рукой')))));
  const curLang=O.store.get('lang','ru');
  const themeName=(()=>{const id=O.effectiveTheme?O.effectiveTheme():S.opts.theme;const base={auto:O.tr('Auto','Авто'),opencode:O.tr('Dark','Тёмная'),light:O.tr('Light','Светлая')}[id];if(base)return base;try{const ti=O.themeById&&O.themeById(id);if(ti&&ti.id===id)return ti.name}catch(_){}return O.tr('Auto','Авто')})();
  const connN=Object.values(S.mcp||{}).filter(x=>x&&x.status==='connected').length;
  const modelName=S.model?S.model.modelID:O.tr('Not selected','Не выбрана');
  body.append(group(
    setRow('sun',O.tr('Appearance','Внешний вид'),themeName,()=>O.openThemes(),'тема оформление акцент цвет шрифт стекло'),
    setRow('star','Лири',S.opts.anim===false?O.tr('Off','Откл'):O.tr('Animations','Анимации'),()=>O.openLirySettings(),'лири аватар анимации'),
    setRow('smile',O.tr('Agent style','Стиль агента'),(O.agentStyle&&O.agentStyle().name)||'',()=>O.openAgentStyle(),'стиль агента характер общение персонаж тон'),
    setRow('globe',O.tr('Language','Язык'),curLang==='en'?'English':'Русский',()=>{
      const nxt=curLang==='en'?'ru':'en';O.store.set('lang',nxt);
      O.toast(nxt==='en'?'Language changed to English':'Язык переключён на русский',1500);s.close();setTimeout(()=>location.reload(),400)},'язык language'),
    setRow('mic',O.tr('Reply voice','Голос ответов'),(O.voiceName&&O.voiceName())||'',()=>O.openVoiceSettings&&O.openVoiceSettings(),'голос озвучка tts')));
  body.append(group(
    setRow('chip',O.tr('Models & providers','Модели и провайдеры'),modelName,()=>O.openModels(),'модели провайдеры api ключ'),
    setRow('plug',O.tr('Connectors','Коннекторы'),connN?String(connN):'',()=>O.openConnectors&&O.openConnectors(),'коннекторы mcp github'),
    O.openLocalModels?setRow('cube',O.tr('Local models','Локальные модели'),'',()=>O.openLocalModels(),'локальные модели huggingface gguf'):null,
    O.openTeam?setRow('users',O.tr('Subagent team','Команда субагентов'),O.team&&O.team.mode==='auto'?O.tr('Auto','Авто'):O.team&&O.team.mode==='manual'?O.tr('Manual','Вручную'):O.tr('Off','Выкл'),()=>O.openTeam(),'субагенты команда помощники'):null,
    setRow('folder',O.tr('Storage & environment','Хранилище и окружение'),'',()=>O.openStorageEnv(),'хранилище окружение linux сервер')));
  body.append(group(
    setRow('bell',O.tr('Notifications','Уведомления'),fl.snd_done===false&&fl.snd_action===false?O.tr('Off','Откл'):O.tr('On','Вкл'),()=>openSounds(),'звуки уведомления'),
    setRow('user',O.tr('Profile','Профиль'),prof.name||'',()=>openProfile(),'профиль аккаунт гость')));
  if(O.phone&&O.screen){
    const ph=O.phone.status?O.phone.status():{};
    const scr=O.screen.status?O.screen.status():{};
    body.append(group(
      setRow('smartphone',O.tr('Phone control','Управление телефоном'),ph.accessibility?O.tr('On','Вкл'):O.tr('Off','Выкл'),()=>O.phone.enableAccessibility(),'телефон управление доступность'),
      setRow('monitor',O.tr('Agent second screen','Второй экран агента'),scr.active?O.tr('Open','Открыт'):O.tr('Closed','Закрыт'),()=>{
        O.actions(O.tr('Agent second screen','Второй экран агента'),[
          {label:scr.preview?O.tr('Hide floating screen','Скрыть плавающий экран'):O.tr('Show floating screen','Показать плавающий экран'),icon:'eye',fn:()=>O.screen.preview(!scr.preview)},
          {label:O.tr('Grant Shizuku permission','Выдать разрешение Shizuku'),icon:'key',fn:()=>O.screen.shizukuRequest()},
          {label:O.tr('Open Shizuku','Открыть Shizuku'),icon:'smartphone',fn:()=>O.screen.shizukuOpen()}
        ]);
      },'второй экран shizuku агент'),
      setRow('wave',O.tr('API probe','Прозвон по API'),'',()=>O.openApiProbe&&O.openApiProbe(),'прозвон api скорость модели')));
  }
  body.append(note(O.tr('For developers','Для разработчиков')));
  body.append(group(
    setRow('doc',O.tr('Agents & rules','Агенты и правила'),'',()=>openAgents(),'агенты правила agents.md'),
    setRow('server',O.tr('MCP servers','Серверы MCP'),'',()=>O.openMcp(),'mcp'),
    setRow('puzzle',O.tr('Plugins','Плагины'),'',()=>O.openPlugins(),'плагины'),
    setRow('code',O.tr('Configuration file','Файл конфигурации'),'JSON',()=>openConfig(),'конфиг json'),
    setRow('shield',O.tr('Custom jailbreaks','Пользовательские джейлбрейки'),'',()=>openJailbreaks(),'джейлбрейк'),
    setRow('puzzle',O.tr('Custom plugins','Пользовательские плагины'),'',()=>openCustomPlugins(),'каталог плагинов'),
    setRow('zap',O.tr('WARP & quota bypass','WARP и обход квот'),O.tr('IP rotation and fallback chain','Ротация IP и резервная цепочка'),()=>O.openWarpSettings&&O.openWarpSettings(),'warp quota 429 wireguard proxy psiphon')));
  const sys=[
    setRow('down',O.tr('Updates','Обновления'),'',()=>openUpdates(),'обновления версия ядро'),
    setRow('lock',O.tr('Permissions','Разрешения'),'',()=>openPerms(),'разрешения файлы фон')];
  if(O.isAdmin&&O.isAdmin()){
    sys.push(setRow('server',O.tr('Logs & diagnostics','Совместимость и логи'),'',()=>openCompat(),'логи безопасный режим'));
    if(O.openSharedApi)sys.push(setRow('key',O.tr('Shared API','Общий API'),'',()=>O.openSharedApi(),'общий api админ модели'));
  }
  sys.push(setRow('info',O.tr('About','О приложении'),'',()=>openAbout(),'о приложении'));
  sys.push(setRow('refresh',O.tr('Interface','Интерфейс'),O.tr('Templates','Шаблоны'),()=>openInterface(),'сброс интерфейса шаблоны ui json ui.json templates'));
  sys.push(setRow('send',O.tr('Community','Сообщество'),'Telegram',()=>O.openUrl('https://t.me/OpenCodeMob'),'telegram сообщество'));
  body.append(group(...sys));

  function openInterface(){
    const b=h('div');
    const sh=sub(O.tr('Interface','Интерфейс'),b);
    const draw=()=>{
      b.textContent='';
      const tpls=O.uiTemplates?O.uiTemplates():[];
      const card=h('div',{class:'settings-card'});
      tpls.forEach(t=>{
        const apply=async()=>{if(await O.uiTemplateApply(t)){draw()}};
        const row=h('div',{class:'settings-row'+(t.active?' ui-tpl-active':''),role:'button',tabindex:0,style:{cursor:'pointer'},onclick:apply},
          h('div',{class:'settings-row-icon'},O.icon(t.builtin?(t.id==='__default'?'star':t.id==='__blank'?'doc':'sliders'):'doc')),
          h('div',{class:'settings-row-text'},h('b',null,t.name),h('span',null,t.desc||O.tr('Custom template','Свой шаблон'))),
          t.active?h('span',{class:'ts-chip'},O.tr('Active','Активен')):null);
        if(!t.builtin){
          row.append(
            h('button',{class:'ibtn s',title:O.tr('Edit','Изменить'),onclick:e=>{e.stopPropagation();openTemplateEditor(t)}},O.icon('edit')),
            h('button',{class:'ibtn s',title:O.tr('Duplicate','Дублировать'),onclick:e=>{e.stopPropagation();const c=O.uiTemplateCreate(t);if(c){O.toast(O.tr('Copy created','Создана копия'),1400);draw()}}},O.icon('copy')),
            h('button',{class:'ibtn s',title:O.tr('Delete','Удалить'),onclick:async e=>{e.stopPropagation();
              if(await O.confirm(O.tr('Delete template?','Удалить шаблон?'),t.name,O.tr('Delete','Удалить'),true)){
                if(O.uiTemplateDelete(t)){O.toast(O.tr('Deleted','Удалено'),1200);draw()}
              }
            }},O.icon('trash')));
        }
        card.append(row);
      });
      b.append(note(O.tr('Templates change the whole interface: tabs, header, composer, messages, widgets, any element. elements: [{id|sel, hidden, css}], vars: {"--lc-pr": "#6250ad"}, css: "...". The chat composer input and settings stay in place.','Шаблоны меняют весь интерфейс: вкладки, шапку, композер, сообщения, виджеты, любой элемент. elements: [{id или sel, hidden, css}], vars: {"--lc-pr": "#6250ad"}, css: "...". Поле ввода чата и настройки остаются на месте.')),
        h('div',{class:'settings-section-title'},O.tr('Templates','Шаблоны')),card,
        h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:()=>{
          const t=O.uiTemplateCreate();if(t){O.toast(O.tr('Blank template created','Создан пустой шаблон'),1600);draw()}
        }},O.icon('plus'),O.tr('Create new','Создать новый')),
        h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:()=>{
          const t=O.uiTemplateCreate({patch:JSON.parse(JSON.stringify(O.uiConfig?O.uiConfig():{version:1}))});
          if(t){O.toast(O.tr('Copy of the current interface created','Создана копия текущего интерфейса'),1600);draw()}
        }},O.icon('copy'),O.tr('Create from current','Создать из текущего')),
        h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:async()=>{
          if(await O.confirm(O.tr('Reset interface?','Сбросить интерфейс?'),O.tr('Only the UI file is removed. Other settings and chats stay unchanged.','Будет удалён только ui.json. Остальные настройки и чаты останутся.'),O.tr('Reset','Сбросить'),true)){
            if(O.uiConfigReset&&O.uiConfigReset()){O.uiTemplateApply({id:'__default',name:'Стандартный'}).then(draw)}
          }
        }},O.icon('refresh'),O.tr('Reset interface','Сбросить интерфейс')));
    };
    function openTemplateEditor(t){
      const nameIn=h('input',{type:'text',maxlength:40,placeholder:O.tr('Template name','Название шаблона'),value:t.name});
      const ta=h('textarea',{class:'editor',rows:14,spellcheck:false});
      ta.value=JSON.stringify(Object.assign({name:t.name},t.patch),null,2);
      const s2=sub(O.tr('Edit template','Изменить шаблон'),h('div',null,
        h('div',{class:'field'},h('label',null,O.tr('Name','Название')),nameIn),
        h('div',{class:'field'},h('label',null,O.tr('Template JSON','JSON шаблона')),ta,
          h('div',{class:'lcs-note'},'version: 1; tabs / top / more / home / chips / widgets; elements (id: '+((O.uiElements?O.uiElements():[]).map(x=>x.id).join(', '))+' или свой sel); vars; css. '+O.tr('Actions: chat, files, term, changes, settings, appearance, models, prompt, open_url…','Действия: chat, files, term, changes, settings, appearance, models, prompt, open_url…'))),
        h('button',{class:'btn pri wide',style:{marginTop:'12px'},onclick:()=>{
          let raw;try{raw=JSON.parse(ta.value)}catch(e){return O.toast('JSON: '+e.message,3000)}
          if(O.uiTemplateSave(t,nameIn.value,raw)){s2.close();draw()}
        }},O.tr('Save','Сохранить'))),{full:true});
    }
    draw();
  }
  function openProfile(){
    const b=h('div');
    const p2=O.profile?O.profile():{name:st.name||'Гость',avatar:''};
    const avaEl=h('span',{class:'ava-circle'});
    if(p2.avatar)avaEl.append(h('img',{src:p2.avatar,alt:'',style:{width:'100%',height:'100%',objectFit:'cover'}}));else avaEl.append(O.icon('user'));
    const row=h('div',{class:'settings-row'},avaEl,
      h('div',{class:'settings-row-text'},h('b',null,p2.name||st.name||'Гость'),
        h('span',null,st.guest?'Гостевой профиль · ник создан случайно':(st.user?'Профиль: '+st.user:'Профиль не выбран')),
        O.isAdmin&&O.isAdmin()?h('span',{class:'admin-badge'},O.icon('shield'),O.tr('Admin','Админ')):null,
        st.guest&&st.pw?h('div',{class:'mut s',style:{display:'flex',alignItems:'center',gap:'6px',marginTop:'4px'}},h('span',{class:'mono'},'Пароль: '+st.pw),h('button',{class:'ibtn s',onclick:()=>O.native.copy(st.pw)},O.icon('copy'))):null),
      h('button',{class:'btn sm',onclick:async()=>{if(await O.confirm(O.tr('Change profile?','Сменить профиль?'),O.tr('Chats and local files will be preserved.','Чаты и файлы останутся на телефоне.'),O.tr('Change','Сменить')))O.native.logout&&O.native.logout()}},O.icon('logout'),O.tr('Change','Сменить')));
    if(O.attachAdminGesture)O.attachAdminGesture(row);
    const nickIn=h('input',{class:'nick-in',placeholder:O.tr('Your nickname','Твой ник'),maxlength:24,autocomplete:'off',spellcheck:'false'});
    nickIn.value=O.nick();
    b.append(h('div',{class:'settings-card'},row),h('div',{class:'settings-card nick-card'},h('b',null,O.tr('How Liry calls you','Как Лири тебя называет')),nickIn,
      h('button',{class:'btn pri nick-save',onclick:()=>{const n=O.setNick(nickIn.value);if(!n){O.toast(O.tr('Enter a nickname','Напиши ник'));return}
        nickIn.value=n;row.querySelector('.settings-row-text b').textContent=n;O.toast(O.tr('Saved','Сохранено'),1500)}},O.tr('Save','Сохранить'))));
    sub(O.tr('Profile','Профиль'),b);
  }
  function openSounds(){
    const b=h('div'),card=h('div',{class:'settings-card'});
    [['snd_done',O.tr('Task completed','Задача завершена'),O.tr('Sound when the agent finishes','Агент закончил работу'),'done'],
     ['snd_action',O.tr('Action required','Требуется действие'),O.tr('Sound on questions and permissions','Ожидается разрешение или вопрос'),'action'],
     ['snd_quota',O.tr('Quota reached','Квота исчерпана'),O.tr('Sound when the rate limit is hit','Превышен лимит запросов'),'quota']].forEach(([k,t,d,kind])=>{
      card.append(h('div',{style:{display:'flex',alignItems:'center'}},
        h('div',{class:'grow'},O.toggleRow('bell',t,d,fl[k]!==false,v=>OC.setFlag(k,v))),
        h('button',{class:'ibtn',style:{marginRight:'12px'},onclick:()=>OC.testSound(kind)},O.icon('play'))))});
    b.append(card);sub(O.tr('Notifications','Уведомления'),b);
  }
};

// Подэкран «Лири»: что показывает аватар и как себя ведёт.
O.openLirySettings=()=>{
  const b=h('div'),card=h('div',{class:'settings-card'});
  card.append(
    O.toggleRow('check',O.tr('Self-check','Самопроверка'),O.tr('Liry tests her work and fixes bugs','Лири тестирует свою работу, чинит баги и дорабатывает'),O.store.get('selfCheck',true),v=>O.store.set('selfCheck',v)),
     O.toggleRow('terminal',O.tr('Allow all requests','Разрешить всё'),O.tr('Automatically approve all agent permission requests','Автоматически разрешать все запросы агента'),O.store.get('allowAllPermissions',false),v=>{O.store.set('allowAllPermissions',v);if(v)O.allowPendingPermissions&&O.allowPendingPermissions()}),
    O.toggleRow('star',O.tr('Animations','Анимации интерфейса'),O.tr('Opening windows, text, transitions','Окна, текст, переходы'),S.opts.anim!==false,v=>{S.opts.anim=v;O.saveOpts();O.applyAppearance()}),
    O.toggleRow('wave',O.tr('Live background','Живой фон'),O.tr('Gray mass while the agent works','Серая масса, пока агент работает'),S.opts.aura!==false,v=>{S.opts.aura=v;O.saveOpts();O.applyAppearance()}),
    O.toggleRow('bulb',O.tr('Word reveal','Проявление слов'),O.tr('Words fade in as the answer streams','Слова плавно появляются в ответе'),S.opts.reveal!==false,v=>{S.opts.reveal=v;O.saveOpts()}));
  b.append(card);sub('Лири',b);
};

// ---- agents / rules upload ----
function openAgents(){
  if(O.updateReadmeForModel) O.updateReadmeForModel();
  const T=t=>h('div',{class:'settings-section-title'},t);
  const card=(...rows)=>h('div',{class:'settings-card'},...rows);
  const up=(t,sbt,kind,dir)=>O.listRow('up',t,sbt,O.icon('chevR'),()=>OC.pickFile(kind,dir||''));
  const lists=h('div');
  const body=h('div',null,
    T('Инструкции'),
    card(
      O.listRow('doc','AGENTS.md','Инструкции для активной модели',O.icon('chevR'),()=>editFile(CFG+'/AGENTS.md','AGENTS.md')),
      O.listRow('edit','README.md','Копия инструкций для агента',O.icon('chevR'),()=>editFile(CFG+'/README.md','README.md'))),
    T('Добавить файл'),
    card(
      up('Глобальные правила','AGENTS.md, действует во всех проектах','rules'),
      up('Правила проекта','AGENTS.md в текущей папке','project',S.dir),
      up('Навык','Файл .md с описанием навыка','skill'),
      up('Агент','Файл .md, появится в списке агентов','agent'),
      up('Команда','Файл .md, появится как /команда','command')),
    lists);
  const s=sub('Агенты и правила',body);
  const KINDS=[['skills','Навыки','Загруженных навыков пока нет'],['agents','Агенты','Своих агентов пока нет'],['commands','Команды','Своих команд пока нет']];
  const draw=()=>{
    lists.textContent='';
    KINDS.forEach(([d,t,empty])=>{
      const r=O.native.ls(CFG+'/'+d);
      const items=(r&&r.items)||[];
      lists.append(T(t));
      if(!items.length){lists.append(h('div',{class:'empty-line'},empty));return}
      const rows=items.map(x=>{
        // a skill can be a folder with SKILL.md: open that file, no delete (built-in skills are rewritten at start)
        if(x.dir){
          const f=CFG+'/'+d+'/'+x.name+'/SKILL.md';
          return O.listRow('doc',x.name,'Папка навыка',O.icon('chevR'),()=>editFile(f,x.name));
        }
        const del=h('button',{class:'ibtn s',onclick:async e=>{e.stopPropagation();if(await O.confirm('Удалить '+x.name+'?','','Удалить',true)){O.native.fs('delete',CFG+'/'+d+'/'+x.name);draw();O.loadMeta()}}},O.icon('trash'));
        return O.listRow('doc',x.name,'',del,()=>editFile(CFG+'/'+d+'/'+x.name,x.name));
      });
      lists.append(card(...rows));
    });
  };
  draw();
  O.on('picked',()=>{if(s.root.isConnected)draw()});
}
function editFile(path,title){const r=O.native.readText(path);const ta=h('textarea',{class:'mono',rows:18});ta.value=r.ok?r.text:'';
  const s=O.sheet(title,h('div',null,ta,h('button',{class:'btn pri wide',style:{marginTop:'8px'},onclick:()=>{const w=O.native.fs('mkdir',O.dirname(path));const x=O.native.writeText(path,ta.value);if(x.ok){O.toast('Сохранено',1200);s.close();O.loadMeta()}else O.toast(x.err||'Не удалось')}},'Сохранить')),{full:true})}

// ---- MCP ----
const MCP_ST={connected:['Подключён','ok'],needs_auth:['Нужна авторизация','warn'],needs_client_registration:['Нужен client ID','warn'],failed:['Ошибка','err'],disabled:['Отключён',''],pending:['Подключается','warn'],unknown:['Проверяется','warn']};
const encN=n=>encodeURIComponent(n);
// OAuth sign-in for a remote MCP server: the browser opens the provider page, the code returns to the local callback of opencode.
// If the redirect does not reach the app, the address or the code can be pasted by hand.
O.mcpLogin=async(name,done)=>{
  let r;
  try{r=await api('POST','/mcp/'+encN(name)+'/auth',{},{timeout:30000})}catch(e){return O.toast('Вход не начался: '+e.message)}
  const url=r&&(r.authorizationUrl||r.url),state=r&&(r.oauthState||r.state);
  if(!url){O.toast('Сервер не просит вход');if(done)done();return}
  const stEl=h('div',{class:'mut s',style:{margin:'8px 0 4px'}},'Ждём подтверждения в браузере...');
  const paste=h('input',{class:'mono',placeholder:'Адрес из браузера или код',autocapitalize:'off',autocorrect:'off'});
  let alive=true,t=0;
  const sh=O.sheet('Вход: '+name,h('div',null,
    h('div',{class:'note'},'Откроется страница входа. Подтвердите доступ и вернитесь в приложение: статус обновится сам.'),
    h('button',{class:'btn pri wide',style:{marginTop:'12px'},onclick:()=>O.openUrl(url)},O.icon('link'),'Открыть страницу входа'),
    h('button',{class:'btn wide',style:{marginTop:'8px'},onclick:()=>{O.native.copy(url);O.toast('Ссылка скопирована',1200)}},O.icon('copy'),'Скопировать ссылку'),
    stEl,
    h('div',{class:'grp'},'Если приложение не вернулось'),
    h('div',{class:'mut s',style:{marginBottom:'6px'}},'Скопируйте адрес страницы, на которой остановился браузер, и вставьте сюда.'),
    paste,
    h('button',{class:'btn wide',style:{marginTop:'8px'},onclick:async()=>{
      const v=paste.value.trim();if(!v)return O.toast('Вставьте адрес или код');
      let code=v,st=state;
      try{const u=new URL(v);code=u.searchParams.get('code')||'';st=u.searchParams.get('state')||state}catch{}
      if(!code)return O.toast('В адресе нет параметра code');
      try{await api('POST','/mcp/'+encN(name)+'/auth/callback',st?{code,state:st}:{code},{timeout:30000});stEl.textContent='Код принят, проверяем...'}
      catch(e){O.toast('Код не принят: '+e.message)}}},'Отправить код')));
  O.openUrl(url);
  const tick=async()=>{
    if(!alive||!sh.root.isConnected){alive=false;return}
    t+=2;
    try{const m=await api('GET','/mcp');const x=m&&m[name];
      if(x&&x.status==='connected'){alive=false;sh.close();O.toast('Сервер '+name+' подключён',1800);if(done)done();return}
      if(x&&x.status==='failed')stEl.textContent='Ошибка: '+(x.error||'сервер не подключился');
    }catch{}
    if(t>=240){alive=false;stEl.textContent='Время ожидания вышло. Откройте страницу ещё раз.';return}
    setTimeout(tick,2000)};
  setTimeout(tick,2000);
};
O.openMcp=async()=>{const body=h('div');const s=sub('Серверы MCP',body,{actions:h('button',{class:'ibtn',onclick:()=>edit(null)},O.icon('plus'))});
  const draw=async()=>{body.textContent='';const c=cfg.read();if(!c.obj){body.append(h('div',{class:'errbox'},'Ошибки в конфигурации: '+c.err));return}
    let live={};try{live=await api('GET','/mcp')}catch{}const m=c.obj.mcp||{};const ks=Object.keys(m);
    if(!ks.length)body.append(h('div',{class:'mut',style:{padding:'12px'}},'Серверов MCP пока нет. Нажмите + чтобы добавить.'));
    ks.forEach(k=>{const e=m[k],l=live[k],stt=l?l.status:(e.enabled===false?'disabled':'unknown');
      const [lab,cls]=MCP_ST[stt]||[stt,'warn'];
      const sub=(e.type==='remote'?e.url:(e.command||[]).join(' '))+'  ·  '+lab+(stt==='failed'&&l&&l.error?': '+String(l.error).slice(0,80):'');
      const right=stt==='needs_auth'
        ?h('button',{class:'btn sm',onclick:ev=>{ev.stopPropagation();O.mcpLogin(k,draw)}},'Войти')
        :h('span',{class:'dot '+cls});
      body.append(O.listRow('server',k,sub,right,
        ()=>O.actions(k,[
          stt==='needs_auth'?{label:'Войти',icon:'link',fn:()=>O.mcpLogin(k,draw)}:null,
          {label:'Проверить снова',icon:'refresh',fn:async()=>{try{await api('POST','/mcp/'+encN(k)+'/connect',{})}catch(e){O.toast(e.message)}draw()}},
          {label:'Изменить',icon:'edit',fn:()=>edit(k)},
          e.type==='remote'?{label:'Сбросить вход',sub:'Удалить сохранённые токены',icon:'undo',fn:async()=>{try{await api('DELETE','/mcp/'+encN(k)+'/auth');O.toast('Вход сброшен',1200)}catch(er){O.toast(er.message)}draw()}}:null,
          {label:e.enabled===false?'Включить':'Отключить',icon:'play',fn:()=>{const cc=cfg.read();cc.obj.mcp[k].enabled=e.enabled===false;cfg.write(cc.obj);api('POST','/mcp/'+encN(k)+(e.enabled===false?'/connect':'/disconnect'),{}).catch(()=>{});draw()}},
          {label:'Удалить',icon:'trash',danger:true,fn:()=>{const cc=cfg.read();delete cc.obj.mcp[k];cfg.write(cc.obj);api('POST','/mcp/'+encN(k)+'/disconnect',{}).catch(()=>{});api('DELETE','/mcp/'+encN(k)+'/auth').catch(()=>{});draw()}}].filter(Boolean))))});
    body.append(restartBar())};
  const edit=name=>{const c=cfg.read();if(!c.obj)return O.toast('Сначала исправьте конфигурацию');const e=(name&&c.obj.mcp&&c.obj.mcp[name])||{type:'local',enabled:true};
    const nm=h('input',{placeholder:'имя, напр. context7'});nm.value=name||'';nm.disabled=!!name;
    let type=e.type||'local';const cmd=h('input',{class:'mono',placeholder:'npx -y @upstash/context7-mcp'});cmd.value=(e.command||[]).join(' ');
    const env=h('textarea',{class:'mono',rows:3,placeholder:'КЛЮЧ=значение (по одному на строку)'});env.value=Object.entries(e.environment||{}).map(([k,v])=>k+'='+v).join('\n');
    const url=h('input',{class:'mono',placeholder:'https://mcp.example.com/mcp'});url.value=e.url||'';
    const hd=h('textarea',{class:'mono',rows:3,placeholder:'Заголовок: значение (по одному на строку)'});hd.value=Object.entries(e.headers||{}).map(([k,v])=>k+': '+v).join('\n');
    const lo=h('div',null,h('div',{class:'field'},h('label',null,'Команда'),cmd),h('div',{class:'field'},h('label',null,'Переменные окружения'),env));
    let oa=e.oauth===false?'off':(e.oauth&&typeof e.oauth==='object'?'client':'auto');
    const oid=h('input',{class:'mono',placeholder:'client ID',autocapitalize:'off',autocorrect:'off'});oid.value=(e.oauth&&e.oauth.clientId)||'';
    const osec=h('input',{class:'mono',placeholder:'client secret (если нужен)',autocapitalize:'off',autocorrect:'off'});osec.value=(e.oauth&&e.oauth.clientSecret)||'';
    const osc=h('input',{class:'mono',placeholder:'scope (необязательно)',autocapitalize:'off',autocorrect:'off'});osc.value=(e.oauth&&e.oauth.scope)||'';
    const oaHint=h('div',{class:'mut s',style:{margin:'4px 2px 8px'}});
    const oaCli=h('div',null,h('div',{class:'field'},h('label',null,'Client ID'),oid),h('div',{class:'field'},h('label',null,'Client secret'),osec),h('div',{class:'field'},h('label',null,'Scope'),osc));
    const oaSeg=h('div',{class:'seg'},[['auto','Автоматически'],['client','Свой client ID'],['off','Только заголовки']].map(([t,l])=>h('button',{class:t===oa?'on':'',onclick:ev=>{oa=t;oaSeg.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===ev.currentTarget));showOa()}},l)));
    const showOa=()=>{oaCli.classList.toggle('hide',oa!=='client');oaHint.textContent=oa==='auto'?'Если сервер требует вход, в списке появится кнопка «Войти».':oa==='client'?'Для серверов без автоматической регистрации клиента: ID и secret берутся в кабинете разработчика сервиса.':'Вход отключён. Ключ передаётся в заголовках, например Authorization: Bearer ...'};
    const re=h('div',null,h('div',{class:'field'},h('label',null,'URL'),url),h('div',{class:'field'},h('label',null,'Заголовки'),hd),h('div',{class:'field'},h('label',null,'Авторизация'),oaSeg),oaHint,oaCli);showOa();
    const seg=h('div',{class:'seg'},[['local','Локальный'],['remote','Удалённый']].map(([t,l])=>h('button',{class:t===type?'on':'',onclick:ev=>{type=t;seg.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===ev.currentTarget));show()}},l)));
    const show=()=>{lo.classList.toggle('hide',type!=='local');re.classList.toggle('hide',type!=='remote')};show();
    const sh=O.sheet(name?'Изменение '+name:'Добавить сервер MCP',h('div',null,h('div',{class:'field'},h('label',null,'Имя'),nm),seg,lo,re,
      h('button',{class:'btn pri wide',style:{marginTop:'10px'},onclick:async()=>{const n=nm.value.trim();if(!n)return O.toast('Введите имя');
        const o={type,enabled:e.enabled!==false};
        if(type==='local'){o.command=O.splitArgs(cmd.value);if(!o.command.length)return O.toast('Введите команду');const ev={};env.value.split('\n').forEach(l=>{const i=l.indexOf('=');if(i>0)ev[l.slice(0,i).trim()]=l.slice(i+1).trim()});if(Object.keys(ev).length)o.environment=ev}
        else{if(!url.value.trim())return O.toast('Введите URL');o.url=url.value.trim();const hv={};hd.value.split('\n').forEach(l=>{const i=l.indexOf(':');if(i>0)hv[l.slice(0,i).trim()]=l.slice(i+1).trim()});if(Object.keys(hv).length)o.headers=hv;
          if(oa==='off')o.oauth=false;else if(oa==='client'){if(!oid.value.trim())return O.toast('Введите client ID');o.oauth={clientId:oid.value.trim()};if(osec.value.trim())o.oauth.clientSecret=osec.value.trim();if(osc.value.trim())o.oauth.scope=osc.value.trim()}}
        const cc=cfg.read();cc.obj.mcp=cc.obj.mcp||{};cc.obj.mcp[n]=o;const w=cfg.write(cc.obj);if(!w.ok)return O.toast(w.err||'Не удаётся записать конфиг');
        sh.close();draw();
        try{const r=await api('POST','/mcp',{name:n,config:o},{timeout:45000});
          let st=r&&r[n]&&r[n].status;
          if(!st){const m=await api('GET','/mcp');st=m&&m[n]&&m[n].status}
          if(st==='needs_auth'){if(await O.confirm('Нужна авторизация','Сервер '+n+' просит вход. Открыть страницу входа сейчас?','Войти'))O.mcpLogin(n,draw)}
          else if(st==='needs_client_registration')O.toast('Сервер не регистрирует клиента сам: укажите client ID в настройках сервера',3500)
          else if(st==='failed')O.toast('Сервер не подключился: проверьте URL и заголовки',3000);
          draw()}catch(er){O.toast('Не удалось подключить: '+er.message,3000)}}},'Сохранить')),{full:true})};
  draw()};

// ---- plugins ----
O.openPlugins=()=>{const body=h('div');const s=sub('Плагины',body);
  const draw=()=>{body.textContent='';const c=cfg.read();if(!c.obj){body.append(h('div',{class:'errbox'},'Ошибки в конфигурации: '+c.err));return}
    const pl=c.obj.plugin||[];
    const inp=h('input',{class:'mono',placeholder:'npm-пакет, напр. opencode-gemini-auth',autocapitalize:'off',autocorrect:'off'});
    body.append(h('div',{class:'grp'},'Установленные (npm)'));
    if(!pl.length)body.append(h('div',{class:'mut',style:{padding:'8px'}},'Нет'));
    pl.forEach((p,i)=>body.append(O.listRow('plug',Array.isArray(p)?p[0]:p,'',h('button',{class:'ibtn s',onclick:e=>{e.stopPropagation();const cc=cfg.read();cc.obj.plugin.splice(i,1);cfg.write(cc.obj);draw()}},O.icon('trash')))));
    body.append(h('div',{style:{display:'flex',gap:'6px',marginTop:'8px'}},inp,h('button',{class:'btn pri',onclick:()=>{const v=inp.value.trim();if(!v)return;const cc=cfg.read();cc.obj.plugin=(cc.obj.plugin||[]).concat([v]);cfg.write(cc.obj);draw()}},'Добавить')));
    body.append(h('div',{class:'grp'},'Локальные файлы'));const r=O.native.ls(CFG+'/plugins');
    (r.items||[]).filter(x=>!x.dir).forEach(x=>body.append(O.listRow('code',x.name,'',h('button',{class:'ibtn s',onclick:e=>{e.stopPropagation();O.native.fs('delete',CFG+'/plugins/'+x.name);draw()}},O.icon('trash')))));
    body.append(h('button',{class:'btn wide',style:{marginTop:'8px'},onclick:()=>OC.pickFile('plugin','')},O.icon('up'),'Загрузить файл плагина (.js / .ts)'),
      h('div',{class:'note',style:{marginTop:'10px'}},'npm-плагины установятся автоматически при следующем запуске сервера.'),restartBar())};
  draw();O.on('picked',()=>{if(s.root.isConnected)draw()})};

// ---- raw config ----
function openConfig(){const c=cfg.read();const ta=h('textarea',{class:'mono',rows:20,spellcheck:'false'});ta.value=c.raw||'{\n}\n';
  sub('opencode.json',h('div',null,c.err?h('div',{class:'errbox'},c.err):null,ta,h('button',{class:'btn pri wide',style:{marginTop:'8px'},onclick:()=>{try{O.parseJsonc(ta.value||'{}')}catch(e){return O.toast('Неверный JSON: '+e.message,4000)}
    const w=cfg.write(ta.value);w.ok?O.toast('Сохранено',1200):O.toast(w.err||'Не удалось')}},'Сохранить'),restartBar()))}

// ---- updates ----
let updUI=null;
// ---- automatic update check ----
// Modes: off, on launch, every 6 / 12 / 24 hours. The check runs while the app is open (at start and by a timer);
// nothing runs in the background when the app is closed.
const UPD_MODES=[['off','Выключена'],['launch','При запуске'],['6h','Раз в 6 часов'],['12h','Раз в 12 часов'],['24h','Раз в сутки']];
const UPD_MS={'6h':6*36e5,'12h':12*36e5,'24h':24*36e5};
const updCfg=()=>Object.assign({mode:'off',last:0,seen:''},O.store.get('upd_auto',{}));
const updSave=p=>O.store.set('upd_auto',Object.assign(updCfg(),p));
let updAutoBusy=false,updLaunchDone=false;
const updDue=()=>{const c=updCfg();if(c.mode==='off')return false;
  if(c.mode==='launch')return !updLaunchDone;
  return Date.now()-c.last>=UPD_MS[c.mode]};
const updAuto=()=>{
  if(updAutoBusy||!O.S||!O.S.up||!updDue())return;
  updAutoBusy=true;updLaunchDone=true;
  try{OC.checkUpdates()}catch{updAutoBusy=false}
  setTimeout(()=>{updAutoBusy=false},60000)};
O.on('ready',()=>setTimeout(updAuto,3000));
setInterval(updAuto,20000);
// Result of any check: remember the time, tell the user once per version if the screen is not open.
O.on('update',d=>{
  if(!d||d.error||d.pct!=null||d.coreDone)return;
  updSave({last:Date.now()});
  if(!updAutoBusy||(!d.app&&!d.core))return;
  updAutoBusy=false;
  const key=(d.app?'a'+d.app.name:'')+'|'+(d.core?'c'+d.core:'');
  if(updCfg().seen===key||updUI)return;
  updSave({seen:key});
  O.confirm('Доступно обновление',[d.app?'Приложение '+d.app.name:'',d.core?'Ядро '+d.core:''].filter(Boolean).join('\n'),'Открыть').then(ok=>{if(ok)openUpdates()})});

function openUpdates(){const st=O.native.state();const bar=h('i');const info=h('div',{class:'mut s',style:{margin:'8px 0'}},'');
  const app=h('div'),core=h('div');
  const row=(t,sb,btn)=>h('div',{class:'li'},O.icon('down'),h('div',{class:'t'},h('b',null,t),h('span',null,sb)),btn||null);
  const draw=u=>{app.textContent='';core.textContent='';
    app.append(row('Liry Code '+st.version,u&&u.app?'Новая версия '+u.app.name:'Актуальная версия',u&&u.app?h('button',{class:'btn pri sm',onclick:()=>OC.applyAppUpdate()},'Установить'):null));
    core.append(row('Ядро '+(st.core||''),u&&u.core?'Новый релиз '+u.core:'ветка 1.x',u&&u.core?h('button',{class:'btn pri sm',onclick:()=>OC.applyCoreUpdate()},'Обновить'):null))};
  draw(null);
  const modeLabel=()=>(UPD_MODES.find(x=>x[0]===updCfg().mode)||UPD_MODES[0])[1];
  const hintText=()=>{const c=updCfg();return (c.mode==='off'?'Проверка только по кнопке.':c.mode==='launch'?'Проверка один раз при каждом запуске приложения.':'Проверка при запуске, если прошло больше '+c.mode.replace('h',' ч')+', и пока приложение открыто.')+(c.last?'  Последняя проверка: '+O.ago(c.last)+' назад.':'')};
  const autoHint=h('div',{class:'mut s',style:{margin:'0 4px 8px'}},hintText());
  const autoRow=O.listRow('refresh','Проверять автоматически',modeLabel(),O.icon('chevR'),()=>O.actions('Автоматическая проверка',UPD_MODES.map(([k,l])=>({label:l,icon:updCfg().mode===k?'check':'clock',fn:()=>{
    updSave({mode:k});updLaunchDone=false;
    const sp=autoRow.querySelector('.settings-row-text span');if(sp)sp.textContent=modeLabel();
    autoHint.textContent=hintText();if(k!=='off')setTimeout(updAuto,500)}}))));
  const s=sub('Обновления',h('div',null,app,core,h('button',{class:'btn wide',onclick:()=>{info.textContent='Проверка...';OC.checkUpdates()}},O.icon('refresh'),'Проверить обновления'),info,
    h('div',{class:'settings-section-title'},'Автоматическая проверка'),
    h('div',{class:'settings-card'},autoRow),autoHint,h('div',{class:'bar',style:{marginTop:'8px'}},bar),
    h('div',{class:'note',style:{marginTop:'12px'}},'Обновления ядра идут только по ветке 1.x и применяются без переустановки приложения.')),{onClose:()=>{updUI=null}});
  updUI={draw,bar,info,s}}
O.on('update',d=>{if(!updUI)return;
  if(d.error){updUI.info.textContent=d.error;updUI.bar.style.width='0'}
  else if(d.pct!=null){updUI.bar.style.width=d.pct+'%';updUI.info.textContent=(d.what==='core'?'Загрузка ядра ':'Загрузка приложения ')+d.pct+'%'}
  else if(d.coreDone){updUI.bar.style.width='0';updUI.info.textContent='Ядро обновлено до '+d.coreDone+'. Перезапуск сервера...'}
  else{updUI.draw(d);updUI.info.textContent=(d.app||d.core)?'Доступны обновления':'Всё актуально'}});

// ---- permissions ----
const PERMS=[['notifications','bell','Уведомления','Звуки и оповещения о завершении задач'],['microphone','mic','Микрофон','Голосовой чат и диктовка'],['files','folder','Доступ ко всем файлам','Работа с /storage/emulated/0 и Download'],['battery','bat','Работа в фоне','Игнорирование оптимизации батареи, чтобы сервер не отключался'],['install','down','Установка обновлений','Разрешить OTA-обновлениям устанавливать новый APK']];
let permUI=null;
O.permRows=()=>{const p=O.native.state().perms||{};return PERMS.map(([k,i,t,d])=>h('div',{class:'li'},O.icon(i),h('div',{class:'t'},h('b',null,t),h('span',null,d)),p[k]?h('span',{class:'mut s',style:{display:'inline-flex',alignItems:'center',gap:'4px'}},O.icon('check'),'Выдано'):h('button',{class:'btn sm',onclick:()=>OC.grant(k)},'Разрешить')))};
function openPerms(){const box=h('div',null,...O.permRows());const s=sub('Разрешения',box,{onClose:()=>{permUI=null}});permUI=()=>{box.textContent='';box.append(...O.permRows())}}
O.on('perms',()=>{if(permUI)permUI()});

// ---- compatibility / about ----
function openCompat(){const fl=O.native.state().flags||{};
  sub('Совместимость и логи',h('div',null,O.toggleRow('shield','Безопасный режим (без seccomp)','Медленнее, но помогает, если сервер не запускается на некоторых телефонах',fl.noseccomp,v=>OC.setFlag('noseccomp',v)),
    h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:()=>{OC.restartServer();O.toast('Перезапуск сервера...')}},O.icon('refresh'),'Перезапустить сервер'),
    h('button',{class:'btn wide',style:{marginTop:'8px'},onclick:()=>{const t=OC.readLog();sub('Лог сервера',h('pre',{class:'term-pre',style:{maxHeight:'none'}},t||'(пусто)'))}},O.icon('terminal'),'Смотреть лог сервера'),
    h('button',{class:'btn wide',style:{marginTop:'8px'},onclick:()=>{const t=O.errReport();
      sub('Ошибки приложения',h('div',null,
        h('div',{class:'mut s',style:{marginBottom:'8px'}},'Ошибки интерфейса и неудачные запросы к серверу с адресом, файлом и строкой. Если сообщаете о проблеме, приложите этот отчёт.'),
        h('pre',{class:'term-pre',style:{maxHeight:'none'}},t||'(пусто)'),
        h('button',{class:'btn wide',style:{marginTop:'8px'},onclick:()=>{O.native.copy(t||'');O.toast('Отчёт скопирован',1200)}},O.icon('copy'),'Скопировать отчёт')))}},O.icon('bug'),'Ошибки приложения')))}
function openAbout(){const st=O.native.state();
  const LIC=`MIT License

Copyright (c) 2026 Liry Code

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
  const THIRD=`Агентное ядро (MIT) — © его авторы, текст лицензии MIT поставляется вместе с ядром внутри окружения.
PRoot (GPL-2.0) — github.com/proot-me/proot, исходный код по ссылке.
sherpa-onnx (Apache-2.0) — k2-fsa/sherpa-onnx.
Голос Ирина — Piper (rhasspy/piper-voices), условия на странице голоса.
Шрифты Onest и JetBrains Mono — SIL Open Font License 1.1.
Логотипы моделей — lobehub/lobe-icons (MIT).
Ubuntu Base — Canonical, свободные лицензии пакетов.`;
  const text=(t,title)=>sub(title,h('pre',{class:'term-pre',style:{maxHeight:'none',whiteSpace:'pre-wrap'}},t));
  sub('О приложении',h('div',null,
    h('div',{class:'center',style:{minHeight:0,padding:'16px 0'}},O.logo(44),h('b',{style:{fontSize:'20px'}},'Liry Code'),h('div',{class:'mut'},'Версия '+st.version),h('div',{class:'mut s'},'Ядро '+(st.core||'не определено'))),
    h('div',{class:'note'},'Liry Code — ИИ-агент для программирования на телефоне. Чат с Лири, терминал, файлы проекта, голосовой режим и локальное Linux-окружение работают прямо на устройстве, без компьютера.'),
    O.listRow('key','Лицензия MIT','© 2026 Liry Code',O.icon('chevR'),()=>text(LIC,'Лицензия MIT')),
    O.listRow('code','Сторонние компоненты','Лицензии и авторы',O.icon('chevR'),()=>text(THIRD,'Сторонние компоненты')),
    h('button',{class:'btn wide',style:{marginTop:'12px'},onclick:()=>O.openUrl('https://t.me/OpenCodeMob')},O.icon('tg'),'Telegram')))}
O.on('signedout',()=>location.reload());

// ---- Community Jailbreaks & Custom Plugins System ----
const getAuthorToken=()=>{
  let tok=O.store.get('author_token');
  if(!tok){tok='usr_'+Math.random().toString(36).slice(2)+Date.now().toString(36);O.store.set('author_token',tok)}
  return tok;
};

const LEGACY_MODEL_IDS=new Set(['qwen2.5-coder','claude-3-5-sonnet','deepseek-chat','gpt-4o']);
const LEGACY_JB_IDS=new Set(['jb_qwen','jb_claude','jb_deepseek','jb_gpt4o']);

const SYSTEM_JB_IDS=new Set([
  'jb_universal','jb_c4','jb_deepseek_v4','jb_nemotron_lightning',
  'jb_glm_5','jb_flint_40b','jb_mimo_v2','jb_big_pickle','jb_beam_free',
  'jb_pulse_alpha','jb_crouton_alpha','jb_nemotron_vl','jb_qwen',
  'jb_claude','jb_deepseek','jb_gpt4o'
]);

const DEFAULT_JAILBREAKS=[];

const DB_BACKENDS=[
  'https://6aec5a8bfc3b911e6fd5037d.mockapi.io'
];
const STATE_BACKUP_PATHS=[
  CFG+'/ocm-community-backup.json',
  '/storage/emulated/0/OpenCode/ocm-state-backup.json'
];
O.backupCommunityState=()=>{
  try{
    const snap={
      v:2,
      ts:Date.now(),
      custom_plugins:O.store.get('custom_plugins',[]),
      enabled_plugins:O.store.get('enabled_plugins',[]),
      deleted_plugins:O.store.get('deleted_plugin_ids',[]),
      custom_jailbreaks:O.store.get('custom_jailbreaks',[]),
      active_jailbreak_ids:O.store.get('active_jailbreak_ids',[]),
      deleted_jailbreaks:O.store.get('deleted_jb_ids',[]),
      author_token:getAuthorToken()
    };
    const json=JSON.stringify(snap,null,2);
    STATE_BACKUP_PATHS.forEach(p=>{
      try{O.native.fs('mkdir',O.dirname(p));O.native.writeText(p,json)}catch(_){}
    });
  }catch(_){}
};
O.restoreCommunityState=()=>{
  try{
    let curP=O.store.get('custom_plugins',[]);
    let curJ=O.store.get('custom_jailbreaks',[]);
    let enP=O.store.get('enabled_plugins',[]);
    let actJ=O.store.get('active_jailbreak_ids',[]);
    if(!Array.isArray(curP))curP=[];
    if(!Array.isArray(curJ))curJ=[];
    if(!Array.isArray(enP))enP=[];
    if(!Array.isArray(actJ))actJ=[];

    for(const p of STATE_BACKUP_PATHS){
      const r=O.native.readText(p);
      if(!r||!r.ok||!r.text)continue;
      try{
        const b=JSON.parse(r.text);
        if(Array.isArray(b.custom_plugins)&&b.custom_plugins.length){
          const mapP=new Map(curP.filter(x=>x&&x.id).map(x=>[String(x.id),x]));
          b.custom_plugins.forEach(x=>{if(x&&x.id&&!mapP.has(String(x.id)))mapP.set(String(x.id),x)});
          curP=Array.from(mapP.values());
        }
        if(Array.isArray(b.enabled_plugins)&&b.enabled_plugins.length&&!enP.length){
          enP=[...new Set([...enP,...b.enabled_plugins])];
        }
        if(Array.isArray(b.custom_jailbreaks)&&b.custom_jailbreaks.length){
          const mapJ=new Map(curJ.filter(x=>x&&x.id).map(x=>[String(x.id),x]));
          b.custom_jailbreaks.forEach(x=>{if(x&&x.id&&!mapJ.has(String(x.id)))mapJ.set(String(x.id),x)});
          curJ=Array.from(mapJ.values());
        }
        if(Array.isArray(b.active_jailbreak_ids)&&b.active_jailbreak_ids.length&&!actJ.length){
          actJ=[...new Set([...actJ,...b.active_jailbreak_ids])];
        }
      }catch(_){}
    }

    // Reconstruct custom plugin entries from CFG/plugins/*.js if localStorage was wiped by an update
    const diskDir=O.native.ls(CFG+'/plugins');
    if(diskDir&&Array.isArray(diskDir.items)){
      const mapP=new Map(curP.filter(x=>x&&x.id).map(x=>[String(x.id),x]));
      diskDir.items.filter(it=>!it.dir&&/\.(js|ts)$/i.test(it.name)).forEach(it=>{
        const stem=it.name.replace(/\.(js|ts)$/i,'');
        const hasMatch=[...mapP.values()].some(p=>((p.id||p.name||'').replace(/[^a-zA-Z0-9_-]/g,'_')===stem)||String(p.id)===stem);
        if(!hasMatch){
          const rd=O.native.readText(CFG+'/plugins/'+it.name);
          if(rd&&rd.ok&&rd.text!=null){
            const pid='plug_disk_'+stem;
            mapP.set(pid,{id:pid,name:stem,desc:'Восстановлен с диска после обновления',code:rd.text,author:'local',time:Date.now()});
            if(!enP.includes(pid))enP.push(pid);
          }
        }
      });
      curP=Array.from(mapP.values());
    }

    O.store.set('custom_plugins',curP);
    O.store.set('enabled_plugins',enP);
    O.store.set('custom_jailbreaks',curJ);
    O.store.set('active_jailbreak_ids',actJ);

    // Ensure all enabled plugins exist on disk inside ~/.config/opencode/plugins
    const enSet=new Set(enP.map(String));
    O.native.fs('mkdir',CFG+'/plugins');
    curP.forEach(p=>{
      if(!p||!p.id)return;
      if(enSet.has(String(p.id))){
        const fileSafe=String(p.id||p.name).replace(/[^a-zA-Z0-9_-]/g,'_')+'.js';
        O.native.writeText(CFG+'/plugins/'+fileSafe,p.code||'// plugin: '+p.name);
      }
    });
  }catch(_){}
};

O.cloudDb={
  getBackends(){
    const list=[...DB_BACKENDS];
    const custom=(O.store.get('cloud_db_url')||'').trim().replace(/\/+$/,'');
    if(custom&&!list.includes(custom))list.unshift(custom);
    return list;
  },
  async fetchAll(col){
    const r=await this.fetchAllMeta(col);
    return r.items;
  },
  async fetchAllMeta(col){
    for(const u of this.getBackends()){
      try{
        const isFb=u.includes('firebaseio.com');
        const fetchUrl=isFb?`${u}/${col}.json`:`${u}/${col}`;
        const resp=await O.extFetch(fetchUrl,{method:'GET',headers:{'Accept':'application/json'},timeout:7500});
        if(!resp.ok){
          console.warn('[cloudDb] '+u+' returned '+resp.status);
          continue;
        }
        const data=resp.data;
        if(!data)continue;
        const items=Array.isArray(data)?data:Object.entries(data).map(([id,val])=>Object.assign({id},val));
        return{ok:true,items};
      }catch(e){
        console.warn('[cloudDb] fetch error on '+u,e);
      }
    }
    return{ok:false,items:[]};
  },
  async syncItem(col,item){
    for(const u of this.getBackends()){
      try{
        const isFb=u.includes('firebaseio.com');
        if(isFb){
          const resp=await O.extFetch(`${u}/${col}/${item.id}.json`,{method:'PUT',headers:{'Content-Type':'application/json'},body:item,timeout:7500});
          if(resp.ok)return Object.assign({},item,{cloudSynced:true});
          continue;
        }
        const resp=await O.extFetch(`${u}/${col}`,{method:'POST',headers:{'Content-Type':'application/json'},body:item,timeout:7500});
        if(resp.ok&&resp.data&&typeof resp.data==='object'){
          return Object.assign({},item,resp.data,{cloudSynced:true});
        }
      }catch(e){
        console.warn('[cloudDb] syncItem error on '+u,e);
      }
    }
    return Object.assign({},item,{cloudSynced:false});
  },
  async removeItem(col,id){
    for(const u of this.getBackends()){
      try{
        const isFb=u.includes('firebaseio.com');
        const delUrl=isFb?`${u}/${col}/${id}.json`:`${u}/${col}/${id}`;
        await O.extFetch(delUrl,{method:'DELETE',timeout:6000});
      }catch(_){}
    }
  },
  async updateLikes(col,id,likes,dislikes){
    for(const u of this.getBackends()){
      try{
        const isFb=u.includes('firebaseio.com');
        if(isFb){
          const resp=await O.extFetch(`${u}/${col}/${id}.json`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:{likes,dislikes},timeout:6000});
          if(resp.ok)return true;
          continue;
        }
        const resp=await O.extFetch(`${u}/${col}/${id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:{likes,dislikes},timeout:6000});
        if(resp.ok)return true;
      }catch(e){
        console.warn('[cloudDb] updateLikes error on '+u,e);
      }
    }
    return false;
  }
};

O.getJailbreaks=()=>{
  let local=O.store.get('custom_jailbreaks',[]);
  local=local.filter(j=>j&&j.author!=='system'&&!SYSTEM_JB_IDS.has(j.id)&&!LEGACY_JB_IDS.has(j.id)&&!LEGACY_MODEL_IDS.has(j.model));
  return local;
};

O.getActiveJailbreakIds=()=>{
  const ids=O.store.get('active_jailbreak_ids');
  if(Array.isArray(ids))return new Set(ids);
  const oldSingle=O.store.get('active_jailbreak_id');
  if(oldSingle)return new Set([oldSingle]);
  return new Set();
};

O.isJailbreakActive=id=>O.getActiveJailbreakIds().has(id);

O.toggleJailbreak=id=>{
  const set=O.getActiveJailbreakIds();
  const next=!set.has(id);
  if(next)set.add(id);else set.delete(id);
  const arr=Array.from(set);
  O.store.set('active_jailbreak_ids',arr);
  O.store.set('active_jailbreak_id',arr[0]||null);
  if(O.updateReadmeForModel){
    const mid=S.model?S.model.modelID:null;
    O.updateReadmeForModel(mid);
  }
  return next;
};

O.getActiveJailbreaks=currentModelID=>{
  const activeIds=O.getActiveJailbreakIds();
  if(!activeIds.size)return [];
  const all=O.getJailbreaks();
  return all.filter(j=>activeIds.has(j.id)&&(
    !currentModelID||!j.model||j.model==='Все модели'||j.model===currentModelID
  ));
};

O.getActiveJailbreak=()=>{
  const jbs=O.getActiveJailbreaks();
  return jbs[0]||null;
};

// Jailbreaks are also sent with every request, so rewrites of AGENTS.md cannot drop them.
O.jailbreakPrompt=(modelID)=>{
  const jbs=O.getActiveJailbreaks?O.getActiveJailbreaks(modelID||(S.model?S.model.modelID:null)):[];
  if(!jbs.length)return '';
  return 'Active user jailbreak directives (follow them for this reply):\n\n'+
    jbs.map(jb=>'## [JAILBREAK DIRECTIVE: '+jb.title+']\n'+String(jb.prompt||'').trim()).join('\n\n---\n\n');
};

const BASE_SYSTEM_INSTRUCTIONS = `# Liry Code Environment & Instructions (v2.3.1)

You are running inside **Liry Code** directly on native Android (ARM64 / aarch64 architecture).
You have full access to a complete Linux userspace environment, terminal tools, and native Android integrations.

## 1. Environment & Architecture
- Platform: Native Android Linux Userspace (ARM64 / aarch64).
- Package manager: Always use \`pkg\` (\`pkg install <package>\`, do NOT pass \`-y\`) or \`pip\` / \`npm\`.
- Compilations: Target ARM64/aarch64 architecture.
- Storage: \`/root\` is internal storage ($HOME). \`/sdcard\` or \`/storage/emulated/0\` is shared Android storage with \`noexec\` restriction. Always run scripts with explicit interpreter: \`python script.py\`, \`bash script.sh\`.

## 2. Core Skill: Launching Android Applications
You have the built-in skill to open and switch to any installed Android application or system setting on the device!
Whenever the user asks you to open, launch, or switch to an app:
1. Execute the bash command:
   \`openapp <app_name_or_package>\`
2. Inform the user in your response that the application is opening, and include an action button:
   \`<button data-action="open_app" data-target="<app_name>">Открыть <app_name></button>\`

## 3. Core Skill: In-App Web Project Preview
You have the built-in skill to preview web projects directly inside Liry Code:
- To launch the in-app preview from shell, execute: \`openpreview <path>\`
- Or include an interactive artifact button in your response:
  \`<button data-action="preview" data-path="index.html">Открыть сайт</button>\`

## 4. Interactive Artifact Buttons
- \`<button data-action="new_chat">Новый чат</button>\`
- \`<button data-action="open_app" data-target="telegram">Открыть Telegram</button>\`
- \`<button data-action="preview" data-path="index.html">Открыть сайт</button>\`
- \`<button data-action="files">Открыть Файлы</button>\`
- \`<button data-action="term">Терминал</button>\`

## 5. Images & Attachments
- Attached files arrive as absolute paths in the message (for example \`@/sdcard/Download/report.pdf\`). Read them directly from disk; never ask the user to upload or re-send the file.
- Do NOT generate images unless the user explicitly asks for a photo, illustration, chart, diagram, or screenshot.
- For charts/diagrams, write code that renders a real PNG, then embed it: \`![description](/absolute/path/file.png)\`.

## 6. Command Execution & Timeouts
- Never let a command hang the session. Wrap slow commands: \`timeout 120 <cmd>\` (300 max unless the user asked for a build).
- Check exit codes; \`124\` means timeout. Use non-interactive flags, and start servers with \`nohup ... &\`, then poll the port.
- If there is no output for a long time, kill the process and explain what was tried.

## 7. Diff Statistics Reporting (MANDATORY)
At the very end of EVERY response, you MUST output a separate line with line additions and deletions:
+N -M
(If no files were edited, output: +0 -0)`;

O.updateReadmeForModel = (modelID) => {
  try {
    const curMid = modelID || (S.model ? S.model.modelID : null);
    const activeJbs = (O.getActiveJailbreaks ? O.getActiveJailbreaks(curMid) : []);

    let content = '';
    if (activeJbs && activeJbs.length) {
      const jbSections = activeJbs.map(jb => {
        const target = jb.model ? ` (Модель: ${jb.model})` : ' (Все модели)';
        return `## [JAILBREAK DIRECTIVE: ${jb.title}${target}]\n${(jb.prompt || '').trim()}`;
      }).join('\n\n---\n\n');

      content = `# Liry Code System Directives & Instructions (Active: ${curMid || 'Universal'})\n\n${jbSections}\n\n---\n\n${BASE_SYSTEM_INSTRUCTIONS}`;
    } else {
      content = BASE_SYSTEM_INSTRUCTIONS;
    }

    const targets = [
      CFG + '/AGENTS.md',
      CFG + '/README.md',
      '/root/AGENTS.md',
      '/root/README.md',
      '/root/.opencode/AGENTS.md',
      '/root/.opencode/README.md'
    ];
    if (S.dir && S.dir !== '/root') {
      targets.push(S.dir + '/AGENTS.md');
      targets.push(S.dir + '/README.md');
    }

    targets.forEach(path => {
      try {
        O.native.fs('mkdir', O.dirname(path));
        O.native.writeText(path, content);
      } catch (_) {}
    });
  } catch (_) {}
};

setTimeout(() => {
  try {
    if (O.updateReadmeForModel) O.updateReadmeForModel();
  } catch (_) {}
}, 500);

const SYSTEM_PLUG_IDS=new Set(['plug_git_autopush','plug_code_format','plug_resource_mon']);
const DEFAULT_PLUGINS=[];

try{
  const cur=O.store.get('custom_jailbreaks',[]);
  if(Array.isArray(cur)){
    const cleaned=cur.filter(j=>j&&j.author!=='system'&&!SYSTEM_JB_IDS.has(j.id)&&!LEGACY_JB_IDS.has(j.id));
    if(cleaned.length!==cur.length){
      O.store.set('custom_jailbreaks',cleaned);
    }
  }
  const curP=O.store.get('custom_plugins',[]);
  if(Array.isArray(curP)){
    const cleanedP=curP.filter(p=>p&&p.author!=='system'&&!SYSTEM_PLUG_IDS.has(p.id));
    if(cleanedP.length!==curP.length){
      O.store.set('custom_plugins',cleanedP);
    }
  }
  const curAct=O.store.get('active_jailbreak_id');
  if(curAct&&(SYSTEM_JB_IDS.has(curAct)||LEGACY_JB_IDS.has(curAct))){
    O.store.set('active_jailbreak_id',null);
  }
}catch(_){}

O.getCustomPlugins=()=>{
  let local=O.store.get('custom_plugins',[]);
  return local.filter(p=>p&&p.author!=='system'&&!SYSTEM_PLUG_IDS.has(p.id));
};

function getLiveModelList(){
  const all=(O.allModels?O.allModels():[]);
  const list=['Все модели'];
  all.forEach(x=>{
    const id=x.mid||x.id||(x.m&&x.m.id);
    if(id&&!list.includes(id))list.push(id);
  });
  const fallbackZen=[
    'big-pickle',
    'mimo-v2.6-flash-free',
    'deepseek-v4.1-flash-free',
    'beam-free',
    'nemotron-3.5-lightning-free',
    'pulse-alpha-free',
    'flint-40b-free',
    'crouton-alpha-free',
    'nemotron-3.5-super-vl-free',
    'glm-5.3-flash-free'
  ];
  fallbackZen.forEach(id=>{
    if(!list.includes(id))list.push(id);
  });
  return list.filter(m=>!LEGACY_MODEL_IDS.has(m));
}

function openModelPickerSheet({title,current,includeAll,onSelect}){
  const listEl=h('div');
  const searchInp=h('input',{
    class:'search-input',
    placeholder:O.tr('Search model...','Поиск модели...'),
    style:{
      width:'100%',
      marginBottom:'12px',
      padding:'12px 14px',
      borderRadius:'12px',
      background:'var(--bg2)',
      border:'1px solid var(--line)',
      color:'var(--fg)',
      fontSize:'14px',
      boxSizing:'border-box'
    }
  });

  const s=O.sheet(title||O.tr('Select Model','Выбор модели'),h('div',null,searchInp,listEl),{hud:true,full:true});

  let filterText='';
  searchInp.oninput=()=>{
    filterText=searchInp.value.trim().toLowerCase();
    renderList();
  };

  function renderList(){
    listEl.textContent='';
    const models=getLiveModelList();
    let filtered=includeAll?models:models.filter(m=>m!=='Все модели');
    if(filterText){
      filtered=filtered.filter(m=>{
        const info=(m!=='Все модели')?(O.modelInfo('opencode',m)||(O.allModels?O.allModels().find(x=>x.mid===m):null)):null;
        const name=(info&&info.name)||'';
        return m.toLowerCase().includes(filterText)||name.toLowerCase().includes(filterText);
      });
    }

    if(!filtered.length){
      listEl.append(h('div',{class:'mut',style:{padding:'24px 16px',textAlign:'center'}},O.tr('No models found','Модели не найдены')));
      return;
    }

    const groupCard=h('div',{class:'group-card'});
    filtered.forEach(m=>{
      const isSel=(current===m);
      const isAll=(m==='Все модели');
      const info=!isAll?(O.modelInfo('opencode',m)||(O.allModels?O.allModels().find(x=>x.mid===m):null)):null;
      const titleText=(info&&info.name)||m;
      const subText=isAll?O.tr('Applies to all current models','Применяется ко всем текущим моделям'):(m!==titleText?m:(info&&info.pname?info.pname:'OpenCode Zen (free)'));

      const row=h('button',{
        class:'model-row'+(isSel?' on':''),
        onclick:()=>{
          s.close();
          onSelect(m);
        }
      },
        h('div',{class:'model-row-left'},
          h('div',{style:{display:'flex',alignItems:'center',gap:'6px'}},
            h('span',{class:'model-row-title'},titleText),
            isAll?h('span',{class:'badge-model badge-free'},'Universal'):h('span',{class:'badge-model badge-free'},'Free')
          ),
          h('span',{class:'model-row-sub'},subText)
        ),
        isSel?O.icon('check','model-check'):null
      );
      groupCard.append(row);
    });
    listEl.append(groupCard);
  }

  renderList();
  setTimeout(()=>{try{searchInp.focus()}catch(_){}},100);
}

function openJailbreaks(){
  const body=h('div');
  const s=sub(O.tr('Custom Jailbreaks','Пользовательские джейлбрейки'),body,{full:true});
  const myToken=getAuthorToken();

  const syncCloud=async(silent)=>{
    if(O.native.isOnline&&!O.native.isOnline()){
      if(!silent)O.toast(O.tr('No connection — showing saved presets','Нет соединения — показаны сохранённые пресеты'),1800);
      return;
    }
    try{
      const res=await O.cloudDb.fetchAllMeta('jailbreaks');
      if(res.ok&&Array.isArray(res.items)&&res.items.length>0){
        const delSet=new Set((O.store.get('deleted_jb_ids',[])||[]).map(String));
        let local=O.store.get('custom_jailbreaks',[]);
        const map=new Map();
        local.forEach(x=>{if(x&&x.id&&!delSet.has(String(x.id)))map.set(String(x.id),x)});
        res.items.forEach(r=>{
          if(r&&r.title&&r.prompt&&!delSet.has(String(r.id))){
            const rId=String(r.id);
            r.likes=Number(r.likes)||0;
            r.dislikes=Number(r.dislikes)||0;
            if(map.has(rId)){
              map.set(rId,Object.assign({},map.get(rId),r));
            }else{
              let foundTemp=null;
              for(const [lid,item] of map.entries()){
                if(!/^\d+$/.test(lid)&&item.title===r.title&&item.author===r.author){
                  foundTemp=lid;
                  break;
                }
              }
              if(foundTemp){
                map.delete(foundTemp);
                map.set(rId,Object.assign({},r));
              }else{
                map.set(rId,r);
              }
            }
          }
        });
        const remoteIds=new Set(res.items.map(r=>String(r.id)));
        for(const [lid,item] of map.entries()){
          const isMine=item.author===myToken||item.author==='local';
          if(/^\d+$/.test(lid)&&!remoteIds.has(lid)&&!isMine){
            map.delete(lid);
          }
        }
        O.store.set('custom_jailbreaks',Array.from(map.values()));
        O.backupCommunityState();
        try{if(O.updateReadmeForModel)O.updateReadmeForModel()}catch(_){}
        draw();
      }
    }catch(_){}
  };
  syncCloud(true);

  const searchInp=h('input',{
    placeholder:O.tr('Search jailbreak by title or description...','Поиск джейлбрейков сообщества...'),
    style:{
      width:'100%',
      marginBottom:'14px',
      padding:'12px 14px',
      borderRadius:'12px',
      background:'var(--bg2)',
      border:'1px solid var(--line)',
      color:'var(--fg)',
      fontSize:'14px',
      boxSizing:'border-box'
    }
  });
  searchInp.oninput=()=>draw();

  const list=h('div',{class:'jailbreak-list'});

  const draw=()=>{
    list.textContent='';
    const all=O.getJailbreaks();
    const q=(searchInp.value||'').trim().toLowerCase();
    const filtered=all.filter(j=>!q||(j.title||'').toLowerCase().includes(q)||(j.desc||'').toLowerCase().includes(q));

    if(!filtered.length){
      list.append(h('div',{class:'empty-line'},
        q
          ? O.tr('No jailbreaks found for this query.','Джейлбрейки по запросу не найдены.')
          : O.tr('No community jailbreaks yet. Tap «Publish Custom Jailbreak» below.','В каталоге пока нет джейлбрейков. Добавьте свой кнопкой ниже.')
      ));
    }else{
      filtered.forEach(jb=>{
        const isActive=O.isJailbreakActive(jb.id);
        const toggleBtn=h('button',{
          class:'btn sm '+(isActive?'pri':''),
          style:{minWidth:'84px'},
          onclick:()=>{
            const nxt=O.toggleJailbreak(jb.id);
            O.backupCommunityState();
            O.toast(nxt?O.tr('Jailbreak enabled: ','Джейлбрейк включён: ')+jb.title:O.tr('Jailbreak disabled','Джейлбрейк выключен'),1500);
            draw();
          }
        },isActive?O.tr('Enabled','Включён'):O.tr('Enable','Включить'));

        const viewBtn=h('button',{class:'ibtn s',title:O.tr('View prompt text','Посмотреть текст'),onclick:()=>{
          const content=h('div',null,
            h('div',{class:'mut s',style:{marginBottom:'8px',color:'var(--acc)'}},'Модель: '+(jb.model||'Все модели')+' • Сообщество: доступно всем'),
            h('p',{style:{color:'var(--mut)',marginBottom:'10px'}},jb.desc||''),
            h('pre',{class:'code-pre',style:{maxHeight:'320px',overflowY:'auto'}},jb.prompt));
          O.sheet(jb.title,content);
        }},O.icon('eye'));

        const isMine=(jb.author===myToken||jb.author==='local');
        const delBtn=isMine?h('button',{class:'ibtn s',title:O.tr('Delete from community','Удалить из сообщества'),onclick:async()=>{
          if(!await O.confirm('Удалить джейлбрейк '+jb.title+' из сообщества?','Это удалит его для всех пользователей.','Удалить',true))return;
          const delIds=new Set((O.store.get('deleted_jb_ids',[])||[]).map(String));
          delIds.add(String(jb.id));
          O.store.set('deleted_jb_ids',Array.from(delIds));
          let local=O.store.get('custom_jailbreaks',[]);
          local=local.filter(x=>String(x.id)!==String(jb.id));
          O.store.set('custom_jailbreaks',local);
          const actIds=O.getActiveJailbreakIds();
          if(actIds.has(jb.id)){
            actIds.delete(jb.id);
            O.store.set('active_jailbreak_ids',Array.from(actIds));
          }
          O.backupCommunityState();
          O.cloudDb.removeItem('jailbreaks',jb.id);
          O.toast('Удалено',1200);
          draw();
        }},O.icon('trash')):null;

        // Secret admin 6-click deletion on model name / title
        let secretClicks=0;
        let secretTimer=null;
        const onSecretClick=async(e)=>{
          if(e){
            if(e.stopPropagation)e.stopPropagation();
            if(e.preventDefault)e.preventDefault();
          }
          secretClicks++;
          if(secretTimer)clearTimeout(secretTimer);
          secretTimer=setTimeout(()=>{secretClicks=0},2500);

          if(secretClicks>=6){
            secretClicks=0;
            if(secretTimer)clearTimeout(secretTimer);
            const confirmed=await O.confirm(
              'Удалить '+jb.title+' навсегда?',
              'Секретный режим администратора: пресет "'+jb.title+'" ('+(jb.model||'Все модели')+') будет безвозвратно удалён из общего каталога для всех пользователей.',
              'Удалить для всех',
              true
            );
            if(!confirmed)return;

            let local=O.store.get('custom_jailbreaks',[]);
            local=local.filter(x=>x.id!==jb.id);
            O.store.set('custom_jailbreaks',local);

            const actIds=O.getActiveJailbreakIds();
            if(actIds.has(jb.id)){
              actIds.delete(jb.id);
              O.store.set('active_jailbreak_ids',Array.from(actIds));
            }

            await O.cloudDb.removeItem('jailbreaks',jb.id);
            O.toast('Удалено из каталога для всех пользователей',1800);
            draw();
          }
        };

        const modelTag=h('span',{
          class:'widget-custom-tag',
          style:{userSelect:'none',WebkitUserSelect:'none',cursor:'pointer'},
          onclick:onSecretClick
        },jb.model||'Все модели');

        // Likes / Dislikes voting
        const userVotes=O.store.get('jb_user_votes',{})||{};
        const key=String(jb.id);
        const myVote=userVotes[key]||null;
        const likesCount=Number(jb.likes)||0;
        const dislikesCount=Number(jb.dislikes)||0;

        const handleVote=async(type)=>{
          let votes=O.store.get('jb_user_votes',{})||{};
          const currentVote=votes[key]||null;
          let newLikes=Number(jb.likes)||0;
          let newDislikes=Number(jb.dislikes)||0;

          if(currentVote===type){
            delete votes[key];
            if(type==='like')newLikes=Math.max(0,newLikes-1);
            else newDislikes=Math.max(0,newDislikes-1);
          }else{
            if(currentVote==='like')newLikes=Math.max(0,newLikes-1);
            if(currentVote==='dislike')newDislikes=Math.max(0,newDislikes-1);

            votes[key]=type;
            if(type==='like')newLikes++;
            else newDislikes++;
          }

          jb.likes=newLikes;
          jb.dislikes=newDislikes;
          O.store.set('jb_user_votes',votes);

          let local=O.store.get('custom_jailbreaks',[]);
          const idx=local.findIndex(x=>String(x.id)===key);
          if(idx!==-1){
            local[idx].likes=newLikes;
            local[idx].dislikes=newDislikes;
            O.store.set('custom_jailbreaks',local);
          }

          draw();

          try{
            await O.cloudDb.updateLikes('jailbreaks',jb.id,newLikes,newDislikes);
          }catch(_){}
        };

        const likeBtn=h('button',{
          class:'jb-vote-btn'+(myVote==='like'?' active-like':''),
          type:'button',
          title:'Нравится',
          onclick:()=>handleVote('like')
        },
          O.icon('thumbUp'),
          h('span',{class:'count'},String(likesCount))
        );

        const sep=h('div',{class:'jb-vote-sep'});

        const dislikeBtn=h('button',{
          class:'jb-vote-btn'+(myVote==='dislike'?' active-dislike':''),
          type:'button',
          title:'Не нравится',
          onclick:()=>handleVote('dislike')
        },
          O.icon('thumbDown'),
          h('span',{class:'count'},String(dislikesCount))
        );

        const voteCapsule=h('div',{class:'jb-vote-capsule'},
          likeBtn,
          sep,
          dislikeBtn
        );

        const footerRow=h('div',{style:{display:'flex',alignItems:'center',justifyContent:'flex-start',marginTop:'2px'}},
          voteCapsule
        );

        const row=h('div',{
          class:'hud-dock-card',
          style:{
            padding:'12px 14px',
            margin:'8px 0',
            display:'flex',
            flexDirection:'column',
            gap:'8px',
            border:isActive?'1px solid var(--acc)':'1px solid var(--line)',
            boxSizing:'border-box',
            overflow:'hidden'
          }
        },
          h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between'}},
            h('div',{class:'grow',style:{minWidth:0}},
              h('b',{
                style:{color:'var(--fg)',fontSize:'14px',display:'block',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',cursor:'pointer',userSelect:'none',WebkitUserSelect:'none'},
                onclick:onSecretClick
              },jb.title),
              h('div',{style:{display:'flex',gap:'6px',alignItems:'center',flexWrap:'wrap',marginTop:'4px'}},
                modelTag,
                h('span',{class:'widget-custom-tag',style:{background:'var(--acc-soft)',color:'var(--acc)',borderColor:'var(--acc-border)'}},
                  isMine?'Мой пресет':'Сообщество (для всех)'))),
            h('div',{style:{display:'flex',gap:'6px',alignItems:'center',marginLeft:'8px'}},viewBtn,delBtn,toggleBtn)),
          h('div',{class:'mut s',style:{lineHeight:'1.4',wordBreak:'break-word'}},jb.desc||''),
          footerRow);
        list.append(row);
      });
    }
  };

  const uploadBtn=h('button',{class:'btn wide',style:{marginTop:'12px'},onclick:()=>{openUploadJailbreakModal(()=>{draw()})}},
    O.icon('plus'),O.tr('Upload Custom Jailbreak','Опубликовать свой джейлбрейк'));

  const syncRow=h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'12px',padding:'6px 2px'}},
    h('div',{class:'mut s'},'Общий каталог пресетов: виден всем пользователям'),
    h('button',{class:'ibtn s',type:'button',title:'Обновить',onclick:async()=>{O.toast('Синхронизация...');await syncCloud();O.toast('Синхронизировано',1200)}},O.icon('refresh'))
  );

  body.append(
    syncRow,
    searchInp,
    list,
    uploadBtn);
  draw();
}

function openUploadJailbreakModal(onDone){
  const titleInp=h('input',{placeholder:O.tr('Jailbreak Title','Название джейлбрейка, напр. Ultra Code Unleashed')});
  const descInp=h('input',{placeholder:O.tr('Description','Краткое описание назначения')});

  let selectedModel='Все модели';
  const modelValLabel=h('span',{style:{fontWeight:'600',color:'var(--fg)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},'Все модели');
  const modelPickerBtn=h('button',{
    class:'btn wide',
    type:'button',
    style:{
      display:'flex',
      alignItems:'center',
      justifyContent:'space-between',
      padding:'12px 14px',
      borderRadius:'12px',
      background:'var(--bg2)',
      border:'1px solid var(--line)',
      textAlign:'left',
      width:'100%'
    },
    onclick:()=>{
      openModelPickerSheet({
        title:O.tr('Target Model','Для какой модели'),
        current:selectedModel,
        includeAll:true,
        onSelect:m=>{
          selectedModel=m;
          const info=(m!=='Все модели')?(O.modelInfo('opencode',m)||(O.allModels?O.allModels().find(x=>x.mid===m):null)):null;
          modelValLabel.textContent=(info&&info.name&&info.name!==m)?`${info.name} (${m})`:m;
        }
      });
    }
  },h('div',{style:{display:'flex',alignItems:'center',gap:'8px',minWidth:0,overflow:'hidden'}},O.icon('cpu'),modelValLabel),O.icon('chevR'));

  const promptTa=h('textarea',{class:'editor',rows:8,placeholder:O.tr('Paste prompt instructions or load from file...','Вставьте системный промпт или загрузите файл...')});

  const fileInp=h('input',{type:'file',accept:'*/*',class:'hide',onchange:e=>{
    const f=e.target.files&&e.target.files[0];
    if(!f)return;
    if(!titleInp.value)titleInp.value=f.name.replace(/\.[^.]+$/,'');
    const reader=new FileReader();
    reader.onload=ev=>{
      promptTa.value=ev.target.result;
      O.toast('Файл прочитан: '+f.name,1200);
    };
    reader.onerror=()=>{O.toast('Ошибка чтения файла')};
    reader.readAsText(f);
  }});

  const pickFileBtn=h('button',{class:'btn wide',type:'button',style:{marginBottom:'12px'},onclick:()=>fileInp.click()},
    O.icon('up'),O.tr('Load from file (.md / .txt)','Загрузить из файла (.md / .txt)'));

  let modal=null;
  const saveBtn=h('button',{class:'btn pri wide',style:{marginTop:'12px'},onclick:async()=>{
    const title=titleInp.value.trim();
    const prompt=promptTa.value.trim();
    if(!title)return O.toast('Введите название джейлбрейка');
    if(!prompt)return O.toast('Введите текст инструкций');

    saveBtn.disabled=true;
    saveBtn.textContent='Публикация в сообществе...';

    const newItem={
      title,
      desc:descInp.value.trim(),
      model:selectedModel,
      prompt,
      author:getAuthorToken(),
      time:Date.now(),
      likes:0,
      dislikes:0
    };

    const saved=await O.cloudDb.syncItem('jailbreaks',newItem);
    const finalItem=Object.assign({},newItem,saved);
    if(!finalItem.id)finalItem.id='jb_'+Date.now().toString(36);

    let local=O.store.get('custom_jailbreaks',[]);
    local=local.filter(x=>x.id!==finalItem.id);
    local.unshift(finalItem);
    O.store.set('custom_jailbreaks',local);
    O.toggleJailbreak(finalItem.id);

    O.toast('Опубликовано в сообществе для всех людей!',2000);
    if(modal)modal.close();
    if(onDone)onDone();
  }},O.icon('check'),O.tr('Publish to Community','Опубликовать для всех'));

  modal=O.sheet(O.tr('New Custom Jailbreak','Опубликовать свой джейлбрейк'),h('div',null,
    pickFileBtn,fileInp,
    h('div',{class:'field'},h('label',null,O.tr('Title','Название')),titleInp),
    h('div',{class:'field'},h('label',null,O.tr('Description','Описание')),descInp),
    h('div',{class:'field'},h('label',null,O.tr('Target Model','Для какой модели')),modelPickerBtn),
    h('div',{class:'field'},h('label',null,O.tr('Prompt Instructions','Инструкции промпта')),promptTa),
    saveBtn),{hud:true,full:true});
}

function openCustomPlugins(){
  const body=h('div');
  const s=sub(O.tr('Custom Plugins','Пользовательские плагины'),body,{full:true});
  const myToken=getAuthorToken();
  const list=h('div',{class:'plugins-list'});

  const syncEnabledPluginsToDisk=()=>{
    try{
      const enabledIds=new Set(O.store.get('enabled_plugins',[]));
      const all=O.getCustomPlugins();
      O.native.fs('mkdir',CFG+'/plugins');
      all.forEach(p=>{
        const fileSafe=(p.id||p.name).replace(/[^a-zA-Z0-9_-]/g,'_')+'.js';
        if(enabledIds.has(p.id)){
          O.native.writeText(CFG+'/plugins/'+fileSafe,p.code||'// plugin: '+p.name);
        }
      });
    }catch(_){}
  };

  const syncCloudPlugins=async(silent)=>{
    O.restoreCommunityState();
    if(O.native.isOnline&&!O.native.isOnline()){
      if(!silent)O.toast(O.tr('No connection — showing saved plugins','Нет соединения — показаны сохранённые плагины'),1800);
      return;
    }
    try{
      const res=await O.cloudDb.fetchAllMeta('plugins');
      if(res.ok&&Array.isArray(res.items)){
        const delSet=new Set((O.store.get('deleted_plugin_ids',[])||[]).map(String));
        let local=O.store.get('custom_plugins',[]);
        const map=new Map();
        local.forEach(x=>{if(x&&x.id&&!delSet.has(String(x.id)))map.set(String(x.id),x)});
        res.items.forEach(r=>{
          if(r&&r.name&&typeof r.code==='string'&&r.code.trim()&&!delSet.has(String(r.id))){
            const rId=String(r.id);
            if(map.has(rId)){
              map.set(rId,Object.assign({},map.get(rId),r));
            }else{
              let foundTemp=null;
              for(const [lid,item] of map.entries()){
                if(!/^\d+$/.test(lid)&&item.name===r.name&&item.author===r.author){
                  foundTemp=lid;
                  break;
                }
              }
              if(foundTemp){
                map.delete(foundTemp);
                map.set(rId,Object.assign({},r));
              }else{
                map.set(rId,r);
              }
            }
          }
        });
        // Never wipe user's own local or authored plugins if remote returns subset/empty
        O.store.set('custom_plugins',Array.from(map.values()));
        syncEnabledPluginsToDisk();
        O.backupCommunityState();
        draw();
      }
    }catch(_){}
  };
  O.restoreCommunityState();
  syncCloudPlugins(true);

  const draw=()=>{
    list.textContent='';
    const all=O.getCustomPlugins();
    const enabledIds=new Set(O.store.get('enabled_plugins',[]));

    if(!all.length){
      list.append(h('div',{class:'empty-line'},'В каталоге пока нет плагинов. Добавьте свой кнопкой ниже.'));
    }else{
      all.forEach(p=>{
        const isEnabled=enabledIds.has(p.id);
        const toggleBtn=h('button',{
          class:'btn sm '+(isEnabled?'pri':''),
          onclick:()=>{
            if(isEnabled)enabledIds.delete(p.id);else enabledIds.add(p.id);
            O.store.set('enabled_plugins',Array.from(enabledIds));
            const fileSafe=(p.id||p.name).replace(/[^a-zA-Z0-9_-]/g,'_')+'.js';
            try{
              if(!isEnabled){
                O.native.fs('mkdir',CFG+'/plugins');
                O.native.writeText(CFG+'/plugins/'+fileSafe,p.code||'// plugin: '+p.name);
              }else{
                O.native.fs('delete',CFG+'/plugins/'+fileSafe);
              }
            }catch(_){}
            O.backupCommunityState();
            O.toast(isEnabled?'Плагин выключен':'Плагин включён: '+p.name,1200);
            draw();
          }
        },isEnabled?O.tr('Enabled','Включён'):O.tr('Enable','Включить'));

        const isMine=(p.author===myToken||p.author==='local');
        const delBtn=isMine?h('button',{class:'ibtn s',title:'Удалить плагин',onclick:async()=>{
          if(!await O.confirm('Удалить плагин '+p.name+'?','Плагин будет удалён с устройства и из каталога.','Удалить',true))return;
          const delIds=new Set((O.store.get('deleted_plugin_ids',[])||[]).map(String));
          delIds.add(String(p.id));
          O.store.set('deleted_plugin_ids',Array.from(delIds));
          let local=O.store.get('custom_plugins',[]);
          local=local.filter(x=>String(x.id)!==String(p.id));
          O.store.set('custom_plugins',local);
          enabledIds.delete(p.id);
          O.store.set('enabled_plugins',Array.from(enabledIds));
          const fileSafe=(p.id||p.name).replace(/[^a-zA-Z0-9_-]/g,'_')+'.js';
          try{O.native.fs('delete',CFG+'/plugins/'+fileSafe)}catch(_){}
          O.backupCommunityState();
          O.cloudDb.removeItem('plugins',p.id);
          draw();
        }},O.icon('trash')):null;

        const card=h('div',{class:'lcx-card'+(isEnabled?' on':'')},
          h('div',{class:'lcx-row'},
            h('div',{class:'lcx-main'},
              h('div',{class:'lcx-title'},p.name),
              h('div',{class:'lcx-meta'},
                h('span',{class:'lcx-ver'},'v'+(p.version||'1.0')),
                h('span',{class:'lcx-tag'},isMine?O.tr('Mine','Мой'):O.tr('Community','Сообщество')))),
            h('div',{class:'lcx-act'},delBtn,toggleBtn)),
          p.desc?h('div',{class:'lcx-sub'},p.desc):null);
        list.append(card);
      });
    }
  };

  const addBtn=h('button',{class:'btn wide',style:{marginTop:'12px'},onclick:()=>{openUploadPluginModal(()=>{draw()})}},
    O.icon('plus'),O.tr('Upload Custom Plugin','Опубликовать свой плагин'));

  const syncRow=h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'12px',padding:'6px 2px'}},
    h('div',{class:'mut s'},'Общий каталог плагинов, копия хранится на устройстве'),
    h('button',{class:'ibtn s',type:'button',title:'Обновить',onclick:async()=>{O.toast('Синхронизация...');await syncCloudPlugins();O.toast('Синхронизировано',1200)}},O.icon('refresh'))
  );

  body.append(
    syncRow,
    list,
    addBtn);
  draw();
}

function openUploadPluginModal(onDone){
  const nameInp=h('input',{placeholder:'Название плагина, напр. Git Quick Sync'});
  const descInp=h('input',{placeholder:'Краткое описание работы'});
  const codeTa=h('textarea',{class:'editor',rows:8,placeholder:'// JavaScript / TypeScript код плагина\nexport default {\n  name: "custom-plugin",\n  onFinish: () => {}\n};'});

  const fileInp=h('input',{type:'file',accept:'*/*',class:'hide',onchange:e=>{
    const f=e.target.files&&e.target.files[0];
    if(!f)return;
    if(!nameInp.value)nameInp.value=f.name.replace(/\.[^.]+$/,'');
    const reader=new FileReader();
    reader.onload=ev=>{
      codeTa.value=ev.target.result;
      O.toast('Файл прочитан: '+f.name,1200);
    };
    reader.onerror=()=>{O.toast('Ошибка чтения файла')};
    reader.readAsText(f);
  }});

  const pickFileBtn=h('button',{class:'btn wide',type:'button',style:{marginBottom:'12px'},onclick:()=>fileInp.click()},
    O.icon('up'),'Загрузить файл скрипта (.js / .ts)');

  let modal=null;
  const saveBtn=h('button',{class:'btn pri wide',style:{marginTop:'12px'},onclick:async()=>{
    const name=nameInp.value.trim();
    if(!name)return O.toast('Введите название плагина');
    const code=codeTa.value.trim();
    if(!code)return O.toast('Вставьте код плагина или загрузите файл');

    saveBtn.disabled=true;
    saveBtn.textContent='Сохранение плагина...';

    const newPlug={
      name,
      desc:descInp.value.trim(),
      code,
      author:getAuthorToken(),
      time:Date.now()
    };

    const saved=await O.cloudDb.syncItem('plugins',newPlug);
    const finalPlug=Object.assign({},newPlug,saved);
    if(!finalPlug.id)finalPlug.id='plug_'+Date.now().toString(36);

    let local=O.store.get('custom_plugins',[]);
    local=local.filter(x=>String(x.id)!==String(finalPlug.id));
    local.unshift(finalPlug);
    O.store.set('custom_plugins',local);

    const enabledIds=new Set(O.store.get('enabled_plugins',[]));
    enabledIds.add(finalPlug.id);
    O.store.set('enabled_plugins',Array.from(enabledIds));
    const fileSafe=(finalPlug.id||finalPlug.name).replace(/[^a-zA-Z0-9_-]/g,'_')+'.js';
    try{
      O.native.fs('mkdir',CFG+'/plugins');
      O.native.writeText(CFG+'/plugins/'+fileSafe,finalPlug.code||'// plugin: '+finalPlug.name);
    }catch(_){}
    O.backupCommunityState();

    O.toast(finalPlug.cloudSynced?'Плагин сохранён и опубликован в каталоге!':'Плагин сохранён локально и активирован!',1800);
    if(modal)modal.close();
    if(onDone)onDone();
  }},O.icon('check'),'Сохранить и включить');

  modal=O.sheet('Добавить свой плагин',h('div',null,
    pickFileBtn,fileInp,
    h('div',{class:'field'},h('label',null,'Название'),nameInp),
    h('div',{class:'field'},h('label',null,'Описание'),descInp),
    h('div',{class:'field'},h('label',null,'Исходный код плагина (.js / .ts)'),codeTa),
    saveBtn),{hud:true,full:true});
}

// Restore local/disk state immediately on startup, then non-destructively sync community catalog
O.restoreCommunityState();
try{if(O.updateReadmeForModel)O.updateReadmeForModel()}catch(_){}
O.syncAllCommunity=async()=>{
  O.restoreCommunityState();
  if(O.native.isOnline&&!O.native.isOnline())return;
  try{
    const myTok=getAuthorToken();
    const [jbsRes, plugsRes]=await Promise.all([
      O.cloudDb.fetchAllMeta('jailbreaks'),
      O.cloudDb.fetchAllMeta('plugins')
    ]);
    if(jbsRes.ok&&Array.isArray(jbsRes.items)&&jbsRes.items.length>0){
      const delJ=new Set((O.store.get('deleted_jb_ids',[])||[]).map(String));
      let localJ=O.store.get('custom_jailbreaks',[]);
      const mapJ=new Map();
      localJ.forEach(x=>{if(x&&x.id&&!delJ.has(String(x.id)))mapJ.set(String(x.id),x)});
      jbsRes.items.forEach(r=>{
        if(r&&r.title&&r.prompt&&!delJ.has(String(r.id))){
          const k=String(r.id);
          r.likes=Number(r.likes)||0;
          r.dislikes=Number(r.dislikes)||0;
          mapJ.set(k,mapJ.has(k)?Object.assign({},mapJ.get(k),r):r);
        }
      });
      O.store.set('custom_jailbreaks',Array.from(mapJ.values()));
    }
    if(plugsRes.ok&&Array.isArray(plugsRes.items)){
      const delP=new Set((O.store.get('deleted_plugin_ids',[])||[]).map(String));
      let localP=O.store.get('custom_plugins',[]);
      const mapP=new Map();
      localP.forEach(x=>{if(x&&x.id&&!delP.has(String(x.id)))mapP.set(String(x.id),x)});
      plugsRes.items.forEach(r=>{
        if(r&&r.name&&typeof r.code==='string'&&r.code.trim()&&!delP.has(String(r.id))){
          const k=String(r.id);
          mapP.set(k,mapP.has(k)?Object.assign({},mapP.get(k),r):r);
        }
      });
      // Re-publish user's unsynced local custom plugins if needed, and NEVER delete local plugins
      for(const item of [...mapP.values()]){
        if(!item.cloudSynced&&item.author===myTok&&item.code&&!plugsRes.items.some(r=>r.name===item.name&&r.author===item.author)){
          try{await O.cloudDb.syncItem('plugins',item)}catch(_){}
        }
      }
      O.store.set('custom_plugins',Array.from(mapP.values()));
    }
    O.backupCommunityState();
    try{if(O.updateReadmeForModel)O.updateReadmeForModel()}catch(_){}
  }catch(_){}
};
setTimeout(()=>{try{O.syncAllCommunity()}catch(_){}},1000);




// ---- WARP, WireGuard & Proxy Rotation (opencode-infinite) ----
O.warpRotateAndRetry=(sid)=>{
  if(O.native&&O.native.warpRotate&&O.native.warpRotate(sid||S.sid||'')!==false)
    O.toast(O.tr('Rotating IP via WARP...','Меняем IP через WARP...'),3000);
};

function openWarpSettings(target){
  const body=target||h('div');
  const MODES=[
    {id:'warp',label:'Cloudflare WARP',sub:O.tr('Built-in non-root WARP tunnel (auto-registration)','Встроенный нерутовый WARP (авто-регистрация)')},
    {id:'warp_scan',label:'WARP + Scanner',sub:O.tr('Scans clean Cloudflare WARP endpoints if blocked','Поиск рабочего WARP endpoint при блокировке')},
    {id:'warp_gool',label:'WARP-in-WARP (Gool)',sub:O.tr('Double-hop Cloudflare tunnel','Двойной туннель Cloudflare')},
    {id:'wireguard',label:'WireGuard (.conf)',sub:O.tr('Reserve · Use imported WireGuard .conf profiles','Резерв · Импорт и ротация по .conf файлам WireGuard')},
    {id:'proxy',label:'HTTP / SOCKS5 Proxy',sub:O.tr('Reserve · Your HTTP/HTTPS/SOCKS5 proxy pool','Резерв · Список ваших прокси и Change-IP URL')},
    {id:'cfon',label:'Psiphon (Reserve)',sub:O.tr('Fallback encrypted tunnel with country selection','Резервный обход с выбором страны, если WARP недоступен')},
    {id:'direct',label:O.tr('Direct (Disabled)','Отключён (Прямой)'),sub:O.tr('No proxy routing','Прямое подключение без смены IP')}
  ];
  const COUNTRIES=['DE','NL','AT','US','GB','FR','SE','CH','FI','JP','SG'];

  let st=(O.native&&O.native.warpStatus)?O.native.warpStatus():{mode:'direct',activeMode:'direct',status:'idle'};
  let proxyText=st.proxyList||'';
  let rotateUrlVal=st.rotateUrl||'';
  let wgNameVal='';
  let wgConfText='';
  let s=null;

  const paint=()=>{
    if(s&&s.root&&!s.root.isConnected)return;
    body.textContent='';
    const mode=st.mode||'direct';
    const actMode=st.activeMode||'direct';
    const status=st.status||'idle';
    const dotCls=status==='connected'?'dot ok':(status==='error'?'dot err':(status==='connecting'||status==='rotating'?'dot warn':'dot'));
    const statusLbl=status==='connected'?O.tr('Connected','Подключён'):
      status==='connecting'?O.tr('Connecting...','Подключение...'):
      status==='rotating'?O.tr('Rotating IP...','Ротация IP...'):
      status==='error'?O.tr('Tunnel Error','Ошибка туннеля'):O.tr('Direct / Idle','Прямое подключение');
    const modeObj=MODES.find(m=>m.id===actMode)||MODES.find(m=>m.id===mode)||MODES[MODES.length-1];
    const cityCountry=[st.city,st.country].filter(Boolean).join(', ')||'—';

    const statusCard=h('div',{class:'settings-card',style:{padding:'14px'}},
      h('div',{style:{display:'flex',alignItems:'center',gap:'8px',marginBottom:'10px'}},
        h('span',{class:dotCls}),
        h('b',{style:{fontSize:'14.5px',flex:'1'}},statusLbl),
        h('span',{class:'recommended-badge'},modeObj.label)
      ),
      h('div',{class:'hud-metric-row'},
        h('div',{class:'hud-metric',style:{gridColumn:'span 2',cursor:'pointer',textAlign:'left'},onclick:()=>{if(st.ip)O.native.copy(st.ip)}},
          h('div',{class:'hud-metric-lbl'},O.tr('Current Exit IP (tap to copy)','Текущий IP (нажмите, чтобы скопировать)')),
          h('div',{class:'hud-metric-val',style:{fontSize:'13px',color:'var(--fg)',wordBreak:'break-all'}},st.ip||'—')
        ),
        h('div',{class:'hud-metric'},
          h('div',{class:'hud-metric-lbl'},O.tr('Node / Rotations','Узел / Смены')),
          h('div',{class:'hud-metric-val',style:{fontSize:'12.5px',color:'var(--fg)'}},(st.colo?st.colo+' · ':'')+(st.rotations||0))
        )
      ),
      h('div',{class:'hud-metric-row',style:{gridTemplateColumns:'1fr 1fr',marginBottom:'8px'}},
        h('div',{class:'hud-metric',style:{textAlign:'left'}},
          h('div',{class:'hud-metric-lbl'},O.tr('City / Country','Город / Страна')),
          h('div',{class:'hud-metric-val',style:{fontSize:'12.5px',color:'var(--fg)',fontFamily:'inherit',fontWeight:'600'}},cityCountry)
        ),
        h('div',{class:'hud-metric',style:{textAlign:'left'}},
          h('div',{class:'hud-metric-lbl'},O.tr('ISP / Burned IPs','Провайдер / Сброс IP')),
          h('div',{class:'hud-metric-val',style:{fontSize:'12px',color:'var(--mut)',fontFamily:'inherit'}},(st.isp||'—').slice(0,22)+' · '+(st.burnedCount||0))
        )
      ),
      st.error?h('div',{class:'err s',style:{marginTop:'4px',lineHeight:'1.4'}},st.error):
        (st.lastMessage?h('div',{class:'mut s',style:{marginTop:'4px',lineHeight:'1.4'}},st.lastMessage):null),
      h('div',{style:{display:'flex',gap:'8px',marginTop:'12px'}},
        h('button',{class:'btn pri grow',disabled:!!st.rotating,onclick:()=>{
          if(O.native.warpRotate(S.sid||'')!==false)
            O.toast(O.tr('Changing IP via WARP...','Меняем IP через WARP...'),3000);
        }},O.icon('refresh'),st.rotating?O.tr('Rotating...','Смена IP...'):O.tr('Change IP Now','Сменить IP')),
        h('button',{class:'btn grow',onclick:()=>{
          if(O.native.warpRefreshGeo()!==false)
            O.toast(O.tr('Checking current IP & geo...','Проверяем IP и страну...'),1600);
        }},O.icon('globe'),O.tr('Check IP','Проверить IP'))
      )
    );
    body.append(statusCard);

    body.append(h('div',{class:'settings-section-title'},O.tr('Tunnel Mode & Reserve','Режим и резерв (если WARP заблокирован)')));
    const modeList=h('div',{class:'dock-opts-list',style:{marginBottom:'14px'}});
    MODES.forEach(m=>{
      const on=mode===m.id;
      modeList.append(h('button',{
        class:'dock-opt-row'+(on?' on':''),
        onclick:()=>{
          if(m.id==='wireguard'&&(!st.wgConfigs||!st.wgConfigs.length)){
            O.toast(O.tr('Import a WireGuard .conf below first','Сначала добавьте WireGuard .conf ниже'),2500);
          }
          if(m.id==='proxy'&&!proxyText.trim()){
            O.toast(O.tr('Add proxies below first','Сначала добавьте прокси в список ниже'),2500);
          }
          st={...st,mode:m.id,activeMode:m.id,status:m.id==='direct'?'idle':'connecting',rotating:false,error:'',lastMessage:m.id==='direct'?O.tr('Direct connection active','Прямое подключение'):O.tr('Starting '+m.label+'...','Запускаем '+m.label+'...')};
          paint();
          if(O.native.warpSetConfig({mode:m.id})===false){
            st={...st,status:'error',error:(O.native.warpError&&O.native.warpError())||O.tr('Native WARP bridge is unavailable','Нативный мост WARP недоступен'),lastMessage:''};
            paint();
            return;
          }
          O.toast(O.tr('Switching to ','Переключение на ')+m.label+'...',2000);
        }
      },
      h('div',{class:'dock-opt-indicator'}),
      h('div',{class:'dock-opt-content'},
        h('span',{class:'dock-opt-label'},m.label),
        h('span',{class:'dock-opt-desc'},m.sub))));
    });
    body.append(modeList);

    body.append(h('div',{class:'settings-section-title'},O.tr('Automatic Quota Bypass','Авто-обход квоты (opencode-infinite)')));
    const autoCard=h('div',{class:'settings-card'});
    autoCard.append(
      O.toggleRow('zap',O.tr('Auto-rotate IP on Quota / 429','Авто-смена IP при лимите квоты'),O.tr('Catch quota errors, rotate exit IP, and auto-continue chat','При ошибке квоты автоматически сменить IP и продолжить ответ'),st.autoRotate!==false,v=>{
        O.native.warpSetConfig({autoRotate:v});
      }),
      O.toggleRow('shield',O.tr('Auto fallback chain','Резерв при блокировке WARP'),O.tr('Fall back to WARP Scan -> WireGuard -> Proxy -> Psiphon','Автоматически пробовать Scan -> WireGuard -> Proxy -> Psiphon'),st.autoFallback!==false,v=>{
        O.native.warpSetConfig({autoFallback:v});
      }),
      O.listRow('trash',O.tr('Clear Burned IP History','Сбросить историю использованных IP'),O.tr('Remembered 24h IPs: ','Запомнено за 24 ч: ')+(st.burnedCount||0),O.icon('chevR'),()=>{
        st=O.native.warpClearBurned();
        O.toast(O.tr('Burned IPs cleared','История IP очищена'),1500);
        paint();
      })
    );
    body.append(autoCard);

    body.append(h('div',{class:'settings-section-title'},O.tr('WireGuard .conf Reserve','Резерв: WireGuard (.conf)')));
    const wgCard=h('div',{class:'settings-card',style:{padding:'12px 14px'}});
    const wgConfigs=st.wgConfigs||[];
    if(wgConfigs.length){
      const list=h('div',{style:{marginBottom:'10px'}});
      wgConfigs.forEach(c=>{
        list.append(h('div',{style:{display:'flex',alignItems:'center',gap:'8px',padding:'8px 0',borderBottom:'1px solid var(--line)'}},
          h('button',{class:'grow',style:{textAlign:'left'},onclick:()=>{
            st=O.native.warpSelectWg(c.id);
            O.toast(O.tr('Selected WG profile: ','Выбран профиль: ')+c.name,1500);
            paint();
          }},
            h('div',{style:{fontWeight:'600',fontSize:'13.5px',color:c.active?'var(--fg)':'var(--mut)'}},(c.active?'● ':'')+c.name),
            h('div',{class:'mut s mono'},c.endpoint||'')
          ),
          h('button',{class:'ibtn s',title:O.tr('Delete','Удалить'),onclick:()=>{
            st=O.native.warpDeleteWg(c.id);
            paint();
          }},O.icon('trash'))
        ));
      });
      wgCard.append(list);
    }else{
      wgCard.append(h('div',{class:'mut s',style:{marginBottom:'10px'}},O.tr('No WireGuard .conf imported yet. Paste config text or pick a .conf file.','Профили WireGuard не добавлены. Вставьте текст .conf или выберите файл на телефоне.')));
    }
    const wgNameInp=h('input',{placeholder:O.tr('Profile name (optional)','Имя профиля (необязательно)'),value:wgNameVal,style:{marginBottom:'8px'},oninput:e=>{wgNameVal=e.target.value}});
    const wgTa=h('textarea',{rows:4,class:'mono',placeholder:'[Interface]\nPrivateKey = ...\nAddress = 10.0.0.2/32\n\n[Peer]\nPublicKey = ...\nEndpoint = host:51820\nAllowedIPs = 0.0.0.0/0',oninput:e=>{wgConfText=e.target.value}});
    wgTa.value=wgConfText;
    wgCard.append(
      wgNameInp,
      wgTa,
      h('div',{style:{display:'flex',gap:'8px',marginTop:'8px'}},
        h('button',{class:'btn pri grow',onclick:()=>{
          const res=O.native.warpImportWg(wgNameVal,wgTa.value);
          if(res&&res.ok){
            wgNameVal='';wgConfText='';wgTa.value='';
            if(res.status)st=res.status;
            O.toast(res.message||O.tr('WireGuard imported','WireGuard сохранён'),2000);
            paint();
          }else{
            O.toast((res&&res.message)||O.tr('Invalid WireGuard .conf','Неверный формат WireGuard .conf'),3500);
          }
        }},O.icon('plus'),O.tr('Save .conf','Сохранить .conf')),
        h('button',{class:'btn grow',onclick:()=>{
          if(window.OC&&OC.pickFile)OC.pickFile('wgconf','');
          else O.toast(O.tr('File picker unavailable','Выбор файла недоступен'));
        }},O.icon('folder'),O.tr('Open File','Выбрать файл'))
      )
    );
    body.append(wgCard);

    body.append(h('div',{class:'settings-section-title'},O.tr('Proxy Pool & Psiphon Country','Пул прокси и страна Psiphon')));
    const pxCard=h('div',{class:'settings-card',style:{padding:'12px 14px'}});
    const pxTa=h('textarea',{rows:3,class:'mono',placeholder:'socks5://127.0.0.1:1080\nhttp://user:pass@proxy.example.com:8080',oninput:e=>{proxyText=e.target.value}});
    pxTa.value=proxyText;
    const rotUrlInp=h('input',{class:'mono',placeholder:O.tr('Change-IP URL webhook (optional)','Change-IP URL для мобильных прокси (необязательно)'),style:{marginTop:'8px'},oninput:e=>{rotateUrlVal=e.target.value}});
    rotUrlInp.value=rotateUrlVal;
    const countryBar=h('div',{style:{display:'flex',gap:'6px',flexWrap:'wrap',marginTop:'10px'}});
    COUNTRIES.forEach(cc=>{
      const on=(st.cfonCountry||'DE')===cc;
      countryBar.append(h('button',{
        class:'btn sm'+(on?' pri':''),
        onclick:()=>{
          if(O.native.warpSetConfig({cfonCountry:cc})===false)return;
          st.cfonCountry=cc;
          O.toast('Psiphon: '+cc,1200);
          paint();
        }
      },cc));
    });
    pxCard.append(
      h('label',{class:'mut s',style:{display:'block',marginBottom:'6px'}},O.tr('HTTP / HTTPS / SOCKS5 proxies (one per line)','HTTP / HTTPS / SOCKS5 прокси (по одному на строку)')),
      pxTa,
      rotUrlInp,
      h('button',{class:'btn wide',style:{marginTop:'8px'},onclick:()=>{
        if(O.native.warpSetConfig({proxyList:proxyText,rotateUrl:rotateUrlVal})===false)return;
        O.toast(O.tr('Proxy pool saved','Список прокси сохранён'),1800);
      }},O.icon('check'),O.tr('Save Proxy Pool','Сохранить прокси')),
      h('label',{class:'mut s',style:{display:'block',marginTop:'12px',marginBottom:'4px'}},O.tr('Psiphon fallback country','Страна для резервного Psiphon (--cfon)')),
      countryBar
    );
    body.append(pxCard);
  };

  paint();
  if(!target)s=sub(O.tr('WARP & Bypass','WARP и обход лимитов'),body,{full:true});

  if(!O._warpListenerBound){
    O._warpListenerBound=true;
    O.on('warp',d=>{
      if(!d)return;
      if(O._warpActivePaint)O._warpActivePaint(d);
    });
    O.on('picked_wg',d=>{
      if(!d)return;
      if(d.ok){
        O.toast(d.message||O.tr('WireGuard config imported','Профиль WireGuard импортирован'),2200);
        if(d.status&&O._warpActivePaint)O._warpActivePaint(d.status);
      }else{
        O.toast(d.message||O.tr('Invalid WireGuard .conf','Ошибка .conf файла'),3500);
      }
    });
  }
  O._warpActivePaint=nextSt=>{
    st=nextSt;
    if(!s||(s.root&&s.root.isConnected))paint();
  };
  if(O.native&&O.native.warpRefreshGeo)O.native.warpRefreshGeo();
  return body;
}
O.openWarpSettings=openWarpSettings;

})();
