(function(){
const O=window.OCM,h=O.h,S=O.S,api=O.api,bus=O.bus;
const search=(ph,fn)=>h('input',{placeholder:ph,oninput:e=>fn(e.target.value.toLowerCase()),style:{marginBottom:'8px'}});

// ---- sessions drawer ----
O.openSessions=()=>{
  const pinned=()=>O.store.get('pinnedSessions',[]);
  const list=h('div',{class:'lcd-list'});
  const q=h('input',{class:'lcd-q',type:'text',placeholder:O.tr('Search','Поиск'),autocomplete:'off',oninput:()=>draw()});
  const srch=h('label',{class:'lcd-srch'},O.icon('search'),q);
  const plus=h('button',{class:'lcd-plus','aria-label':O.tr('New chat','Новый чат'),onclick:async()=>{s.close();if(O.setTab)O.setTab('chat');try{await O.newSession()}catch(e){O.toast(e.message)}}},O.icon('plus'));
  // Профиль внизу меню; скрытый жест админа остаётся на этой карточке.
  const prof=O.profile?O.profile():{name:'Liry',avatar:''};
  const ava=h('span',{class:'lcd-ava'});
  const drawAva=()=>{ava.textContent='';const p2=O.profile?O.profile():null;
    const src=(p2&&p2.avatar)||(window.OCM_LIRY_ASSETS&&window.OCM_LIRY_ASSETS.poster)||'';
    ava.append(h('img',{src,alt:'',draggable:false}))};
  drawAva();
  const nameEl=h('b',null,prof.name||'Liry');
  const isDark=()=>O.effectiveTheme()==='opencode';
  const gear=h('button',{class:'lcd-theme','aria-label':O.tr('Theme','Тема'),title:O.tr('Light or dark theme','Светлая или тёмная тема'),onclick:e=>{
    e.stopPropagation();O.setThemeTemp(isDark()?'light':'opencode');paintTheme(true)}});
  const paintTheme=spin=>{gear.textContent='';const i=O.icon(isDark()?'sun':'moon');if(spin)i.classList.add('spin-in');gear.append(i)};
  paintTheme();
  const pc=h('div',{class:'lcd-prof profile-row'},ava,h('div',{class:'lcd-pt'},nameEl,h('span',null,O.tr('Profile','Профиль'))));
  if(O.attachAdminGesture)O.attachAdminGesture(pc);
  bus.on('profile',()=>{drawAva();const p2=O.profile&&O.profile();if(p2)nameEl.textContent=p2.name||'Liry'});
  let s;
  const item=(ic,label,fn,on)=>h('button',{class:'lcd-it'+(on?' on':''),onclick:()=>{s.close();fn()}},O.icon(ic),h('span',{class:'lcd-t'},label));
  const tabIt=(id,ic,label)=>item(ic,label,()=>O.setTab&&O.setTab(id));
  const scroll=h('div',{class:'lcd-scroll'},
    h('div',{class:'lcd-brand'},'Liry'),
    O.openMemory?item('memory',O.tr('Memory','Память'),()=>O.openMemory()):null,
    O.openArcade?item('play',O.tr('Mini games','Мини игры'),()=>O.openArcade()):null,
    h('button',{class:'lcd-it lcd-pj',onclick:()=>{s.close();O.openProjects()}},O.icon('folder'),h('span',{class:'lcd-t'},O.tr('Projects','Проекты'))),
    item('gear',O.tr('Settings','Настройки'),()=>O.openSettings()),
    item('plug',O.tr('Connectors','Коннекторы'),()=>O.openConnectors&&O.openConnectors()),
    item('folder',O.tr('Files','Файлы'),()=>O.setTab&&O.setTab('files')),
    item('terminal',O.tr('Terminal','Терминал'),()=>O.setTab&&O.setTab('term')),
    h('div',{class:'lcd-sep'}),
    h('div',{class:'lcd-h'},O.tr('Sessions','Сессии')),
    list);
  const foot=h('div',{class:'lcd-foot'},gear,srch,plus);
  const app=O.$('#app');
  s=O.sheet('',h('div',{class:'lcd'},scroll,pc,foot),{drawer:true,bare:true,onClose:()=>app.classList.remove('pushed')});
  // чат отъезжает вправо, пока меню открыто
  app.classList.add('pushed');
  const watch=new MutationObserver(()=>{if(!s.root.isConnected){app.classList.remove('pushed');watch.disconnect()}});
  watch.observe(s.root.parentNode||document.body,{childList:true});
  const busyCheck=id=>O.isSessionBusy?O.isSessionBusy(id):!!(S.status[id]&&S.status[id].type!=='idle');
  const unreadCheck=id=>O.hasUnreadMessages?O.hasUnreadMessages(id):Number((S.unread&&S.unread[id])||0);
  const dayKey=t=>{const d=new Date(t),n=new Date(),a=new Date(n.getFullYear(),n.getMonth(),n.getDate()).getTime(),b=new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime(),diff=Math.round((a-b)/864e5);return diff<=0?0:diff===1?1:2};
  const GROUPS=[O.tr('TODAY','СЕГОДНЯ'),O.tr('YESTERDAY','ВЧЕРА'),O.tr('EARLIER','РАНЬШЕ')];
  function draw(){
    list.textContent='';
    const f=q.value.trim().toLowerCase();
     const pins=pinned();
    const items=(S.sessions||[]).filter(x=>O.sessionTitle(x).toLowerCase().includes(f)).sort((a,b)=>Number(pins.includes(b.id))-Number(pins.includes(a.id))||(b.time&&b.time.updated||0)-(a.time&&a.time.updated||0));
    if(!items.length){list.append(h('div',{class:'lcd-empty'},O.tr('Nothing found','Ничего не найдено')));return}
    let last=-1,k=0;
    items.forEach(x=>{
       const g=dayKey(x.time&&x.time.updated||Date.now()),isPinned=pins.includes(x.id);
       if(!isPinned&&g!==last){last=g;list.append(h('div',{class:'lcd-dl'},GROUPS[g]))}
       if(isPinned&&last!==-2){last=-2;list.append(h('div',{class:'lcd-dl'},O.tr('PINNED','ЗАКРЕПЛЁННЫЕ')))}
       if(!isPinned)last=g;
      const cur=x.id===S.sid,busy=busyCheck(x.id),unread=unreadCheck(x.id);
      const row=h('button',{class:'lcd-it'+(cur?' on':''),style:{'--k':Math.min(k++,12)}},
        busy?h('span',{class:'spin sess-spin'}):O.icon('chat'),
         h('span',{class:'lcd-t'},O.sessionTitle(x)),
         isPinned?O.icon('pin','pinned'):null,
        unread>0&&!busy?h('i',{class:'lcd-unread',title:O.tr('New reply','Новый ответ')}):null);
      let timer=0,long=false;
      const start=()=>{long=false;timer=setTimeout(()=>{long=true;if(navigator.vibrate)try{navigator.vibrate(12)}catch(e){}sessActions(x)},480)};
      const stop=()=>clearTimeout(timer);
      row.addEventListener('pointerdown',start);row.addEventListener('pointerup',stop);row.addEventListener('pointerleave',stop);row.addEventListener('pointercancel',stop);
      row.addEventListener('contextmenu',e=>{e.preventDefault();stop();sessActions(x)});
      row.onclick=()=>{if(long){long=false;return}s.close();if(O.setTab)O.setTab('chat');O.openSession(x.id)};
      list.append(row);
    });
  }
  draw();
  if(!S.offline&&O.api){
    O.api('GET','/session/status').then(st=>{if(st&&typeof st==='object'){S.status={};for(const k in st)S.status[k]=st[k];if(s.root.isConnected)draw()}}).catch(()=>{});
  }
  const redraw=()=>{if(s.root.isConnected)draw()};
  bus.on('sessions',redraw);bus.on('status',redraw);bus.on('open',redraw);
};
O.openLeftMenu=O.openSessions;
function sessActions(x){O.actions(O.sessionTitle(x),[
  {label:(O.store.get('pinnedSessions',[]).includes(x.id)?O.tr('Unpin session','Открепить сессию'):O.tr('Pin session','Закрепить сессию')),icon:'pin',fn:()=>{const a=O.store.get('pinnedSessions',[]),n=a.includes(x.id)?a.filter(id=>id!==x.id):[x.id,...a];O.store.set('pinnedSessions',n);bus.emit('sessions')}},
  {label:O.tr('Rename','Переименовать'),icon:'edit',fn:async()=>{const v=await O.ask(O.tr('Rename session','Переименование сессии'),null,O.sessionTitle(x));if(v)try{await api('PATCH','/session/'+x.id,{title:v})}catch(e){O.toast(e.message)}}},
  {label:x.share?O.tr('Stop sharing','Отключить шаринг'):O.tr('Share','Поделиться'),icon:'share',fn:async()=>{try{if(x.share){await api('DELETE','/session/'+x.id+'/share')}else{const r=await api('POST','/session/'+x.id+'/share',{});if(r.share){O.native.copy(r.share.url);O.native.share(r.share.url)}}}catch(e){O.toast(e.message)}}},
  {label:O.tr('Fork','Форк'),icon:'branch',fn:async()=>{try{const r=await api('POST','/session/'+x.id+'/fork',{});await O.loadSessions();O.openSession(r.id)}catch(e){O.toast(e.message)}}},
  {label:O.tr('Delete','Удалить'),icon:'trash',danger:true,fn:async()=>{if(await O.confirm(O.tr('Delete session?','Удалить сессию?'),O.sessionTitle(x),O.tr('Delete','Удалить'),true))try{await api('DELETE','/session/'+x.id);S.sessions=S.sessions.filter(y=>y.id!==x.id);if(S.sid===x.id)O.openSession(S.sessions[0]&&S.sessions[0].id||null);bus.emit('sessions')}catch(e){O.toast(e.message)}}}])}

// ---- projects + folder browser ----
O.openProjects=()=>{
  const recent=O.store.get('recent',[]),seen=new Set(),rows=[];
  const pinned=O.store.get('pinnedFolders',[]);
  const add=(p,sub)=>{if(!p||seen.has(p))return;seen.add(p);const row=O.listRow(O.fileIcon(O.basename(p)||'/',true),O.basename(p)||'/',p,pinned.includes(p)?O.icon('pin','pinned'):p===S.dir?O.icon('check','ok'):null,()=>{s.close();O.setDir(p)});let timer=0,long=false;row.addEventListener('pointerdown',()=>{long=false;timer=setTimeout(()=>{long=true;const a=O.store.get('pinnedFolders',[]);O.actions(p,[{label:a.includes(p)?'Открепить папку':'Закрепить папку',icon:'pin',fn:()=>{O.store.set('pinnedFolders',a.includes(p)?a.filter(x=>x!==p):[p,...a]);s.close();O.openProjects()}}])},480)});['pointerup','pointercancel','pointerleave'].forEach(ev=>row.addEventListener(ev,()=>clearTimeout(timer)));row.addEventListener('click',e=>{if(long){e.preventDefault();e.stopImmediatePropagation();long=false}},true);rows.push(row)};
  pinned.forEach(p=>add(p));add(S.dir);recent.forEach(p=>add(p));(S.projects||[]).forEach(x=>add(x.worktree));add('/root');
  const s=O.sheet(O.tr('Projects','Проекты'),h('div',null,h('button',{class:'btn pri wide',onclick:()=>{s.close();O.browseDir(S.dir,p=>O.setDir(p))}},O.icon('folder'),O.tr('Open folder','Открыть папку')),h('div',{style:{height:'10px'}}),h('div',{class:'group-card'},rows)),{hud:true})};
O.browseDir=(start,cb)=>{let path=start||'/root';
  const crumbs=h('div',{class:'mono s mut',style:{wordBreak:'break-all',margin:'6px 2px'}}),list=h('div');
  const short=(l,p)=>h('button',{class:'chip',onclick:()=>{path=p;load()}},O.icon('folder'),h('span',null,l));
  const s=O.sheet(O.tr('Select folder','Выбор папки'),h('div',null,h('div',{style:{display:'flex',gap:'6px',overflowX:'auto'}},short('Home','/root'),short('SDCard','/sdcard'),short('Downloads','/sdcard/Download'),short('/','/')),crumbs,list),{full:true,
    actions:h('button',{class:'btn pri sm',onclick:()=>{s.close();cb(path)}},O.tr('Select','Выбрать'))});
  function load(){const r=O.native.ls(path);crumbs.textContent=path;list.textContent='';
    if(path!=='/')list.append(O.listRow('chevL','..',null,null,()=>{path=O.dirname(path);load()}));
    if(r.err||r.ok===false){list.append(h('div',{class:'err',style:{padding:'12px'}},r.err||'Не удаётся прочитать папку'));return}
    (r.items||[]).filter(x=>x.dir).forEach(x=>list.append(O.listRow(O.fileIcon(x.name,true),x.name,null,null,()=>{path=(path==='/'?'':path)+'/'+x.name;load()})));
    list.append(h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:async()=>{const n=await O.ask(O.tr('New folder','Новая папка'),O.tr('Name','Название'));if(!n)return;const rr=O.native.fs('mkdir',(path==='/'?'':path)+'/'+n);rr.ok?load():O.toast(rr.err||'Не удалось')}},O.icon('plus'),O.tr('New folder','Новая папка')))}
  load()};

