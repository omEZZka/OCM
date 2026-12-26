// Админка: 5 быстрых нажатий по карточке своего профиля открывают панель
// администратора. В панели: ник и аватар профиля, настройки голоса Лир,
// сервисные функции (лог сервера, ошибки) и выход из режима админа.
// Флаг администратора хранится локально (localStorage, ключ ocm.admin).
(function(){
const O=window.OCM,h=O.h;
let taps=0,lastTap=0;

// Жест: 5 нажатий в пределах 2.5 с на элементе профиля.
O.attachAdminGesture=(el)=>{
  el.classList.add('profile-row');
  el.addEventListener('pointerdown',e=>{
    const now=Date.now();
    if(now-lastTap>2500)taps=0;
    lastTap=now;
    taps++;
    if(taps>=5){
      taps=0;
      if(!O.isAdmin()){
        O.store.set('admin',true);
        if(O.bus&&O.bus.emit)O.bus.emit('profile');
        setTimeout(()=>O.openAdminPanel(),150);
      }else{
        O.openAdminPanel();
      }
    }
  });
};

function pickAvatar(){
  const file=h('input',{type:'file',accept:'image/*',class:'hide'});
  file.onchange=async()=>{
    const f=file.files&&file.files[0];if(!f)return;
    try{
      const p=O.store.get('profile',{})||{};
      p.avatar=await O.compressImage(f,256,0.85);
      O.store.set('profile',p);
      O.toast(O.tr('Avatar updated','Аватарка обновлена'),1800);
      O.bus&&O.bus.emit('profile');
    }catch(e){O.toast(O.tr('Could not read the image','Не удалось прочитать изображение'))}
  };
  file.click();
}

function editName(){
  const p=O.store.get('profile',{})||{};
  O.ask(O.tr('Nickname','Никнейм'),O.tr('Shown in the feed and drawer','Отображается в ленте и меню'),p.name||'',false).then(v=>{
    if(v==null)return;
    const name=v.trim();
    if(!name){O.toast(O.tr('Nickname cannot be empty','Никнейм не может быть пустым'));return}
    p.name=name;
    O.store.set('profile',p);
    O.toast(O.tr('Nickname updated','Никнейм обновлён'),1800);
    O.bus&&O.bus.emit('profile');
  });
}

const voices=[['irina','Ирина','Piper · офлайн · 60 МБ'],['edge','Светлана','Edge · текст отправляется в Microsoft'],['system','Системный','Голос Android']];
O.voiceName=()=>voices.find(v=>v[0]===O.store.get('voice','irina'))?.[1]||'Ирина';
O.openVoiceSettings=()=>{
  const choices=h('div',{class:'group-card'});
  const hint=h('p',{class:'mut s'});
  const draw=()=>choices.replaceChildren(...voices.map(([id,name,info])=>O.listRow('wave',name,info,
    O.store.get('voice','irina')===id?O.icon('check','ok'):null,()=>{
      OC.ttsSelect(id);O.store.set('voice',id);hint.textContent='';draw();
    })));
  draw();
  const test=()=>{
    const ready=JSON.parse(OC.ttsStatus()).ready;
    OC.ttsPrepare();
    if(ready)OC.ttsSpeak('Привет! Я Лири. С чего начнём?',O.store.get('ttsSpeed',1));
    else hint.textContent='Подготовка голоса…';
  };
  const progress=d=>{
    if(!choices.isConnected)return;
    hint.textContent=d.state==='downloading'?'Загрузка · '+d.pct+'%':d.state==='ready'?'Голос готов. Нажмите «Проверить».':d.message||'Подготовка голоса…';
  };
  const unsubscribe=O.on('tts_status',progress);
  const speed=O.store.get('ttsSpeed',1);
  const val=h('span',{class:'mut'},'×'+Number(speed).toFixed(2));
  const inp=h('input',{type:'range',min:'0.7',max:'1.5',step:'0.05',value:String(speed),style:{width:'100%'}});
  inp.oninput=()=>{val.textContent='×'+Number(inp.value).toFixed(2)};
  inp.onchange=()=>{O.store.set('ttsSpeed',Number(inp.value))};
  const card=h('div',{class:'settings-card'},
    choices,hint,
    h('div',{class:'settings-row',style:{flexDirection:'column',alignItems:'stretch',gap:'6px'}},
      h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center'}},
        h('b',null,O.tr('Speech rate','Скорость речи')),val),
      inp),
    h('div',{class:'settings-row'},
      h('div',{class:'settings-row-icon'},O.icon('play')),
      h('div',{class:'settings-row-text'},h('b',null,O.tr('Test','Проверить'))),
      h('button',{class:'btn sm',onclick:test},O.icon('play'))));
  O.sheet(O.tr('Voice','Голос'),card,{onClose:unsubscribe});
};

O.openServerLog=openServerLog;
function openServerLog(){
  let text='';
  try{text=(window.OC&&OC.readLog?OC.readLog():'')||''}catch(e){}
  O.sheet(O.tr('Server log','Лог сервера'),h('div',null,h('button',{class:'btn wide',onclick:()=>{try{OC.copy(text)}catch(e){navigator.clipboard&&navigator.clipboard.writeText(text)}O.toast(O.tr('Copied','Скопировано'))}},O.icon('copy'),O.tr('Copy the log','Скопировать лог')),h('pre',{class:'mono',style:{fontSize:'11px',whiteSpace:'pre-wrap',userSelect:'text',WebkitUserSelect:'text',maxHeight:'60vh',overflow:'auto'}},text||'—')));
}

function openErrLog(){
  const rep=(O.errLog&&O.errLog.length)?O.errReport():'—';
  O.sheet(O.tr('App errors','Ошибки приложения'),h('pre',{class:'mono',style:{fontSize:'11px',whiteSpace:'pre-wrap',userSelect:'text',WebkitUserSelect:'text',maxHeight:'60vh',overflow:'auto'}},rep));
}

O.openAdminPanel=()=>{
  const p=O.store.get('profile',{})||{};
  const prof=O.profile();
  const ava=h('span',{class:'ava-circle lg'});
  if(prof.avatar)ava.append(h('img',{src:prof.avatar,alt:'',style:{width:'100%',height:'100%',objectFit:'cover'}}));
  else ava.append(O.icon('user'));

  const card=h('div',{class:'settings-card'},
    h('div',{class:'settings-row profile-row'},
      ava,
      h('div',{class:'settings-row-text'},
        h('b',null,prof.name),
        h('span',null,O.tr('Administrator profile','Профиль администратора')),
        h('span',{class:'admin-badge'},O.icon('shield'),O.tr('Admin','Админ')))),
    O.listRow('pen',O.tr('Change nickname','Сменить никнейм'),p.name||O.tr('Not set','Не задан'),O.icon('chevR'),editName),
    O.listRow('image',O.tr('Change avatar','Сменить аватарку'),O.tr('Photo from the gallery, compressed','Фото из галереи, сжимается автоматически'),O.icon('chevR'),pickAvatar));

  const nc=O.newsCfg?O.newsCfg.get():{url:'',token:''};
  const cloudUrl=h('input',{type:'url',placeholder:'https://liry-news.<аккаунт>.workers.dev',value:nc.url||'',autocomplete:'off',spellcheck:'false'});
  const cloudTok=h('input',{type:'password',placeholder:O.tr('Admin token','Токен администратора'),value:nc.token||'',autocomplete:'off'});
  const cloudCard=h('div',{class:'settings-card',style:{padding:'14px 16px',display:'flex',flexDirection:'column',gap:'10px'}},
    h('b',null,O.tr('Feed on Cloudflare','Лента на Cloudflare')),
    h('span',{class:'mut s'},O.tr('Posts become visible to everyone. Worker code: cloudflare/news-worker.js','Посты увидят все пользователи. Код воркера: cloudflare/news-worker.js')),
    cloudUrl,cloudTok,
    h('button',{class:'btn pri',onclick:()=>{O.newsCfg.set({url:cloudUrl.value.trim(),token:cloudTok.value.trim()});O.toast(O.tr('Saved','Сохранено'),1500)}},O.tr('Save','Сохранить')));
  const voiceCard=h('div',{class:'settings-card'},
    O.listRow('wave',O.tr('Voice of Lira','Голос Лири'),O.tr('Voice, rate, test','Голос, скорость, проверка'),O.icon('chevR'),()=>O.openVoiceSettings()));

  const sysCard=h('div',{class:'settings-card'},
    O.listRow('refresh',O.tr('Restart the server','Перезапустить сервер'),O.tr('If the agent stopped responding','Если агент перестал отвечать'),null,()=>{try{OC.restartServer();O.toast(O.tr('Restarting…','Перезапускаю…'),2000)}catch(e){}}),
    O.listRow('doc',O.tr('Server log','Лог сервера'),O.tr('For troubleshooting','Для разбора проблем'),O.icon('chevR'),openServerLog),
    O.listRow('bug',O.tr('App errors','Ошибки приложения'),O.tr('Copy or review the report','Посмотреть отчёт'),O.icon('chevR'),openErrLog),
    O.listRow('out',O.tr('Leave admin mode','Выйти из режима администратора'),O.tr('The plus sign in the feed will hide','Плюс в ленте снова скроется'),null,()=>{
      O.confirm(O.tr('Leave admin mode?','Выйти из режима администратора?'),O.tr('The plus sign in the feed will hide.','Плюс в ленте скроется.'),O.tr('Leave','Выйти'),true).then(ok=>{
        if(ok){O.store.set('admin',false);s.close();O.toast(O.tr('Admin mode disabled','Режим администратора выключен'),2000)}
      })}));

  const title=h('div',{class:'admin-sheet-title'},O.icon('shield'),O.tr('Admin panel','Админ-панель'));
  const s=O.sheet(title,h('div',null,
    h('div',{class:'admin-hint'},O.tr('Posts in the feed are published from the plus sign on the Feed tab.','Публикации в ленте создаются через плюсик на вкладке «Лента».')),
    card,cloudCard,voiceCard,sysCard),{full:false});
};
})();