// ---- models / agents (Screenshot 2 exact match) ----
O.openModels=()=>{
  let onlyFree=O.store.get('onlyFreeModels',false);
  let filterText='';
  const listEl=h('div');
  let providerFilter='';
  const providerBar=h('div',{class:'model-providers'});
  const q=search(O.tr('Search models...','Поиск моделей...'),v=>{filterText=v;draw()});

  const swRow=h('div',{class:'lc-choice'});
  const filters=()=>{
    swRow.replaceChildren(...[O.tr('All models','Все модели'),O.tr('Free','Бесплатные')].map((label,i)=>
      h('button',{'aria-pressed':String(onlyFree===!!i),onclick:()=>{
        onlyFree=!!i;O.store.set('onlyFreeModels',onlyFree);filters();draw()
      }},label)));
  };
  filters();
  const isPhoto=x=>O.imggen&&O.imggen.isLiryPhoto?O.imggen.isLiryPhoto(x):/(^|\/)liry-photo$/.test(x.mid||'');
  const brand=x=>{
    if(isPhoto(x)){const src=(window.OCM_LIRY_ASSETS&&window.OCM_LIRY_ASSETS.poster)||'';
      if(src)return h('span',{class:'model-ava'},h('img',{class:'model-photo',src,alt:'',draggable:false}))}
    return h('span',{class:'model-ava'},O.brandIcon(x.mid)||h('b',null,String(x.name||x.mid).trim().charAt(0).toUpperCase()))};

  let curEffort=O.store.get('effort','Default');
  const effortTxt=h('span',null,curEffort+' ›');
  const effortCard=h('button',{class:'detached-card',onclick:()=>{
    const levels=['Default','Low','Medium','High'];
    const idx=(levels.indexOf(curEffort)+1)%levels.length;
    curEffort=levels[idx];
    O.store.set('effort',curEffort);
    effortTxt.textContent=curEffort+' ›';
    O.toast(O.tr('Reasoning effort: ','Усилие рассуждений: ')+curEffort,1500);
  }},
    h('div',{class:'detached-card-left'},
      h('span',null,O.tr('Effort','Усилие')),
      h('span',{class:'recommended-badge'},O.tr('Recommended','Рекомендуется'))),
    h('div',{class:'detached-card-right'},effortTxt));

  const connectCard=h('button',{class:'detached-card',onclick:()=>{s.close();O.openConnect()}},
    h('div',{class:'detached-card-left'},
      O.icon('key'),
      h('span',{style:{marginLeft:'6px'}},O.tr('Connect more providers','Подключить провайдеров (API ключи)'))),
    h('div',{class:'detached-card-right'},'›'));

  const container=h('div',{class:'lc-models'},providerBar,swRow,q,listEl,h('div',{class:'mdl-opts'},effortCard,connectCard));
  const s=O.sheet(O.tr('Model','Модель'),container,{hud:true});
  s.box.classList.add('model-sheet');

  function draw(){
    listEl.textContent='';
    const all=O.allModels().filter(O.modelOnline);
    const providerPins=O.store.get('pinnedProviders',[]);
    const configured=O.readCfgObj().provider||{};
    const providerName=(id,name)=>O.provLabel?O.provLabel(id,name):name||id;
    const provs=[...new Map([
      ...(S.providers||[]).map(p=>[p.id,{id:p.id,name:providerName(p.id,p.name)}]),
      ...Object.entries(configured).map(([id,p])=>[id,{id,name:providerName(id,p?.name)}]),
      ...all.map(x=>[x.pid,{id:x.pid,name:x.pname||x.pid}])
    ]).values()].filter(p=>p.id!=='opencode-go').sort((a,b)=>Number(providerPins.includes(b.id))-Number(providerPins.includes(a.id))||a.name.localeCompare(b.name));
    if(providerFilter&&!provs.some(p=>p.id===providerFilter))providerFilter='';
     providerBar.replaceChildren(h('button',{class:'provider-chip'+(!providerFilter?' on':''),onclick:()=>{providerFilter='';draw()}},O.icon('cloud'),O.tr('All','Все')),...provs.map(p=>{let hold=0,long=false;const icon=O.brandIcon(p.id)||O.icon('cloud');const b=h('button',{class:'provider-chip'+(providerFilter===p.id?' on':''),oncontextmenu:e=>{e.preventDefault();providerActions(p)},onclick:()=>{if(long){long=false;return}providerFilter=providerFilter===p.id?'':p.id;draw()}},icon,h('span',null,p.name),providerPins.includes(p.id)?O.icon('pin','pinned'):null);b.addEventListener('pointerdown',()=>{long=false;hold=setTimeout(()=>{long=true;providerActions(p)},480)});['pointerup','pointercancel','pointerleave'].forEach(ev=>b.addEventListener(ev,()=>clearTimeout(hold)));return b}));
    if(providerFilter){const selected=provs.find(p=>p.id===providerFilter);if(selected)providerBar.append(h('button',{class:'provider-refresh',title:O.tr('Refresh models','Обновить модели'),onclick:()=>refreshProviderModels(selected)},O.icon('refresh'),O.tr('Refresh models','Обновить модели')))}
    let items=all.filter(x=>!providerFilter||x.pid===providerFilter);
    const modelPins=O.store.get('pinnedModels',[]);
    items.sort((a,b)=>Number(modelPins.includes(b.pid+'/'+b.mid))-Number(modelPins.includes(a.pid+'/'+a.mid)));
    if(onlyFree){
      items=items.filter(x=>O.isModelFree(x)||x.isCustom);
    }
    if(filterText){
      const f=filterText.toLowerCase();
      items=items.filter(x=>(x.name+' '+x.mid+' '+(x.pname||x.pid)).toLowerCase().includes(f));
    }

    if(!items.length){
      listEl.append(h('div',{class:'mut',style:{padding:'20px 16px',textAlign:'center'}},
        !all.length?O.tr('No models available. Refresh a provider or connect one.','Моделей пока нет. Обновите список провайдера или подключите нового.'):
        onlyFree
          ?O.tr('No free models found matching filter. Try All models.','Попробуйте выбрать «Все модели».')
          :O.tr('No models match filter.','Модели не найдены.')),
        !all.length?h('button',{class:'btn sm',onclick:()=>{s.close();O.openConnect()}},O.icon('key'),O.tr('Connect provider','Подключить провайдера')):null);
      return;
    }

    // первые 3 дня liry-photo предлагаем сверху с бейджем uncensored; отсчёт с первого показа
    let promo=null;
    const photo=all.find(isPhoto);
    if(photo){
      let startedAt=O.store.get('liryPhotoPromoAt',0);
      if(!startedAt){startedAt=Date.now();O.store.set('liryPhotoPromoAt',startedAt)}
      if(O.imggen&&O.imggen.promoActive(startedAt,Date.now()))promo=items.find(isPhoto)||null;
    }
    const activeKey=S.model?(S.model.providerID+'/'+S.model.modelID):'';
    items.sort((a,b)=>{
      const pinA=modelPins.includes(a.pid+'/'+a.mid),pinB=modelPins.includes(b.pid+'/'+b.mid);
      if(pinA!==pinB)return pinA?-1:1;
      if(promo&&(a===promo)!==(b===promo))return a===promo?-1:1;
      const aOn=(a.pid+'/'+a.mid)===activeKey;
      const bOn=(b.pid+'/'+b.mid)===activeKey;
      if(aOn!==bOn)return aOn?-1:1;
      if(Boolean(a.isCustom)!==Boolean(b.isCustom))return a.isCustom?-1:1;
      return (a.name||a.mid).localeCompare(b.name||b.mid);
    });

    const groupCard=h('div',{class:'group-card'});
    items.forEach(x=>{
      const isSel=activeKey===(x.pid+'/'+x.mid);
      const isFree=O.isModelFree(x);
      const isCust=Boolean(x.isCustom)||x.pid==='hyxem';
      const isPromo=!!promo&&x===promo;
      const badgeCls=isPromo?'badge-promo':isCust?'badge-custom':(isFree?'badge-free':'badge-paid');
      const badgeTxt=isPromo?'uncensored':isCust?'API':(isFree?'FREE':O.tr('Paid','Платная'));
      const badge=h('span',{class:'badge-model '+badgeCls},badgeTxt);

      const ctx=x.m&&x.m.limit&&x.m.limit.context,parts=[];
      parts.push(x.pname||x.pid);
      if(ctx)parts.push(O.fmtK(ctx)+' context');
      const m=x.m||{},caps=m.capabilities||{};
      const input=m.modalities?.input||m.modalities||caps.input;
      const hasVision=m.attachment===true||caps.attachment===true||caps.input?.image===true||Array.isArray(input)&&input.includes('image');
      const hasReasoning=m.reasoning===true||caps.reasoning===true;
      const capability=(icon,label)=>h('span',{class:'model-capability',title:label,'aria-label':label,role:'img'},O.icon(icon));
      if(!isFree&&!isCust&&x.m&&x.m.cost&&typeof x.m.cost.input==='number'&&x.m.cost.input>0){
        parts.push('$'+x.m.cost.input+'/1M');
      }
      const sub=isPromo?O.tr('Image generation','Генерация картинок')+' · '+(x.pname||x.pid):parts.join(' · ');

      const modelKey=x.pid+'/'+x.mid,pins=O.store.get('pinnedModels',[]),isPinned=pins.includes(modelKey);
      const row=h('button',{class:'model-row'+(isSel?' on':'')+(isCust?' model-row-custom':'')+(isPromo?' model-row-promo':''),oncontextmenu:e=>{e.preventDefault();modelActions(x)},onclick:()=>{
        if(x.pid==='hyxem'&&!O.hyxemHasKey()){s.close();O.hyxemAsk(x.name||x.mid,x.mid);return}
        O.setModel(x.pid,x.mid);
        s.close();
      }},
        brand(x),h('div',{class:'model-row-left'},
          h('div',{style:{display:'flex',alignItems:'center',gap:'6px',flexWrap:'wrap'}},
            h('span',{class:'model-row-title'},x.name||x.mid),
            badge,
            hasVision?capability('vision',O.tr('Vision: image input','Vision: распознавание изображений')):null,
            hasReasoning?capability('reasoning',O.tr('Reasoning: extended thinking','Reasoning: рассуждения')):null
          ),
          h('span',{class:'model-row-sub'},sub)
        ),
        isPinned?O.icon('pin','pinned'):isSel?O.icon('check','model-check'):null
      );
      let hold=0,long=false;
      row.addEventListener('pointerdown',()=>{long=false;hold=setTimeout(()=>{long=true;modelActions(x)},480)});
      ['pointerup','pointercancel','pointerleave'].forEach(ev=>row.addEventListener(ev,()=>clearTimeout(hold)));
      row.addEventListener('click',e=>{if(long){e.preventDefault();e.stopImmediatePropagation();long=false}},true);
      groupCard.append(row);
    });
    listEl.append(groupCard);
  }
   function modelActions(x){const key=x.pid+'/'+x.mid,a=O.store.get('pinnedModels',[]),custom=O.customProviderIds().has(x.pid),acts=[{label:a.includes(key)?'Открепить модель':'Закрепить модель',icon:'pin',fn:()=>{O.store.set('pinnedModels',a.includes(key)?a.filter(k=>k!==key):[key,...a]);draw()}}];if(custom)acts.push({label:'Удалить модель',icon:'trash',danger:true,fn:async()=>{if(!await O.confirm('Удалить модель?',x.name||x.mid,'Удалить',true))return;try{await O.removeCustomModel(x.pid,x.mid);if(S.model&&S.model.providerID===x.pid&&S.model.modelID===x.mid)S.model=null;O.toast('Модель удалена',1400);draw()}catch(e){O.toast(e.message,3000)}}});O.actions(x.name||x.mid,acts)}
   function providerActions(p){const a=O.store.get('pinnedProviders',[]),acts=[{label:a.includes(p.id)?'Убрать провайдера из закреплённых':'Закрепить провайдера',icon:'pin',fn:()=>{O.store.set('pinnedProviders',a.includes(p.id)?a.filter(k=>k!==p.id):[p.id,...a]);draw()}},{label:'Обновить модели',icon:'refresh',fn:()=>refreshProviderModels(p)}];if(O.customProviderIds().has(p.id)){acts.push({label:'Удалить провайдера',icon:'trash',danger:true,fn:async()=>{if(!await O.confirm('Удалить провайдера?',p.name,'Удалить',true))return;try{await O.removeProviderConfig(p.id);providerFilter='';O.toast('Провайдер удалён',1400);draw()}catch(e){O.toast(e.message,3000)}}})}O.actions(p.name,acts)}
   async function probeModels(def){
      const raw=def.options.baseURL.trim();
      if(!/^https?:\/\/[^/]/i.test(raw)||/[\\?#\s]/.test(raw))throw Error('Base URL');
      const endpoint=new URL(raw);
      if(endpoint.username||endpoint.password)throw Error('Base URL');
      const base=normalizeBaseUrl(endpoint.href,def.npm),key=def.options.apiKey;
      const hd={Accept:'application/json'};
      const anthropic=def.npm==='@ai-sdk/anthropic',google=def.npm==='@ai-sdk/google';
      if(anthropic)hd['anthropic-version']='2023-06-01';
      if(typeof key==='string'&&key&&!['sk-local','ollama'].includes(key)&&!key.startsWith('{')){
        if(anthropic)hd['x-api-key']=key;
        else if(google)hd['x-goog-api-key']=key;
        else hd.Authorization='Bearer '+key;
      }
      const urls=[base+'/models'];if(!/\/v\d|\/openai|\/api\/paas/i.test(endpoint.pathname))urls.push(base+'/v1/models');
      let empty=false,httpStatus=0;
      for(const url of urls){
        try{
          if(new URL(url).origin!==endpoint.origin)continue;
          // OkHttp strips Authorization on cross-origin redirects, not custom key headers.
          const strict=hd['x-api-key']||hd['x-goog-api-key']||!window.OC?.extHttp&&hd.Authorization;
          const r=strict?await fetch(url,{headers:hd,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000)}):
            await O.extFetch(url,{method:'GET',headers:hd,timeout:15000});
          if(!r.ok){httpStatus=r.status||0;continue}
          const j=strict?await r.json():r.data,arr=Array.isArray(j)?j:j?.data||j?.models;
          if(!Array.isArray(arr))continue;
          if(arr.length)return arr.map(m=>{
            const id=typeof m==='string'?m:m?.id||m?.model||m?.name;
            return [google&&typeof id==='string'?id.replace(/^models\//,''):id,m];
          });
          if(!arr.length)empty=true;
        }catch(_){} // Try the alternate endpoint; never show raw headers or response bodies.
      }
      if(empty)return [];
      throw Error(httpStatus===401||httpStatus===403?'Провайдер отклонил доступ. Проверьте API-ключ и права.':httpStatus===429?'Лимит запросов провайдера. Повторите позже.':'Не удалось получить список моделей. Проверьте адрес и подключение.');
   }
  function refreshProviderModels(p){
    const status=h('div',{class:'scan-status',role:'status','aria-live':'polite','aria-atomic':'true'}),list=h('div',{class:'group-card'});
    const retry=h('button',{class:'btn',onclick:scan},'Повторить');
    const save=h('button',{class:'btn pri',onclick:apply},'Добавить');
    const selectAll=h('button',{class:'btn sm',onclick:()=>{const all=selected.size===candidates.size;selected.clear();list.querySelectorAll('input').forEach(cb=>{cb.checked=!all;if(!all)selected.add(cb.value)});sync()}},'Выбрать все');
    const tools=h('div',{class:'scan-tools',hidden:true},selectAll);
    const body=h('div',{class:'model-scan'},h('div',{class:'scan-heading'},O.brandIcon(p.id)||O.icon('cloud'),h('div',null,h('b',null,p.name),h('p',{class:'mut'},'Поиск новых моделей без замены существующих.'))),status,tools,list,h('div',{class:'scan-actions'},retry,save));
    const sh=O.sheet('Обновить модели',body,{full:true});
    if(!body.isConnected)return;
    const selected=new Set(),read=()=>O.readCfgObj().provider?.[p.id];
    const candidates=new Map();
    const sourceOf=d=>JSON.stringify([!!d,d?.npm,d?.options,d?.blacklist,d?.whitelist]);
    let source,known,busy=false;
    const alive=()=>!sh._closed&&body.isConnected;
    function state(kind,text){body.dataset.state=kind;body.setAttribute('aria-busy',String(kind==='loading'||kind==='saving'));status.replaceChildren(O.icon(kind==='error'?'alert':kind==='loading'||kind==='saving'?'refresh':kind==='ready'?'plus':'check'),h('span',null,text))}
    function sync(){save.disabled=busy||!selected.size;save.textContent='Добавить · '+selected.size;selectAll.disabled=busy;selectAll.textContent=selected.size===candidates.size?'Снять все':'Выбрать все'}
    async function scan(){
      if(busy||!alive())return;
      busy=true;retry.disabled=true;retry.textContent='Поиск…';save.hidden=true;tools.hidden=true;list.hidden=true;list.replaceChildren();selected.clear();candidates.clear();sync();
      state('loading','Обновляю каталог…');
      try{
        const def=read();source=sourceOf(def);
        known=new Set(O.allModels().filter(x=>x.pid===p.id).map(x=>x.mid));
        for(const models of [def?.models,S.cfg?.provider?.[p.id]?.models])Object.keys(models||{}).forEach(id=>known.add(id));
        const blocked=new Set(def?.blacklist||[]);
        let catalog=null;
        try{catalog=await O.loadMeta({previewProvider:p.id})}catch(e){if(!def?.options?.baseURL)throw e}
        if(!alive())return;
        let entries=catalog?Object.entries(catalog):null;
        let warning='';
        if(def?.options?.baseURL){
          state('loading','Проверяю модели провайдера…');
          try{entries=[...(entries||[]),...await probeModels(def)]}
          catch(e){if(!entries?.some(([id])=>!known.has(id)))throw e;warning=' '+e.message}
        }
        if(!alive())return;
        if(!entries){state('error','Каталог провайдера недоступен. Моделями управляет сервер. Проверьте подключение и повторите поиск.');return}
        for(const [raw,m] of entries){
          const id=typeof raw==='string'&&raw.trim();
          if(!id||/[\x00-\x1f]/.test(id)||['__proto__','prototype','constructor'].includes(id)||known.has(id)||blocked.has(id)||candidates.has(id))continue;
          candidates.set(id,m);
        }
        const fresh=[...candidates.keys()];
        state(fresh.length?'ready':'empty',(!entries.length?'Провайдер вернул пустой список. Существующие модели сохранены.':!fresh.length?'Новых моделей нет. Ваш список уже актуален.':
          `Новых моделей: ${fresh.length}. Отметьте нужные. Существующие и ручные модели сохранятся.`)+warning);
        save.hidden=!fresh.length;
        tools.hidden=list.hidden=!fresh.length;
        for(const id of fresh){
          const cb=h('input',{type:'checkbox',value:id,onchange:()=>{if(cb.checked)selected.add(id);else selected.delete(id);sync()}});
          const name=candidates.get(id)?.name;
          list.append(h('label',{class:'scan-row'},cb,h('span',{class:'mono'},typeof name==='string'&&name!==id?name+' · '+id:id)));
        }
      }catch(e){if(alive())state('error',e.message||'Не удалось обновить модели. Проверьте подключение и доступ к провайдеру.')}
      finally{busy=false;if(alive()){retry.disabled=false;retry.textContent='Повторить поиск';sync()}}
    }
    async function apply(){
      if(!selected.size||busy||!alive())return;
      busy=true;retry.disabled=true;sync();state('saving','Сохраняю выбор…');
      const checks=list.querySelectorAll('input');checks.forEach(cb=>cb.disabled=true);
      try{
        const current=read();
        if(sourceOf(current)!==source){selected.clear();state('error','Провайдер изменился. Повторите поиск.');return}
        const models={...current?.models};
        for(const id of selected)if(!Object.prototype.hasOwnProperty.call(models,id)){
          const m=candidates.get(id);
          const entry={name:typeof m?.name==='string'?m.name:id};
          for(const k of ['attachment','temperature','reasoning','tool_call']){
            const value=m?.[k]??m?.capabilities?.[k];
            if(typeof value==='boolean')entry[k]=value;
          }
          for(const [k,a,b] of [['limit','context','output'],['cost','input','output']]){
            if(Number.isFinite(m?.[k]?.[a])&&Number.isFinite(m[k][b]))entry[k]={[a]:m[k][a],[b]:m[k][b]};
          }
          models[id]=entry;
        }
        const next={...current,models};
        if(current?.whitelist||!current?.options?.baseURL)next.whitelist=[...new Set([...(current?.whitelist||[]),...known,...Object.keys(models)])];
        const result=await O.saveProviderConfig(p.id,next,'',{appendOnly:true,selected:[...selected]});
        O.toast(result?.loaded===false?'Сохранено. Перезапустите сервер.':'Модели сохранены');sh.close();draw();
      }catch(_){if(alive())state('error','Не удалось сохранить модели. Выбор сохранён — повторите добавление.')}
      finally{busy=false;if(alive()){retry.disabled=false;checks.forEach(cb=>cb.disabled=false);sync()}}
    }
    scan();
  }
  draw();
  bus.on('meta',()=>{if(s.root.isConnected)draw()});
};

// ---- Hyxem: захардкоженный провайдер, ключ вводит пользователь ----
O.hyxemAsk=(name,model)=>{
  const line='Если ты хочешь общаться со мной с помощью модели '+(name||'')+' от hyxem, то тебе нужно получить свой апи ключ в ';
  const link='https://t.me/HyxemAi';
  try{
    const host=document.getElementById('msgs');
    if(host){
      const note=h('div',{class:'msg assistant hyxem-note'},
        h('div',{class:'m-body'},h('div',{class:'p-text'},line,h('a',{href:link,onclick:e=>{e.preventDefault();O.openUrl(link)}},link))),
        h('div',{class:'m-meta'}));
      host.append(note);host.scrollTop=host.scrollHeight;
    }
  }catch(_){}
  O.openHyxemKey({model:model||null});
};
O.openHyxemKey=({model=null,onSaved=null}={})=>{
  const inp=h('input',{type:'password',placeholder:'Вставь API-ключ Hyxem',autocapitalize:'off',autocorrect:'off'});
  const link='https://t.me/HyxemAi';
  const btn=h('button',{class:'btn pri wide',style:{marginTop:'8px'},onclick:async()=>{
    const key=inp.value.trim();if(!key)return O.toast('Вставь API-ключ');
    btn.disabled=true;
    try{
      await O.hyxemSaveKey(key);
      sh.close();
      if(model)O.setModel('hyxem',model);
      O.toast(model?'Hyxem подключён: '+model:'Hyxem подключён',1800);
      onSaved&&onSaved();
    }catch(e){O.toast(e.message||'Не удалось сохранить ключ',3500)}
    finally{btn.disabled=false}
  }},'Сохранить');
  const sh=O.sheet('Hyxem',h('div',null,
    h('div',{class:'mut',style:{margin:'0 0 10px',lineHeight:'1.45'}},'Получи API-ключ в ',h('a',{href:link,onclick:e=>{e.preventDefault();O.openUrl(link)}},link),' и вставь его ниже — ключ привяжется к провайдеру hyxem.'),
    h('div',{class:'field'},h('label',null,'API-ключ'),inp),btn),{hud:true});
  setTimeout(()=>{try{inp.focus()}catch(_){}},200);
};
O.openAllModelsCatalog=()=>O.openModels();

O.openAgents=()=>{const ags=O.primaryAgents().filter(a=>a.name!=='liry-local'&&a.name!=='liry-voice');
  const card=h('div',{class:'group-card'},ags.map(a=>h('button',{class:'model-row',onclick:()=>{O.setAgent(a.name);s.close()}},
    h('div',{class:'model-row-left'},
      h('span',{class:'model-row-title'},a.name.charAt(0).toUpperCase()+a.name.slice(1)),
      h('span',{class:'model-row-sub'},a.description||'')),
    a.name===S.agent?O.icon('check','model-check'):null)));
  const s=O.sheet(O.tr('Agents & Modes','Режимы и агенты'),h('div',null,card,
    h('div',{class:'model-disclaimer'},O.tr('Add custom agents and rules in Settings → Agents & Rules.','Своих агентов и правила можно настроить в Настройки → Агенты и правила.'))),{hud:true})};

// ---- connect providers (/connect) ----
const POP=['opencode','anthropic','openai','github-copilot','google','openrouter','xai','deepseek','groq','mistral','together','fireworks','cerebras','nvidia','huggingface'];
O.openConnect=async()=>{
  const body=h('div',null,h('div',{class:'mut'},'Загрузка...'));const s=O.sheet('Подключить провайдера',body,{full:true});
  let all=[],conn=new Set(),auth={};
  try{const r=await api('GET','/provider');all=(r.all||[]).filter(p=>p.id!=='opencode-go');conn=new Set(r.connected||[]);try{auth=await api('GET','/provider/auth')}catch{}}catch(e){body.textContent=e.message;return}
  if(!all.some(p=>p.id==='hyxem'))all.push({id:'hyxem',name:'Hyxem'});
  const isConn=p=>conn.has(p.id)||(p.id==='hyxem'&&O.hyxemHasKey());
  const name=p=>p.id==='opencode'?'Zen':(p.name||p.id);
  const q=search('Поиск провайдеров',()=>draw()),list=h('div');
  const draw=()=>{list.textContent='';const f=q.value.toLowerCase();
    const sorted=[...all].sort((a,b)=>{const ca=isConn(a)?0:1,cb=isConn(b)?0:1;if(ca!==cb)return ca-cb;const pa=POP.indexOf(a.id),pb=POP.indexOf(b.id);return(pa<0?99:pa)-(pb<0?99:pb)||name(a).localeCompare(name(b))});
    sorted.filter(p=>!f||(name(p)+p.id).toLowerCase().includes(f)).forEach(p=>list.append(O.listRow('cloud',name(p),p.id==='opencode'?'Бесплатные модели без ключа — добавьте ключ Zen для платных':p.id==='hyxem'?'Claude, GPT, Gemini, DeepSeek — API-ключ в https://t.me/HyxemAi':p.id,isConn(p)?O.icon('check','ok'):null,()=>p.id==='hyxem'?O.openHyxemKey({onSaved:after}):pick(p))))};
  body.textContent='';
  body.append(h('button',{class:'btn wide',style:{margin:'8px 0'},onclick:()=>O.openCustomProvider(s)},O.icon('cpu'),'Свой провайдер / Прозвон моделей'));
  body.append(q,list);draw();
  const after=async()=>{try{await api('POST','/instance/dispose',null)}catch{}await O.loadMeta();O.toast('Подключено');s.close()};
  const pick=p=>{const ms=(auth[p.id]||[]).map((m,i)=>({m,i})).filter(x=>p.id!=='opencode'||x.m.type!=='oauth');if(!ms.length)ms.push({m:{type:'api',label:'API-ключ'},i:0});
    const go=x=>x.m.type==='oauth'?oauth(p,x):keyForm(p);
    if(ms.length===1&&!conn.has(p.id))return go(ms[0]);
    O.actions(name(p),[...ms.map(x=>({label:x.m.label||(x.m.type==='oauth'?'Войти':'API-ключ'),icon:x.m.type==='oauth'?'user':'key',fn:()=>go(x)})),
      conn.has(p.id)?{label:'Отключить',icon:'trash',danger:true,fn:()=>disconnect(p)}:null])};
  const keyForm=p=>{const inp=h('input',{type:'password',placeholder:'Вставьте API-ключ',autocapitalize:'off',autocorrect:'off'});
    const sh=O.sheet(name(p),h('div',null,h('div',{class:'field'},h('label',null,'API-ключ'),inp),
      p.id==='opencode'?h('div',{class:'note',style:{margin:'8px 0'}},'Бесплатные модели Zen работают и без ключа.'):null,
      h('button',{class:'btn pri wide',onclick:async()=>{
        const key=inp.value.trim();if(!key)return;
        try{
          await api('PUT','/auth/'+p.id,{type:'api',key});
          // Clean up any historical broken custom override for built-in providers
          try{
            const t=O.native.cfgRead();let obj={};try{if(t.trim())obj=O.parseJsonc(t)}catch{}
            if(obj.provider&&obj.provider[p.id]){
              const cur=obj.provider[p.id];
              if(cur.npm==='@ai-sdk/openai'&&(!cur.models||!Object.keys(cur.models).length)){
                delete obj.provider[p.id];
                O.native.cfgWrite(JSON.stringify(obj,null,2));
              }
            }
          }catch(_){}
          sh.close();after();
        }catch(e){O.toast(e.message)}
      }},'Сохранить')))};
  const oauth=async(p,x)=>{const view=h('div',null,h('div',{class:'mut'},'Подготовка...'));const sh=O.sheet(name(p),view);
    try{const r=await api('POST','/provider/'+p.id+'/oauth/authorize',{method:x.i});view.textContent='';
      view.append(h('div',null,r.instructions||'Откройте ссылку и подтвердите доступ.'),h('div',{style:{display:'flex',gap:'8px',margin:'12px 0'}},
        h('button',{class:'btn pri grow',onclick:()=>O.openUrl(r.url)},O.icon('ext'),'Открыть ссылку'),h('button',{class:'btn',onclick:()=>O.native.copy(r.url)},O.icon('copy'))));
      if(r.method==='code'){const inp=h('input',{placeholder:'Вставьте код'});view.append(inp,h('button',{class:'btn pri wide',style:{marginTop:'8px'},onclick:async()=>{try{await api('POST','/provider/'+p.id+'/oauth/callback',{method:x.i,code:inp.value.trim()},{timeout:120000});sh.close();after()}catch(e){O.toast(e.message)}}},'Отправить'))}
      else{view.append(h('div',{style:{display:'flex',gap:'8px',alignItems:'center'}},h('span',{class:'spin'}),h('span',{class:'mut'},'Ожидание подтверждения...')));
        api('POST','/provider/'+p.id+'/oauth/callback',{method:x.i},{timeout:900000}).then(()=>{if(sh.root.isConnected){sh.close();after()}}).catch(e=>{if(sh.root.isConnected)O.toast(e.message)})}
    }catch(e){view.textContent=e.message}};
  const disconnect=async p=>{const r=O.native.readText('/root/.local/share/opencode/auth.json');
    try{const o=JSON.parse(r.text||'{}');delete o[p.id];const w=O.native.writeText('/root/.local/share/opencode/auth.json',JSON.stringify(o,null,2));if(!w.ok)throw new Error(w.err||'ошибка записи');
      try{await api('POST','/instance/dispose',null)}catch{}await O.loadMeta();conn.delete(p.id);draw();O.toast('Отключено')}catch(e){O.toast(e.message)}}};

// ---- status: MCP / LSP / plugins ----
O.openStatus=async()=>{
  const body=h('div'),tabs=h('div',{class:'seg',style:{marginBottom:'10px'}});const s=O.sheet('Статус',h('div',null,tabs,body));
  let mcp={},lsp=[];try{mcp=await api('GET','/mcp')}catch{}try{lsp=await api('GET','/lsp')}catch{}
  const plugins=[].concat(S.cfg&&S.cfg.plugin||[]).map(x=>Array.isArray(x)?x[0]:x);
  const defs=[['MCP',()=>{body.textContent='';const ks=Object.keys(mcp);if(!ks.length)body.append(h('div',{class:'mut'},'Серверы MCP не настроены.'));
      ks.forEach(k=>{const m=mcp[k],st=m.status;const dot=h('span',{class:'dot '+(st==='connected'?'ok':st==='failed'?'err':st==='disabled'?'':'warn')});
        body.append(O.listRow(O.icon('server'),k,st+(m.error?': '+m.error:''),dot,async()=>{try{if(st==='connected')await api('POST','/mcp/'+encodeURIComponent(k)+'/disconnect',{});else if(st==='needs_auth'){const r=await api('POST','/mcp/'+encodeURIComponent(k)+'/auth',{});if(r.authorizationUrl)O.openUrl(r.authorizationUrl)}else await api('POST','/mcp/'+encodeURIComponent(k)+'/connect',{});mcp=await api('GET','/mcp');defs[0][1]()}catch(e){O.toast(e.message)}}))});
      body.append(h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:()=>{s.close();O.openMcp()}},'Настроить серверы MCP'))}],
    ['LSP',()=>{body.textContent='';if(!lsp.length)body.append(h('div',{class:'mut'},'Языковые серверы не запущены. Они стартуют при открытии файлов.'));
      lsp.forEach(l=>body.append(O.listRow('code',l.name||l.id,l.root||'',h('span',{class:'dot '+(l.status==='connected'?'ok':'err')}))))}],
    ['Плагины ('+plugins.length+')',()=>{body.textContent='';if(!plugins.length)body.append(h('div',{class:'mut'},'Плагины не установлены.'));
      plugins.forEach(p=>body.append(O.listRow('plug',p,'',h('span',{class:'dot ok'}))));
      body.append(h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:()=>{s.close();O.openPlugins()}},'Настроить плагины'))}]];
  defs.forEach((d,i)=>tabs.append(h('button',{class:i===0?'on':'',onclick:e=>{tabs.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===e.currentTarget));d[1]()}},d[0])));defs[0][1]()};

// ---- custom provider & model probing ----
const normalizeBaseUrl=(raw,proto)=>{
  let u=String(raw||'').trim();
  if(!u)return '';
  if(!/^https?:\/\//i.test(u)){
    const isLocalHost=/^(127\.0\.0\.1|localhost|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(u);
    u=(isLocalHost?'http://':'https://')+u;
  }
  u=u.replace(/\/+$/,'');
  u=u.replace(/\/(chat\/completions|completions|responses|messages|models)$/i,'');
  if(proto==='@ai-sdk/anthropic'&&u.endsWith('/v1')===false&&/anthropic\.com$/i.test(u))u+='/v1';
  return u.replace(/\/+$/,'');
};

O.openCustomProvider=(parentSheet,editPid)=>{
  const cfgObj=O.readCfgObj();
  const existingDef=editPid&&cfgObj.provider[editPid]?cfgObj.provider[editPid]:null;

  const existingWrap=h('div');
  const idInp=h('input',{placeholder:'deepseek / ollama',autocapitalize:'off',autocorrect:'off'});
  const nameInp=h('input',{placeholder:'My API'});
  const urlInp=h('input',{class:'mono',placeholder:'https://api.example.com/v1 или http://127.0.0.1:11434/v1',autocapitalize:'off',autocorrect:'off'});
  const keyInp=h('input',{type:'password',class:'mono',placeholder:'API-ключ (можно оставить пустым для Ollama/LM Studio)',autocapitalize:'off',autocorrect:'off'});
  const manualInp=h('textarea',{class:'mono',rows:2,placeholder:'ID моделей через запятую или с новой строки (напр. gpt-4o, deepseek-chat)'});
  const statusBox=h('div',{class:'mut s',style:{margin:'8px 0',lineHeight:'1.4'}});
  const modelList=h('div',{class:'hide',style:{maxHeight:'220px',overflowY:'auto',margin:'8px 0',border:'1px solid var(--line)',borderRadius:'12px',padding:'6px',background:'var(--card)'}});
  let foundModels=[];const sel=new Set();
  let curProto=(existingDef&&existingDef.npm)||'@ai-sdk/openai-compatible';
  let markFree=true;

  if(existingDef&&editPid){
    idInp.value=editPid;
    nameInp.value=existingDef.name||editPid;
    urlInp.value=(existingDef.options&&existingDef.options.baseURL)||'';
    keyInp.value=(existingDef.options&&existingDef.options.apiKey&&existingDef.options.apiKey!=='sk-local')?existingDef.options.apiKey:'';
    const exModels=Object.keys(existingDef.models||{});
    manualInp.value=exModels.join(', ');
    foundModels=exModels.slice();
    exModels.forEach(m=>sel.add(m));
  }

  const drawExisting=()=>{
    existingWrap.textContent='';
    const cur=O.readCfgObj();
    const entries=Object.entries(cur.provider||{}).filter(([id])=>id!=='opencode');
    if(!entries.length)return;
    existingWrap.append(h('div',{class:'settings-section-title',style:{marginTop:'4px'}},O.tr('Configured Custom Providers','Подключённые кастомные провайдеры')));
    const card=h('div',{class:'group-card'});
    entries.forEach(([pid,def])=>{
      const mCount=Object.keys(def.models||{}).length;
      const base=(def.options&&def.options.baseURL)||'built-in';
      const npmLabel=def.npm||'@ai-sdk/openai-compatible';
      card.append(h('div',{class:'settings-row'},
        h('div',{class:'settings-row-icon'},O.icon('server')),
        h('div',{class:'settings-row-text'},
          h('b',null,(def.name||pid)+' ('+pid+')'),
          h('span',{class:'mono'},base+' · '+mCount+' mod · '+npmLabel.replace('@ai-sdk/',''))),
        h('button',{class:'ibtn s',title:O.tr('Edit','Изменить'),onclick:()=>{
          idInp.value=pid;nameInp.value=def.name||pid;
          urlInp.value=(def.options&&def.options.baseURL)||'';
          keyInp.value=(def.options&&def.options.apiKey&&def.options.apiKey!=='sk-local'&&def.options.apiKey!=='ollama')?def.options.apiKey:'';
          curProto=def.npm||'@ai-sdk/openai-compatible';
          updateProtoSeg();
          const ms=Object.keys(def.models||{});
          manualInp.value=ms.join(', ');
          sel.clear();ms.forEach(m=>sel.add(m));
          renderCheckboxes();
          statusBox.textContent='Загружено в форму: '+pid+' ('+ms.length+' моделей).';
          O.toast('Загружено в форму: '+pid,1200);
        }},O.icon('edit')),
        h('button',{class:'ibtn s',title:O.tr('Delete','Удалить'),onclick:async()=>{
          if(!await O.confirm(O.tr('Remove provider?','Удалить провайдера?'),pid,'Удалить',true))return;
          await O.removeProviderConfig(pid);
          drawExisting();
          O.toast('Удалено: '+pid,1500);
        }},O.icon('trash'))
      ));
    });
    existingWrap.append(card);
  };
  drawExisting();

  const PRESETS=[
    {id:'openrouter',name:'OpenRouter',url:'https://openrouter.ai/api/v1',proto:'@ai-sdk/openai-compatible',icon:'globe',models:''},
    {id:'groq',name:'Groq',url:'https://api.groq.com/openai/v1',proto:'@ai-sdk/openai-compatible',icon:'zap',models:''},
    {id:'deepseek',name:'DeepSeek',url:'https://api.deepseek.com/v1',proto:'@ai-sdk/openai-compatible',icon:'cpu',models:'deepseek-chat, deepseek-reasoner'},
    {id:'ollama',name:'Ollama (Local)',url:'http://127.0.0.1:11434/v1',proto:'@ai-sdk/openai-compatible',icon:'server',models:''},
    {id:'lmstudio',name:'LM Studio',url:'http://127.0.0.1:1234/v1',proto:'@ai-sdk/openai-compatible',icon:'monitor',models:''},
    {id:'google-openai',name:'Gemini API',url:'https://generativelanguage.googleapis.com/v1beta/openai',proto:'@ai-sdk/openai-compatible',icon:'cube',models:'gemini-2.5-flash, gemini-2.5-pro'},
    {id:'anthropic-custom',name:'Anthropic Relay',url:'https://api.anthropic.com/v1',proto:'@ai-sdk/anthropic',icon:'shield',models:'claude-sonnet-4-20250514'},
    {id:'together',name:'Together AI',url:'https://api.together.xyz/v1',proto:'@ai-sdk/openai-compatible',icon:'code',models:''},
    {id:'nvidia',name:'NVIDIA NIM',url:'https://integrate.api.nvidia.com/v1',proto:'@ai-sdk/openai-compatible',icon:'cpu',models:''}
  ];
  const presets=h('div',{class:'preset-strip'},
    PRESETS.map(pr=>h('button',{class:'preset-chip',type:'button',onclick:e=>{
      presets.querySelectorAll('.preset-chip').forEach(x=>x.classList.remove('on'));
      e.currentTarget.classList.add('on');
      idInp.value=pr.id;nameInp.value=pr.name;urlInp.value=pr.url;curProto=pr.proto;
      keyInp.value='';manualInp.value=pr.models;sel.clear();foundModels=[];renderCheckboxes();
      updateProtoSeg();
      statusBox.textContent=O.tr('Preset: ','Пресет: ')+pr.name+O.tr(' — paste key and save.',' — вставьте ключ и сохраните.');
    }},O.icon(pr.icon),h('span',null,pr.name))));

  const PROTOS=[
    ['@ai-sdk/openai-compatible','OpenAI'],
    ['@ai-sdk/anthropic','Anthropic'],
    ['@ai-sdk/google','Gemini'],
    ['@ai-sdk/openai','OpenAI Resp.']
  ];
  const protoSeg=h('div',{class:'seg'});
  const updateProtoSeg=()=>{protoSeg.querySelectorAll('button').forEach((b,i)=>b.classList.toggle('on',PROTOS[i][0]===curProto))};
  PROTOS.forEach(([val,lbl])=>{
    protoSeg.append(h('button',{type:'button',class:val===curProto?'on':'',onclick:()=>{curProto=val;updateProtoSeg()}},lbl));
  });

  const buildHeaders=(url,key)=>{
    const hd={'Accept':'application/json','Content-Type':'application/json'};
    if(key){
      if(curProto==='@ai-sdk/anthropic'){
        hd['x-api-key']=key;
        hd['anthropic-version']='2023-06-01';
        hd['Authorization']='Bearer '+key;
      }else{
        hd['Authorization']='Bearer '+key;
      }
    }
    if(url.includes('openrouter.ai')||idInp.value.trim()==='openrouter'){
      hd['HTTP-Referer']='https://opencode.mobile';
      hd['X-Title']='Liry Code';
    }
    return hd;
  };

  const renderCheckboxes=()=>{
    modelList.textContent='';
    if(!foundModels.length){modelList.classList.add('hide');return}
    modelList.classList.remove('hide');
    if(foundModels.length>1){
      modelList.append(h('div',{style:{display:'flex',gap:'6px',padding:'4px',borderBottom:'1px solid var(--line)',marginBottom:'4px'}},
        h('button',{class:'btn sm',type:'button',onclick:()=>{foundModels.forEach(m=>sel.add(m));manualInp.value=[...sel].join(', ');renderCheckboxes()}},O.tr('Select all','Выбрать все')),
        h('button',{class:'btn sm',type:'button',onclick:()=>{sel.clear();manualInp.value='';renderCheckboxes()}},O.tr('Clear','Снять все'))));
    }
    foundModels.forEach(mid=>{
      const chk=h('input',{type:'checkbox',checked:sel.has(mid),style:{width:'auto',margin:'0 8px 0 0'}});
      chk.onchange=()=>{
        if(chk.checked)sel.add(mid);else sel.delete(mid);
        manualInp.value=[...sel].join(', ');
      };
      modelList.append(h('label',{style:{display:'flex',alignItems:'center',padding:'6px 4px',fontSize:'13px',cursor:'pointer'}},chk,h('span',{class:'mono grow'},mid)));
    });
  };
  manualInp.oninput=()=>{
    const list=manualInp.value.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean);
    sel.clear();list.forEach(m=>sel.add(m));
    if(foundModels.length)renderCheckboxes();
  };

  const probeBtn=h('button',{class:'btn grow',type:'button',onclick:async()=>{
    let url=normalizeBaseUrl(urlInp.value,curProto);
    if(!url)return O.toast('Введите Base URL');
    urlInp.value=url;
    const key=keyInp.value.trim();
    const hd=buildHeaders(url,key);
    probeBtn.disabled=true;statusBox.textContent='Прозваниваю API (CORS-bypass через OkHttp)...';
    try{
      const candidates=[];
      if(url.endsWith('/models'))candidates.push({target:url,base:url.replace(/\/models$/,'')});
      else{
        candidates.push({target:url+'/models',base:url});
        if(!/\/v\d|\/openai|\/api\/paas/i.test(url)){
          candidates.push({target:url+'/v1/models',base:url+'/v1'});
        }
      }
      if(idInp.value.includes('ollama')||url.includes(':11434')){
        const origin=url.replace(/\/v1.*$/,'');
        candidates.push({target:origin+'/api/tags',base:origin+'/v1',ollama:true});
      }

      let gotList=[],usedBase=url,lastErr='';
      for(const c of candidates){
        try{
          const r=await O.extFetch(c.target,{method:'GET',headers:hd,timeout:12000});
          if(!r.ok){lastErr='HTTP '+r.status+(r.data&&r.data.error&&r.data.error.message?(' — '+r.data.error.message):'');continue}
          const json=r.data;
          const raw=Array.isArray(json)?json:((json&&json.data)||(json&&json.models)||[]);
          const parsed=raw.map(m=>typeof m==='string'?m:(m.id||m.model||m.name)).filter(Boolean);
          if(parsed.length){
            gotList=parsed;
            usedBase=c.base;
            break;
          }else{
            lastErr='Сервер ответил 200 OK, но список моделей пуст';
            usedBase=c.base;
          }
        }catch(ex){lastErr=ex.message}
      }
      if(usedBase!==url)urlInp.value=usedBase;
      const kept=[...sel],knownFound=foundModels.slice();if(!kept.length)kept.push(...manualInp.value.split(/[\n,]+/).map(x=>x.trim()).filter(Boolean));
      foundModels=[...new Set([...knownFound,...gotList,...kept])];
      if(!gotList.length){
        statusBox.textContent=(lastErr?lastErr+'. ':'')+'Не удалось получить список автоматически — просто впишите ID модели вручную ниже (например gpt-4o или deepseek-chat).';
        modelList.classList.add('hide');
        return;
      }
      kept.forEach(mid=>sel.add(mid));
      manualInp.value=[...sel].join(', ');
      renderCheckboxes();
      statusBox.textContent='Найдено моделей: '+foundModels.length+'. Отметь нужные и сохрани.';
    }catch(e){
      statusBox.textContent='Ошибка: '+e.message;
      O.toast('Ошибка прозвона: '+e.message,4000);
    }finally{probeBtn.disabled=false}
  }},O.icon('search'),O.tr('Probe Models','Найти модели'));

  // Проверка ответа: каждой модели даётся 10 секунд; кто не ответил — снимается из списка.
  const testReq=(base,modelId,key)=>{
    if(curProto==='@ai-sdk/anthropic')return{ep:base.endsWith('/v1')?(base+'/messages'):(base+'/v1/messages'),payload:{model:modelId,messages:[{role:'user',content:'Reply OK'}],max_tokens:16,stream:false}};
    if(curProto==='@ai-sdk/openai')return{ep:base+'/responses',payload:{model:modelId,input:'Reply OK',max_output_tokens:16}};
    if(curProto==='@ai-sdk/google')return{ep:base+'/models/'+encodeURIComponent(modelId)+':generateContent'+(key?('?key='+encodeURIComponent(key)):''),payload:{contents:[{parts:[{text:'Reply OK'}]}],generationConfig:{maxOutputTokens:16}}};
    return{ep:base+'/chat/completions',payload:{model:modelId,messages:[{role:'user',content:'Reply OK'}],max_tokens:8,stream:false}};
  };
  let checking=false;
  const checkModels=async()=>{
    if(checking)return;
    let url=normalizeBaseUrl(urlInp.value,curProto);
    if(!url)return O.toast('Введите Base URL');
    urlInp.value=url;
    const key=keyInp.value.trim();
    const typed=manualInp.value.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean);
    const ids=[...new Set(typed.length?typed:[...sel])];
    if(!ids.length)return O.toast('Укажите хотя бы один ID модели или нажмите «Найти модели»');
    checking=true;testBtn.disabled=true;probeBtn.disabled=true;
    const hd=buildHeaders(url,key),dead=new Map();let done=0,limited=0;
    const ping=async id=>{
      try{
        const q=testReq(url,id,key);
        const r=await O.extFetch(q.ep,{method:'POST',headers:hd,body:q.payload,timeout:10000});
        if(r.status===429)limited++;                       // лимит — не поломка, модель остаётся
        return r;
      }catch(e){return{ok:false,status:0,error:e.message}}
    };
    try{
      // часть серверов ждёт /v1 в адресе — выясняем на первой модели
      if(!/\/v\d|\/openai|\/api\/paas/i.test(url)){
        const r=await ping(ids[0]);
        if([403,404,405].includes(r.status)){const was=url;url+='/v1';const r2=await ping(ids[0]);if(r2.ok||r2.status===429)urlInp.value=url;else url=was}
      }
      let next=0;
      await Promise.all(Array.from({length:Math.min(4,ids.length)},async()=>{
        while(next<ids.length){
          const id=ids[next++],r=await ping(id);
          if(!r.ok&&r.status!==429)dead.set(id,r.status?'HTTP '+r.status:'нет ответа за 10 с');
          statusBox.textContent='Проверяю ответы: '+(++done)+' из '+ids.length+'…';
        }
      }));
      const alive=ids.filter(id=>!dead.has(id));
      const manualOnly=[...sel].filter(id=>!foundModels.includes(id));
      sel.clear();[...new Set([...manualOnly,...alive])].forEach(id=>sel.add(id));
      manualInp.value=[...sel].join(', ');
      if(foundModels.length)renderCheckboxes();
      const why=[...dead].slice(0,6).map(([id,w])=>id+' — '+w).join('; ');
      statusBox.textContent='Отвечают: '+alive.length+' из '+ids.length+(limited?' (упёрлись в лимит: '+limited+', оставлены)':'')+(dead.size?'. Убраны: '+why+(dead.size>6?' и ещё '+(dead.size-6):''):'');
      O.toast(alive.length?'Отвечают моделей: '+alive.length:'Ни одна модель не ответила — проверьте адрес и ключ',3000);
    }finally{checking=false;testBtn.disabled=false;probeBtn.disabled=false}
  };
  const testBtn=h('button',{class:'btn grow',type:'button',onclick:checkModels},O.icon('zap'),O.tr('Check models','Проверить ответы'));

  const freeToggle=O.toggleRow('shield',
    O.tr('Show in "Free Models" view','Показывать с фильтром бесплатных'),
    O.tr('Prevent custom API models from being hidden by the free filter','Чтобы модели вашего API не скрывались фильтром в чате'),
    markFree,
    v=>{markFree=v}
  );

  const RESERVED_PIDS=new Set(['opencode','openai','anthropic','google','openrouter','deepseek','groq','xai','mistral','together','fireworks','cerebras','nvidia','huggingface','github-copilot','azure','amazon-bedrock']);

  const saveBtn=h('button',{class:'btn pri wide',style:{marginTop:'12px'},onclick:async()=>{
    const obj=O.readCfgObj();
    let pid=idInp.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g,'');
    if(!pid){
      const slug=nameInp.value.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
      pid=(slug&&!RESERVED_PIDS.has(slug))?slug:('custom-'+Date.now().toString(36));
      if(obj.provider&&obj.provider[pid]&&editPid!==pid)pid+='-'+Date.now().toString(36);
    }
    const pname=nameInp.value.trim()||pid;
    let url=normalizeBaseUrl(urlInp.value,curProto);
    if(!url)return O.toast('Введите Base URL');
    urlInp.value=url;
    const key=keyInp.value.trim();

    const typedList=manualInp.value.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean);
    const finalMids=typedList.length?typedList:[...sel];
    if(!finalMids.length){
      return O.toast('Укажите хотя бы одну модель (прозвоните API или впишите ID модели вручную)');
    }

    const mo={},prevModels=existingDef&&existingDef.models||{};
    [...new Set(finalMids)].forEach(mid=>{
      const prev=prevModels[mid];
      const entry=prev?Object.assign({},prev):{
        name:mid,
        attachment:true,
        tool_call:true,
        temperature:true,
        limit:{context:128000,output:8192}
      };
      if(!entry.name)entry.name=mid;
      if(markFree&&!entry.cost){entry.cost={input:0,output:0}}
      mo[mid]=entry;
    });

    const provOpts={baseURL:url,apiKey:key||(pid.includes('ollama')?'ollama':'sk-local')};
    if(pid==='openrouter'||url.includes('openrouter.ai')){
      provOpts.headers={'HTTP-Referer':'https://opencode.mobile','X-Title':'Liry Code'};
    }
    const provDef={name:pname,npm:curProto,options:provOpts,models:mo};

    saveBtn.disabled=true;
    try{
      let res;
      try{
        res=await O.saveProviderConfig(pid,provDef,key);
      }catch(e){
        return O.toast(e.message||'Ошибка записи opencode.json');
      }

      const firstMid=Object.keys(mo)[0];
      if(res.loaded&&firstMid){
        O.setModel(pid,firstMid);
        O.toast('Провайдер '+pname+' подключён ('+Object.keys(mo).length+' моделей)!',3000);
        sh.close();if(parentSheet&&parentSheet.close)parentSheet.close();
      }else{
        O.store.set('model.'+S.agent,{providerID:pid,modelID:firstMid});
        if(S.sid)O.store.set('session.model.'+S.sid,{providerID:pid,modelID:firstMid});
        if(window.OC&&OC.restartServer){
          OC.restartServer();
          O.toast('Сохранено! Перезапуск ядра для активации '+pname+'...',3500);
        }else{
          O.toast('Сохранено в opencode.json ('+pname+')',2500);
        }
        sh.close();if(parentSheet&&parentSheet.close)parentSheet.close();
      }
    }finally{saveBtn.disabled=false}
  }},O.icon('check'),O.tr('Save & Connect Provider','Сохранить и подключить'));

  statusBox.className='api-status-pill';
  const rowField=(lbl,ctrl)=>h('div',{class:'api-native-row'},h('span',{class:'api-native-lbl'},lbl),h('div',{class:'api-native-ctrl'},ctrl));
  idInp.classList.add('api-native-inp');
  nameInp.classList.add('api-native-inp');
  urlInp.classList.add('api-native-inp');
  keyInp.classList.add('api-native-inp');
  manualInp.classList.add('api-native-ta');
  const formCard=h('div',{class:'group-card api-native-group'},
    rowField(O.tr('ID','ID'),idInp),
    rowField(O.tr('Name','Название'),nameInp),
    rowField(O.tr('URL','Адрес API'),urlInp),
    rowField(O.tr('Key','Ключ'),[keyInp,h('button',{class:'btn sm',onclick:e=>{const show=keyInp.type==='password';keyInp.type=show?'text':'password';e.currentTarget.textContent=show?O.tr('Hide','Скрыть'):O.tr('Show','Показать')}},O.tr('Show','Показать'))]),
    rowField(O.tr('Models','Модели'),manualInp));
  const actionRow=h('div',{class:'api-action-row'},probeBtn,testBtn);
  const sh=O.sheet(O.tr('Custom provider','Свой провайдер'),h('div',{class:'api-sheet-wrap'},
    existingWrap,
    presets,
    h('div',{class:'api-proto-wrap'},protoSeg),
    formCard,
    actionRow,
    statusBox,
    modelList,
    h('div',{class:'group-card',style:{marginTop:'10px',marginBottom:'10px'}},freeToggle),
    saveBtn),{hud:true,full:true});
};

// ---- appearance / help ----
O.openThemes=()=>{
  const accents=[['auto','Авто','#92929b'],['#3262db','Индиго','#3262db'],['#8851cc','Ирис','#8851cc'],['#087a69','Хвоя','#087a69'],['#b33f55','Роза','#b33f55']];
  const box=h('div',{class:'lc-look'});
  const draw=()=>{
    box.replaceChildren(h('div',{class:'group-card lc-theme'},h('b',null,O.tr('Theme','Тема')),
      h('div',{class:'lc-choice'},[['auto',O.tr('Auto','Авто')],['light',O.tr('Light','Светлая')],['opencode',O.tr('Dark','Тёмная')]].map(([theme,label])=>
        h('button',{'aria-pressed':String(theme===S.opts.theme),onclick:()=>{S.opts.theme=theme;delete S.opts.themeUntil;O.saveOpts();draw()}},label))),
      h('small',null,(()=>{try{const id=O.effectiveTheme?O.effectiveTheme():S.opts.theme;const ti=O.themeById&&(id!=='light'&&id!=='opencode'?O.themeById(id):null);return (ti&&ti.id===id?O.tr('Theme: ','Тема: ')+ti.name+' · ':'')+O.tr('Auto switches to dark at 21:00','Авто включает тёмную тему с 21:00 до 7:00')}catch(_){return O.tr('Auto switches to dark at 21:00','Авто включает тёмную тему с 21:00 до 7:00')}})())));

    box.append(h('div',{class:'grp'},O.tr('Effects','Эффекты')));
    const fx=h('div',{class:'group-card'});
    [['anim','wave',O.tr('Window animations','Анимации окон'),O.tr('Opening, closing, transitions','Открытие, закрытие, переходы')],
     ['reveal','edit',O.tr('Text reveal','Появление текста'),O.tr('Words fade in as the answer streams','Слова проявляются по мере ответа')],
     ['aura','cpu',O.tr('Live background','Живой фон'),O.tr('Soft gray shape while the agent works','Серая масса, пока агент работает')],
     ['winter','sparkles',O.tr('New Year decor','Новогоднее оформление'),O.tr('Snow until January 14; tilt the phone to shake it off','Снег до 14 января; наклоните телефон — осыплется')]
    ].forEach(([k,ic,t,sub])=>fx.append(O.toggleRow(ic,t,sub,S.opts[k]!==false,v=>{S.opts[k]=v;O.saveOpts();if(k==='winter')O.winter&&O.winter.sync()})));
    box.append(fx);

    box.append(h('div',{class:'grp'},O.tr('Accent Color','Акцентный цвет')));
    const accRow=h('div',{class:'accent-swatches'});
    accents.forEach(([val,lbl,hex])=>{
      const on=(S.opts.accent||'auto')===val;
      accRow.append(h('button',{
        type:'button',
        class:'accent-swatch'+(on?' on':''),
        title:lbl,
        onclick:()=>{S.opts.accent=val;O.saveOpts();draw()}
      },h('span',{class:'accent-dot',style:{background:hex}}),h('span',{class:'accent-lbl'},lbl)));
    });
    const customPicker=h('input',{
      type:'color',
      value:O.resolveAccentHex?O.resolveAccentHex():'#a1a1aa',
      style:{width:'40px',height:'32px',padding:'2px',borderRadius:'8px',cursor:'pointer',flex:'none'},
      onchange:e=>{S.opts.accent=e.target.value;O.saveOpts();draw()}
    });
    const hexInp=h('input',{
      class:'mono',
      value:(S.opts.accent&&S.opts.accent!=='auto')?S.opts.accent:'',
      placeholder:'#a1a1aa',
      style:{flex:1,minWidth:0,padding:'6px 10px',fontSize:'13px'},
      onchange:e=>{
        const v=e.target.value.trim();
        if(/^#[0-9a-f]{6}$/i.test(v)){S.opts.accent=v.toLowerCase();O.saveOpts();draw()}
        else if(!v){S.opts.accent='auto';O.saveOpts();draw()}
      }
    });
    box.append(accRow,h('div',{class:'card',style:{display:'flex',alignItems:'center',gap:'8px',marginTop:'8px',padding:'10px 12px'}},
      h('span',{class:'mut s'},O.tr('Custom Hex:','Свой цвет:')),customPicker,hexInp));

    box.append(h('label',{class:'lc-range group-card'},O.tr('Text size','Размер текста'),
      h('input',{type:'range',min:12,max:20,value:S.opts.fs,oninput:e=>{S.opts.fs=+e.target.value;O.applyAppearance()},onchange:()=>O.saveOpts()})),
      h('div',{class:'group-card lc-sample'},O.tr('This is how Liry replies.','Так выглядит ответ Лири.')));
  };
  draw();
  const page=O.sheet('',h('div',null,h('button',{class:'lcs-back',onclick:()=>page.close()},O.icon('chevL')),
    h('h1',{class:'lcs-h1'},O.tr('Appearance','Внешний вид')),box),{full:true,bare:true,page:true});
};

O.openHelp=()=>O.sheet('Справка',h('div',null,h('div',{class:'grp'},'Команды'),O.builtins.map(b=>O.listRow(b.i,'/'+b.n,b.d,null,()=>{O.back();b.run()})),
  h('div',{class:'grp'},'Подсказки ввода'),h('div',{class:'note'},'@файл — упомянуть файл или папку.  !команда — выполнить команду оболочки в сессии.  Долгое нажатие на файл в дереве открывает действия.')));
})();
