(function(){
const O=window.OCM,h=O.h,S=O.S,api=O.api,bus=O.bus;
let msgsEl,dockEl,popEl,ta,sendBtn,agentChip,modelChip,varChip,attsEl,jumpEl,statusEl,todoEl,revEl,fileIn,nokeyEl,comp,projChip,vcsChip,projTxt,vcsTxt,footerPrompt,chatRoot;
const onDevice=()=>S.model&&S.model.providerID==='liry-device';
const nickPrompt=()=>{const n=O.nick?O.nick():'';return n?'The user\'s name is '+JSON.stringify(n)+'. Address them by this name naturally, especially in greetings and when you finish a task; do not repeat it in every sentence.':''};
const sendAgent=()=>O.voiceChatActive&&S.agent==='build'&&!onDevice()&&S.agents.some(a=>a.name==='liry-voice')?'liry-voice':onDevice()&&S.agent==='build'&&S.agents.some(a=>a.name==='liry-local')?'liry-local':S.agent;
const selfCheck=()=>!O.voiceChatActive&&O.store.get('selfCheck',true)&&S.agent==='build'?'Self-check is on: after finishing a task that changed files, test the result yourself, fix the bugs you find, then make one round of improvements within the scope of the request before answering.':'';
const systemText=()=>[nickPrompt(),selfCheck(),O.voiceChatActive?'':'Before the first tool call or command for a task, first write one short sentence in the user\'s language about what you are about to do, then run the tools. Do not narrate every command after that; report the result at the end.',O.agentStylePrompt?O.agentStylePrompt():'',O.memoryPrompt?O.memoryPrompt():'',O.teamInstruction?O.teamInstruction():'',onDevice()?'':(O.chatSystem?O.chatSystem()+' ':'')+'You are Liry, the coding assistant in Liry Code for Android. Use the user’s language. When asked for app controls, offer a button such as <button data-action="settings">Настройки</button>. Allowed navigation: settings, appearance, models, local_models, voices, files, term. Only claim navigation after user interaction. For independent tasks you may delegate to available subagents via the Task tool.',!onDevice()&&O.store.get('localImage',false)?'For explicit image requests, run ~/.liry/models/sd/build/bin/sd-cli -m ~/.liry/models/sd.gguf -p PROMPT --steps 12 -o /root/picture.png with a properly quoted prompt. Show the resulting file as a Markdown image only after verifying it exists.':'',O.voiceChatActive?O.voiceSystem:'',O.jailbreakPrompt?O.jailbreakPrompt():''].filter(Boolean).join(' ');
const msgEls=new Map(),partEls=new Map(),open=new Set(),timers=new Map();
let atts=[],pathAtts=[],mentions=[],stick=true,revKey='',trail=[],lastModelKey='',wdNudges=0,attSeq=0,queuedFollowup=null,followupTimer=0;
const addImageAttachment=(name,mime,data,size)=>{
  if(!data)return false;
  const m=mime||'image/jpeg';
  const a={type:'file',mime:m,filename:name||'image',url:/^data:/.test(String(data))?String(data):'data:'+m+';base64,'+data};
  Object.defineProperty(a,'size',{value:size||0});
  Object.defineProperty(a,'seq',{value:attSeq++});
  atts.push(a);renderAtts();return true;
};
O.rel=p=>{p=String(p||'');return S.dir&&p.startsWith(S.dir+'/')?p.slice(S.dir.length+1):p};
const cur=()=>S.sessions.find(x=>x.id===S.sid)||O.child(S.sid);
const modelStr=()=>S.model?S.model.providerID+'/'+S.model.modelID:undefined;
const busy=()=>{const s=S.status[S.sid];return !!s&&s.type!=='idle'};

O.chatInit=root=>{
  chatRoot=root;
  if(!document.querySelector('link[data-thinking-status]')){
    const css=document.createElement('link');css.rel='stylesheet';css.href='css/thinking-status.css';css.dataset.thinkingStatus='';
    document.head&&document.head.append(css);
  }
  const syncMsgFade=()=>{
    if(!msgsEl)return;
    const topOn=msgsEl.scrollTop>2;
    const botOn=(msgsEl.scrollHeight-msgsEl.scrollTop-msgsEl.clientHeight)>6;
    msgsEl.classList.toggle('scrolled',topOn);
    msgsEl.classList.toggle('has-below',botOn);
    const wrap=msgsEl.parentElement;
    if(wrap)wrap.classList.toggle('fog-active',botOn);
  };
  msgsEl=h('div',{id:'msgs',class:'sel',onscroll:onMsgsScroll});
  if(window.IntersectionObserver&&window.MutationObserver){
    const io=new IntersectionObserver(es=>es.forEach(e=>e.target.classList.toggle('away',!e.isIntersecting&&msgsEl.offsetHeight>0)),{root:msgsEl,rootMargin:'-104px 0px -8px 0px'});
    new MutationObserver(rs=>rs.forEach(r=>{
      r.addedNodes.forEach(n=>{if(n.classList&&n.classList.contains('msg'))io.observe(n)});
      r.removedNodes.forEach(n=>{if(n.classList&&n.classList.contains('msg'))io.unobserve(n)});
    })).observe(msgsEl,{childList:true,subtree:true});
  }
  watchFinger(msgsEl);
  O.syncMsgFade=syncMsgFade;
  jumpEl=h('button',{id:'jump',class:'hide',onclick:()=>scrollEnd(true)},O.icon('chevD'));
  revEl=h('div',{class:'hide',style:{padding:'0 10px 6px'}});
  todoEl=h('div',{class:'hide',style:{padding:'0 10px 6px'}});
  dockEl=h('div',{id:'dock'});statusEl=h('div',{class:'status-line hide'});
  const childSessionsEl=h('div',{class:'chat-child-sessions hide'});
  popEl=h('div',{id:'pop',class:'hide'});attsEl=h('div',{class:'atts hide'});
  nokeyEl=h('div',{class:'nokey hide'},h('span',{class:'grow'},O.tr('No models connected.','Модели не подключены.')),h('button',{class:'btn sm',onclick:()=>O.openConnect()},O.icon('key'),O.tr('Connect','Подключить')));
  ta=h('textarea',{rows:1,placeholder:O.tr('Message Liry…','Сообщение Лири…'),oninput:onInput,onclick:onInput,onkeyup:e=>{if(e.key.length>1)onInput()}});
  fileIn=h('input',{type:'file',multiple:true,class:'hide',accept:'image/*,application/pdf,text/*',onchange:onFiles});
  let plusMenu=null;
  const closePlus=()=>{if(plusMenu){plusMenu.remove();plusMenu=null;document.removeEventListener('pointerdown',plusOutside,true)}};
  const plusOutside=e=>{if(plusMenu&&!plusMenu.contains(e.target)&&!plusBtn.contains(e.target))closePlus()};
  const pickFiles=(accept,capture)=>{fileIn.accept=accept;if(capture)fileIn.setAttribute('capture','environment');else fileIn.removeAttribute('capture');try{fileIn.value=''}catch(_){}fileIn.click()};
  const plusBtn=h('button',{class:'attach-btn',title:O.tr('Attach a file','Прикрепить файл'),onclick:()=>{
    if(plusMenu){closePlus();return}
    const md=O.chatModes?O.chatModes():{};
    const row=(icon,label,sub,fn)=>h('button',{class:'plus-row',onclick:()=>{closePlus();fn()}},
      h('span',{class:'plus-ic'},O.icon(icon)),h('span',{class:'plus-txt'},h('b',null,label),sub?h('i',null,sub):null));
    plusMenu=h('div',{class:'plus-menu',role:'menu'},
      row('camera',O.tr('Camera','Камера'),O.tr('Take a photo','Сделать снимок'),()=>pickFiles('image/*',true)),
      row('image',O.tr('Photos','Фото'),O.tr('From the gallery','Из галереи'),()=>{if(O.native&&O.native.pickImage)O.native.pickImage();else pickFiles('image/*')}),
      row('video',O.tr('Videos','Видео'),O.tr('From the gallery','Из галереи'),()=>pickFiles('video/*')),
      row('doc',O.tr('Files','Файлы'),O.tr('Upload to chat: documents and text','Загрузить в чат: документы и текст'),()=>pickFiles('image/*,application/pdf,text/*')),
      O.native&&O.native.pickPath?row('folder',O.tr('File from phone','Файл с телефона'),O.tr('Adds its path, no upload','Добавляет путь, без загрузки'),()=>O.native.pickPath()):null,
      h('div',{class:'plus-sep'}),
      row('bulb',md.school?O.tr('School mode: on','Режим школы: включён'):O.tr('School mode','Режим школы'),null,()=>O.setChatMode('school',!md.school)),
      row('sparkles',md.viz?O.tr('Visualization: on','Визуализация: включена'):O.tr('Visualization','Режим визуализации'),null,()=>O.setChatMode('viz',!md.viz)),
      row('check',O.tr('Favorites','Избранное'),null,()=>O.openFavorites()),
      O.openConnectors?row('plug',O.tr('Connectors','Коннекторы'),null,()=>O.openConnectors()):null);
    comp.append(plusMenu);
    requestAnimationFrame(()=>plusMenu&&plusMenu.classList.add('on'));
    document.addEventListener('pointerdown',plusOutside,true);
  }},O.icon('plus'));
  agentChip=h('button',{class:'hud-pill agent-pill',onclick:()=>O.openAgents()},h('span',null,'Build'),O.icon('chevD'));
  modelChip=h('button',{class:'hud-pill model-pill',onclick:()=>O.openModels()},h('span',null,O.tr('Select model','Выбрать модель')),h('span',{class:'model-capabilities','aria-label':'Model capabilities'}),O.icon('chevD'));
  const micBtn=h('button',{class:'hud-icon-btn mic-btn',title:O.tr('Dictate','Диктовка'),onclick:onMic},O.icon('mic'));
  sendBtn=h('button',{id:'send',onclick:onSend},O.icon('send'));
  const customChips=h('div',{class:'ui-custom-chips'});
  const cbarLeft=h('div',{class:'cbar-left'},plusBtn,agentChip,modelChip,customChips);
  const cbarRight=h('div',{class:'cbar-right'},micBtn,sendBtn);
  const cbarRow=h('div',{class:'cbar-row'},cbarLeft,cbarRight);
  comp=h('div',{id:'composer'},popEl,h('div',{class:'cbox'},nokeyEl,attsEl,ta,cbarRow),fileIn);
  const wrap=h('div',{class:'chat-msgs-wrap',style:{position:'relative',flex:1,minHeight:0,display:'flex',flexDirection:'column'}},msgsEl,jumpEl);
  root.append(wrap,revEl,todoEl,statusEl,dockEl,childSessionsEl,comp);
  if(O.on)O.on('ui_config',()=>{
    renderCustomChips();
    const hub=msgsEl&&msgsEl.querySelector('.empty.hub');if(hub){hub.remove();showEmpty()}
  });
  renderCustomChips();
  // низ столбика действий пересчитывается при ресайзе панели, клавиатуре и смене высоты композера
  const pin=()=>queueStackPins();
  window.addEventListener('resize',pin);
  if(window.visualViewport&&window.visualViewport.addEventListener)window.visualViewport.addEventListener('resize',pin);
  if(window.ResizeObserver){try{const ro=new ResizeObserver(pin);ro.observe(msgsEl);ro.observe(comp)}catch(_){}}
   const closedChildren=new Set(O.store.get('closedChildTabs',[]));
   const closingChildren=new Set();
   const completedChildTimers=new Map();
   bus.on('open',()=>{completedChildTimers.forEach(clearTimeout);completedChildTimers.clear()});
   const scheduleCompletedChildHide=id=>{
     if(!id||completedChildTimers.has(id)||closedChildren.has(id))return;
     completedChildTimers.set(id,setTimeout(()=>{
       completedChildTimers.delete(id);
       if(!S.childSessions?.[id]||S.childSessions[id].parentID!==S.sid)return;
       closedChildren.add(id);
       O.store.set('closedChildTabs',Array.from(closedChildren));
       renderChildSessions();
     },10000));
   };
  const renderChildSessions=()=>{
    childSessionsEl.replaceChildren();
    const children=Object.values(S.childSessions||{}).filter(x=>x&&x.parentID===S.sid&&!closedChildren.has(x.id));
    if(!children.length){childSessionsEl.classList.add('hide');return}
    childSessionsEl.classList.remove('hide');
    const order=children.map(x=>x.id).sort();
    children.sort((a,b)=>((b.time&&b.time.updated)||0)-((a.time&&a.time.updated)||0)).forEach(x=>{
      const full=x.title||x.name||x.agent||'Субагент';
      const name=full.replace(/\s*\(@[^)]+\s+subagent\)$/i,'').trim()||full;
      const chars=Array.from(name),short=chars.length>11?chars.slice(0,10).join('')+'…':name;
       const st=S.status[x.id]?.type,active=st&&st!=='idle';
       const status=st==='retry'?'Повтор':active?'В работе':st?'Завершено':'Нет статуса';
       if(active&&completedChildTimers.has(x.id)){
         clearTimeout(completedChildTimers.get(x.id));
         completedChildTimers.delete(x.id);
       }else if(st==='idle')scheduleCompletedChildHide(x.id);
      const closeTab=async()=>{
        const id=x.id;
        if(!id||id===S.sid||x.parentID!==S.sid||closingChildren.has(id)||closedChildren.has(id))return;
        const type=S.status[id]?.type;
        if(type&&type!=='idle'){
          closingChildren.add(id);
          try{
            if(await api('POST','/session/'+id+'/abort',{})===false)throw new Error();
          }catch(e){
            O.toast(O.tr('Could not stop child session','Не удалось остановить дочернюю сессию')+(e?.message?': '+e.message:''));
            return;
          }finally{closingChildren.delete(id)}
        }
        closedChildren.add(id);
        O.store.set('closedChildTabs',Array.from(closedChildren));
        renderChildSessions();
      };
      childSessionsEl.append(h('div',{class:'chat-child-chip'},
        h('button',{class:'child-open',title:full,'aria-label':full+' · '+status,onclick:()=>openChild(x.id)},
          active?h('i',{class:'spin'}):O.icon(st?'check':'bot'),h('span',null,(children.length>1?order.indexOf(x.id)+1+' · ':'')+short),O.icon('chevR')),
        h('button',{class:'child-close',title:'Закрыть сессию','aria-label':'Закрыть сессию: '+full,onclick:closeTab},O.icon('x'))));
    });
  };
   bus.on('sessions',renderChildSessions);bus.on('session',renderChildSessions);bus.on('open',renderChildSessions);
   bus.on('status',sid=>{if(S.childSessions?.[sid]?.parentID===S.sid){if(S.status[sid]?.type==='idle')scheduleCompletedChildHide(sid);renderChildSessions()}});
   bus.on('idle',sid=>{if(S.childSessions?.[sid]?.parentID===S.sid){scheduleCompletedChildHide(sid);renderChildSessions()}});
  renderChildSessions();
  bus.on('open',()=>{renderAll();if(pending)showPending()});
  // отправить готовый ответ из кнопки-предложения, не трогая набранный черновик
  O.sendQuick=text=>{if(busy()||pending){O.toast('Подождите, Лири ещё отвечает');return false}const draft=ta.value;ta.value=text;onSend();ta.value=draft;onInput();return true};
  O.chatBar&&setTimeout(O.chatBar,0);
  bindMessages();
  bus.on('status',sid=>{if(sid===S.sid){renderStatus();updateSend();refreshStatusLine();if(queuedFollowup&&!busy()&&!followupTimer){const q=queuedFollowup;queuedFollowup=null;followupTimer=setTimeout(()=>{followupTimer=0;if(S.sid!==q.sid){queuedFollowup=q;return}if(ta.value.trim()||atts.length||pathAtts.length){q.text=[q.text,ta.value.trim()].filter(Boolean).join('\n\n');q.atts=q.atts.concat(atts);q.paths=q.paths.concat(pathAtts)}ta.value=q.text;atts=q.atts;pathAtts=q.paths;renderAtts();onInput();onSend({followup:true})},80)}}});
  bus.on('idle',sid=>{if(sid===S.sid&&queuedFollowup&&!followupTimer){const q=queuedFollowup;queuedFollowup=null;followupTimer=setTimeout(()=>{followupTimer=0;if(S.sid!==q.sid){queuedFollowup=q;return}ta.value=[q.text,ta.value.trim()].filter(Boolean).join('\n\n');atts=q.atts.concat(atts);pathAtts=q.paths.concat(pathAtts);renderAtts();onInput();onSend({followup:true})},140)}});
  let game;
  const syncGame=()=>{
    const last=O.visibleMsgs(S.sid).slice().reverse().find(m=>m.info.role==='user');
    const text=last?.parts.filter(p=>p.type==='text').map(p=>p.text).join(' ')||'';
    const model=S.model&&O.modelInfo(S.model.providerID,S.model.modelID);
    const image=model?.modalities?.output?.includes('image')||/^(?:пожалуйста,? )?(нарисуй|создай (?:мне )?(?:изображение|картин|фото|логотип)|сгенерируй (?:мне )?(?:изображение|картин|фото|логотип)|draw |generate (?:an? )?(image|photo|picture))/i.test(text.trim());
    if(!busy()||!image){game?.remove();game=null;return}
    if(!game){game=O.imageGame();msgsEl.append(game);scrollEnd()}
  };
  bus.on('status',sid=>{if(sid===S.sid)syncGame()});
  bus.on('open',()=>{game?.remove();game=null;syncGame()});
  bus.on('perm',renderDock);bus.on('todo',sid=>{if(sid===S.sid)renderTodos()});
  bus.on('session',()=>{const k=revisionKey();if(k!==revKey)renderAll();else renderRevert()});
  bus.on('sessions',()=>{renderRevert();const hub=msgsEl&&msgsEl.querySelector('.empty.hub');if(hub)renderHubChildren(hub)});
  bus.on('session',()=>{const hub=msgsEl&&msgsEl.querySelector('.empty.hub');if(hub)renderHubChildren(hub)});
  let lastAct=Date.now(),stuckEl=null;
  const clearStuck=()=>{if(stuckEl){stuckEl.remove();stuckEl=null}};
  ['msg','part','status','perm','todo','session','sessions','meta'].forEach(n=>bus.on(n,()=>{lastAct=Date.now();clearStuck()}));
  // After 500 s without any event the run is interrupted and the agent is told to check its last command.
  const nudgeAgent=async sid=>{
    try{await api('POST','/session/'+sid+'/abort',{})}catch(e){}
    await new Promise(r=>setTimeout(r,1500));
    const text='[watchdog] No output for more than 8 minutes. The last command most likely hung or failed. Check it: if a process is still running, find it with ps and kill it, read its exit code or log, report in one line what happened, then continue with a non-interactive command that has an explicit timeout.';
    const mid=O.mid();
    const m=O.upsertMsg({id:mid,sessionID:sid,role:'user',time:{created:Date.now()},agent:S.agent,model:S.model});m.local=true;
    m.parts=[{id:'prt_local0',sessionID:sid,messageID:mid,type:'text',text}];bus.emit('msg',sid,m);scrollEnd(true);
    await api('POST','/session/'+sid+'/prompt_async',{messageID:mid,agent:S.agent,model:S.model,variant:S.variant||undefined,parts:[{type:'text',text}]},{timeout:30000});
  };
  setInterval(()=>{
    if(!busy()){lastAct=Date.now();clearStuck();return}
    if(stuckEl||Date.now()-lastAct<500000)return;
    const sid=S.sid;
    if(wdNudges>=2){
      stuckEl=h('div',{class:'stuck-banner'},h('div',{class:'stuck-ic'},O.icon('alert')),
        h('div',{class:'grow'},h('b',null,O.tr('The agent is still silent','Агент по-прежнему молчит')),h('span',{class:'mut s'},O.tr('It was already nudged twice.','Его уже дважды дёргали.'))),
        h('button',{class:'btn sm dng',onclick:async()=>{try{await api('POST','/session/'+sid+'/abort',{})}catch(e){O.toast(e.message)}lastAct=Date.now();clearStuck()}},O.tr('Interrupt','Прервать')));
      comp.insertBefore(stuckEl,comp.firstChild);return}
    wdNudges++;
    stuckEl=h('div',{class:'stuck-banner'},h('div',{class:'stuck-ic'},O.icon('alert')),
      h('div',{class:'grow'},h('b',null,O.tr('Silent for 8+ minutes','Тишина больше 8 минут')),h('span',{class:'mut s'},O.tr('The run was interrupted and the agent is checking its command.','Запуск прерван, агент проверяет свою команду.'))));
    comp.insertBefore(stuckEl,comp.firstChild);
    nudgeAgent(sid).catch(e=>O.toast(e.message,4000));
    setTimeout(()=>{lastAct=Date.now();clearStuck()},6000);
  },5000);
  bus.on('meta',updateChips);bus.on('conn',updateChips);
  O.on('picked_path',async d=>{if(!d)return;if(!d.ok){O.toast(d.error||O.tr('Could not attach file','Не удалось прикрепить файл'),3500);return}
    const name=d.name||O.basename(d.path);
    const isImg=/\.(png|jpe?g|webp|gif|bmp|avif|heic)$/i.test(name);
    if(isImg&&O.native&&O.native.readDataUrl){
      try{
        const r=await O.native.readDataUrl(d.path);
        if(r&&r.ok&&r.data){if(addImageAttachment(name,r.mime||'image/jpeg',r.data,d.size)){O.toast(O.tr('Attached: ','Прикреплено: ')+name,1800);return}}
        if(r&&!r.ok){O.toast(O.tr('Could not attach image: ','Не удалось прикрепить изображение: ')+(r.err||''),3500);O.attachPath(d.path,name,d.size);return}
      }catch(e){O.toast(e.message||O.tr('Could not attach image','Не удалось прикрепить изображение'),3500);O.attachPath(d.path,name,d.size);return}
    }
    O.attachPath(d.path,name,d.size);O.toast(O.tr('Attached: ','Прикреплено: ')+name,1800)});
  O.on('picked_image',d=>{if(!d)return;if(!d.ok||!d.data){O.toast((d&&d.error)||O.tr('Could not attach image','Не удалось прикрепить изображение'),3500);return}
    const name=d.name||'image';if(addImageAttachment(name,d.mime||'image/jpeg',d.data,d.size))O.toast(O.tr('Attached: ','Прикреплено: ')+name,1800)});
  bus.on('serror',p=>{if(p&&(!p.sessionID||p.sessionID===S.sid)){const e=p.error;const t=e&&(e.data&&e.data.message||e.name);if(t&&e.name!=='MessageAbortedError'){
    if(/quota|usage.?limit|rate.?limit|limit\s+reached|insufficient|exceeded|credit|balance|funds|\b429\b/i.test(String(t))){
      const st=S.status[p.sessionID];
      if((st&&st.type==='retry')||warpRetryJobs.has(p.sessionID))return;
      O.notifyLimit(O.tr('Limit Reached','Лимит исчерпан'),O.tr('Free quota limit reached.','Бесплатные лимиты закончились.'));
      O.showQuotaAccountModal(t);
    }
    else O.toast(t,4000)}}});
  O.on('voice',d=>{if(voiceOv||O.voiceChatActive)return;if(d&&d.text){ta.value=(ta.value?ta.value+' ':'')+d.text;onInput();ta.focus()}});
  if(O.on)O.on('warp_rotated',async d=>{
    const job=warpRetryJobs.get(d&&d.sessionID);
    if(!job)return;
    if(!d.ok){O.toast(d.message||O.tr('WARP rotation failed','Не удалось сменить IP через WARP'),5000);return}
    await waitForWarpIdle(job);
  });
  updateChips();renderAll();
};
async function retryAfterWarp(job){
  if(S.sid!==job.sid||warpRetryJobs.get(job.sid)!==job)return;
  warpRetryJobs.delete(job.sid);
  try{
    await api('POST','/session/'+job.sid+'/prompt_async',job.body,{timeout:30000});
    O.toast(O.tr('IP changed; retrying the request','IP изменён, повторяем запрос'),2500);
  }catch(e){O.toast(e.message||String(e),5000)}
}
async function waitForWarpIdle(job,attempt=0){
  if(S.sid!==job.sid||warpRetryJobs.get(job.sid)!==job)return;
  const status=S.status[job.sid]?.type;
  if(status!=='busy'&&status!=='retry'){await retryAfterWarp(job);return}
  if(attempt>=150){warpRetryJobs.delete(job.sid);O.toast(O.tr('The session stayed busy; retry was not sent','Сессия не освободилась, запрос не повторён'),5000);return}
  setTimeout(()=>waitForWarpIdle(job,attempt+1),1200);
}
O.notifyLimit=(title,text)=>{
  if(O.voiceChatActive)return;   // no quota sound/notification over the voice screen (the error stays in chat)
  try{if(window.OC&&OC.testSound)OC.testSound('quota')}catch(_){}
  try{if(O.native&&O.native.notify)O.native.notify('quota',title||O.tr('Limit Reached','Лимит исчерпан'),text||O.tr('Free quota limit reached.','Бесплатные лимиты закончились.'))}catch(_){}
};
// Автопрокрутка не спорит с пальцем: любое движение вверх сразу отключает её,
// включается снова только когда человек сам вернулся вниз (или нажал стрелку).
let lastTop=0,touching=false,touchY=0;
const gapBottom=()=>msgsEl.scrollHeight-msgsEl.scrollTop-msgsEl.clientHeight;
function onMsgsScroll(){
  const top=msgsEl.scrollTop,gap=gapBottom();
  if(gap<4)stick=true;else if(top<lastTop-1)stick=false;else if(top>lastTop+1&&gap<80)stick=true;
  lastTop=top;jumpEl.classList.toggle('hide',stick||gap<80||!msgsEl.querySelector('.msg'));if(O.syncMsgFade)O.syncMsgFade();queueStackPins()}
function watchFinger(el){
  el.addEventListener('touchstart',e=>{touching=true;touchY=e.touches[0].clientY},{passive:true});
  el.addEventListener('touchmove',e=>{const y=e.touches[0].clientY;if(y>touchY+2)stick=false;touchY=y},{passive:true});
  const end=()=>{touching=false};
  el.addEventListener('touchend',end,{passive:true});el.addEventListener('touchcancel',end,{passive:true});
  el.addEventListener('wheel',e=>{if(e.deltaY<0)stick=false},{passive:true})}
function bindMessages(){
  const update=(sid,m,p)=>{
    if(sid!==S.sid)return;
    if(!m)return renderAll();
    const node=p&&msgEls.get(m.info.id)?._parts?.get(p.id);
    if(node&&node._p.type===p.type&&m.info.role==='assistant'&&node._p.messageID===p.messageID){
      if(p.type==='reasoning'&&showPart(m,p)&&node._end===p.time?.end){
        node._p=p;sched(node,()=>renderR(node,node._d.lastChild));return;
      }
      if(p.type==='tool'&&node._status===p.state?.status){
        node._p=p;sched(node,()=>fillTool(node,node._p));return;
      }
      if(p.type==='text'){
      node._p=p;
      if(node._t!==p.text)sched(node,()=>{render(node);if(statusEl._k||!node._t?.trim())renderStatus();if(m.info.time?.completed)updateResponseMetrics(msgEls.get(m.info.id),m)});
      return;
      }
    }
    ensureMsg(m);
    if(busy()||statusEl._k)renderStatus();
    if(stick)scrollEnd();
  };
  bus.on('msg',(sid,m)=>update(sid,m));
  bus.on('part',update);
  bus.on('msg-removed',sid=>{if(sid===S.sid)renderAll()});
  bus.on('part-removed',(sid,m)=>update(sid,m));
}
let scrollFrame=0;
const scrollEnd=f=>{if(f)stick=true;if(scrollFrame)return;scrollFrame=requestAnimationFrame(()=>{
  scrollFrame=0;if(!stick||touching)return;
  const bottom=Math.max(0,msgsEl.scrollHeight-msgsEl.clientHeight);
  if(Math.abs(msgsEl.scrollTop-bottom)>1)msgsEl.scrollTop=bottom;
  lastTop=bottom;jumpEl.classList.add('hide')
})};
const revisionKey=()=>{const s=cur();return s&&s.revert?s.revert.messageID:''};

let shownSid=null;
function renderAll(){
  // перерисовка того же чата (переподключение, синхронизация) не должна уносить читающего вниз
  const keep=shownSid===S.sid&&!stick&&msgsEl.childElementCount?msgsEl.scrollTop:null;shownSid=S.sid;
  timers.forEach(clearTimeout);timers.clear();
  msgsEl.innerHTML='';msgEls.clear();partEls.clear();revKey=revisionKey();
  let list=S.sid?O.visibleMsgs(S.sid):[];
  if(!list.length&&pending)list=[pending];          // чат ещё создаётся — сообщение уже на экране
  if(!list.length)showEmpty();else{if(chatRoot)chatRoot.classList.remove('is-empty','chat-launching');const fr=document.createDocumentFragment();list.forEach(m=>{const e=buildMsg(m);fr.append(e)});msgsEl.append(fr)}
  if(keep!=null){msgsEl.scrollTop=keep;lastTop=keep}else scrollEnd(true);
  renderDock();renderStatus();renderRevert();renderTodos();updateSend();updateChips()}
function showEmpty(){
  if(chatRoot)chatRoot.classList.add('is-empty');
  const hr=new Date().getHours();
  const hello=hr<5?O.tr('Good night','Доброй ночи'):hr<12?O.tr('Good morning','Доброе утро'):hr<18?O.tr('Good afternoon','Добрый день'):O.tr('Good evening','Добрый вечер');
  const pr=O.profile&&O.profile(),name=pr&&pr.name&&!/^(dev|liry)$/i.test(pr.name)?', '+pr.name:'';
  const put=t=>{ta.value=t;onInput();ta.focus();ta.setSelectionRange(t.length,t.length)};
  const defaults=IDEAS.slice(0,4).map((idea,i)=>({id:'idea_'+i,action:'prompt',icon:idea[0],label:idea[1],sub:idea[2],text:idea[3]}));
  const ideas=O.uiConfigItems?O.uiConfigItems('home',defaults):defaults;
  const cards=ideas.map((idea,i)=>h('button',{class:'hub-card',style:{animationDelay:(80+i*60)+'ms'},onclick:()=>{
    if(idea.action==='prompt')put(idea.text||idea.target||'');else O.uiAction&&O.uiAction(idea);
  }},h('span',{class:'hub-ic'},O.icon(idea.icon||'zap')),h('b',null,idea.label||idea.title||idea.id),idea.sub?h('span',null,idea.sub):null));
  const hub=h('div',{class:'empty hub'},
    h('div',{class:'hub-hello'},h('div',{class:'hub-title'},hello+name),h('div',{class:'hub-sub'},O.tr('What shall we build?','Что сделаем?'))),
    h('div',{class:'hub-grid'},cards));
  msgsEl.append(hub);
  renderHubChildren(hub);
  if(!O.uiConfig||!Array.isArray(O.uiConfig().home))rotateIdeas(cards)}
function renderHubChildren(hub){
  if(!hub||!hub.isConnected)return;
  const old=hub.querySelector('.hub-children');if(old)old.remove();
  const children=Object.values(S.childSessions||{}).filter(x=>x&&x.parentID===S.sid);
  if(!children.length)return;
  const poster=(window.OCM_LIRY_ASSETS&&window.OCM_LIRY_ASSETS.poster)||'';
  const list=h('div',{class:'hub-children'},h('div',{class:'hub-child-label'},O.tr('Subagent sessions','Сессии субагентов')));
  children.sort((a,b)=>((b.time&&b.time.updated)||0)-((a.time&&a.time.updated)||0)).forEach(x=>{
    const model=x.model&&x.model.modelID||x.modelID||x.agent||O.tr('Subagent','Субагент');
    list.append(h('button',{class:'hub-child',onclick:()=>openChild(x.id)},
      poster?h('img',{class:'hub-child-ava',src:poster,alt:'',draggable:false}):h('span',{class:'hub-child-ava'},O.icon('bot')),
      h('span',{class:'hub-child-info'},h('b',null,x.title||x.name||O.tr('Subagent session','Сессия субагента')),h('span',null,model)),
      O.icon('chevR','chev')));
  });
  const grid=hub.querySelector('.hub-grid');hub.insertBefore(list,grid||null);
}
// идеи проектов на главном: раз в 15 секунд карточки мигают и предлагают другое
const IDEAS=[
  ['plus','Новый проект','С идеи','Создай новый проект: '],
  ['bug','Найти ошибки','Проверить и починить','Проверь проект, найди ошибки и исправь их'],
  ['globe','Сделать сайт','С предпросмотром','Сделай сайт: '],
  ['bulb','Объяснить','Как всё устроено','Объясни, как устроен этот проект'],
  ['cube','Игра «Змейка»','Играть на телефоне','Сделай игру «Змейка» с управлением свайпами и покажи предпросмотр'],
  ['chat','Telegram-бот','Отвечает сам','Сделай Telegram-бота: '],
  ['code','Калькулятор','Красивый и быстрый','Сделай красивый калькулятор как веб-приложение и покажи предпросмотр'],
  ['cloud','Погода','Прогноз на неделю','Сделай приложение погоды с прогнозом на неделю и покажи предпросмотр'],
  ['check','Трекер привычек','Каждый день','Сделай трекер привычек с отметками по дням и покажи предпросмотр'],
  ['palette','Портфолио','Сайт о себе','Сделай сайт-портфолио обо мне. Сначала спроси, что в нём показать'],
  ['list','Заметки','С поиском','Сделай приложение заметок с поиском и покажи предпросмотр'],
  ['zap','Платформер','Маленькая игра','Сделай 2D-платформер на canvas с сенсорным управлением и покажи предпросмотр'],
  ['flask','Викторина','Проверить себя','Сделай викторину на тему: '],
  ['image','Галерея','Фото красиво','Сделай галерею для моих фото с плавным просмотром'],
  ['terminal','Скрипт-помощник','Убрать рутину','Напиши скрипт, который делает за меня: '],
  ['shield','Генератор паролей','Надёжные пароли','Сделай генератор паролей и покажи предпросмотр']
];
function paintIdea(card,idea){card._idea=idea;card.textContent='';card.append(h('span',{class:'hub-ic'},O.icon(idea[0])),h('b',null,idea[1]),h('span',null,idea[2]))}
let ideaTimer=null,ideaAt=4;
function rotateIdeas(cards){
  clearInterval(ideaTimer);
  ideaTimer=setInterval(()=>{
    if(!cards[0].isConnected){clearInterval(ideaTimer);return}
    if(document.hidden)return;
    cards.forEach((card,i)=>{const next=IDEAS[ideaAt++%IDEAS.length];setTimeout(()=>{
      card.classList.remove('idea-blink');void card.offsetWidth;card.classList.add('idea-blink');
      setTimeout(()=>paintIdea(card,next),420)},i*160)});
  },15000);
}
function renderCustomChips(){
  const box=chatRoot&&chatRoot.querySelector('.ui-custom-chips');if(!box)return;
  box.textContent='';
  const items=O.uiConfigItems?O.uiConfigItems('chips',[]):[];
  items.forEach(item=>box.append(h('button',{class:'hud-pill ui-agent-chip',title:item.title||item.label||item.id,onclick:()=>O.uiAction&&O.uiAction(item)},
    item.icon?O.icon(item.icon):null,h('span',null,item.label||item.id))));
}
const isCompactionMsg=m=>!!(m&&m.info&&(m.info.mode==='compaction'||m.info.summary===true));
function ensureMsg(m){
  if(!m||!m.info)return;
  const rv=revisionKey();if(rv&&m.info.id>=rv)return;
  let el=msgEls.get(m.info.id);
  if(!el){const e=msgsEl.querySelector('.empty');if(e)e.remove();if(chatRoot)chatRoot.classList.remove('is-empty');el=buildMsg(m);el.classList.add('msg-new');
    let before=null;for(const c of msgsEl.children){if(c.dataset.id&&c.dataset.id>m.info.id){before=c;break}}
    msgsEl.insertBefore(el,before);
    const prev=el.previousElementSibling; // новый вопрос: строка прошлого ответа больше не «живая»
    if(m.info.role==='user'&&prev&&prev.classList.contains('assistant')){const pm=O.visibleMsgs(S.sid).find(x=>x.info.id===prev.dataset.id);if(pm)updateStatusLine(prev,pm)}}
  else if(!isCompactionMsg(m)){syncParts(el,m);metaUpdate(el,m)}}
function buildMsg(m){
  const el=h('div',{class:'msg '+m.info.role,'data-id':m.info.id},h('div',{class:'m-body'}),h('div',{class:'m-meta'}));
  if(isCompactionMsg(m)){el.classList.add('context-compaction');el.firstChild.textContent=O.tr('Context compacted','Контекст сжат');el.lastChild.textContent='';el._compaction=true;msgEls.set(m.info.id,el);return el}
  // нажатие или долгое нажатие на сообщение открывает меню с реакциями
  const skip='a,button,summary,input,textarea,pre,img,video,.codeblock,.st-line,.ocm-media-card,.m-meta,.lc-viz,.lc-choices,.att-grid,.ig-card,.ig-prompt';
  const tap=e=>{if(e.target.closest(skip)||(getSelection&&String(getSelection()).length))return;e.preventDefault();msgActions(m)};
  el.addEventListener('click',tap);el.addEventListener('contextmenu',tap);
  msgEls.set(m.info.id,el);syncParts(el,m);metaUpdate(el,m);return el}
function showPart(m,p){
  if(m.info.role==='user')return(p.type==='text'&&!p.synthetic&&!p.ignored)||p.type==='file'||p.type==='agent';
  switch(p.type){case'text':case'imagegen':return true;case'reasoning':{if(!S.opts.thinking)return false;const t=p.text||p.reasoning||p.thinking||'';return String(t).trim()!==''||!(p.time&&p.time.end)}case'agent':case'tool':case'file':case'patch':case'retry':case'compaction':return true}return false}
function syncParts(el,m){
  if(el._compaction||el.classList.contains('context-compaction'))return;
  const body=el.firstChild,parts=el._parts||(el._parts=new Map()),keep=new Set();
  el._actions=[];el._order=[];
  let next=body.firstChild;
  for(const p of m.parts){
    if(!showPart(m,p)||keep.has(p.id))continue;
    keep.add(p.id);
    let pe=parts.get(p.id);const fresh=!pe;
    if(fresh){pe=h('div',{class:'part','data-pid':p.id});parts.set(p.id,pe);partEls.set(p.id,pe)}
     const action=m.info.role==='assistant'&&!['text','imagegen','reasoning'].includes(p.type);
    el._order.push(pe);
    if(action)el._actions.push(pe);
    else{
      if(next===el._stack)next=next?.nextSibling;
      if(next!==pe)body.insertBefore(pe,next);
      next=pe.nextSibling;
    }
    fillPart(pe,p,m,fresh);
    if(action)pe.classList.add('tool-stack-action');
  }
  for(const [id,node] of parts)if(!keep.has(id)){
    clearTimeout(timers.get(node));timers.delete(node);parts.delete(id);node.remove();
    if(partEls.get(id)===node)partEls.delete(id);
  }
  O.reactPaint&&O.reactPaint(el,m)}
const expandedTurns=new Set();
// Столбик действий агента держится у низа видимой области чата (sticky в CSS).
// Класс is-pinned пересчитывается на скролле, ресайзе панели и клавиатуре.
let pinRaf=0;
const raf=fn=>{const f=window.requestAnimationFrame||(cb=>setTimeout(cb,16));return f(fn)};
function syncStackPins(){
  pinRaf=0;
  try{
    if(!msgsEl||typeof msgsEl.getBoundingClientRect!=='function')return;
    const stacks=[...msgsEl.querySelectorAll('.tool-stack')];
    // К низу привязан только столбик последнего хода: иначе стеки разных ходов
    // накладываются друг на друга в одной точке.
    stacks.forEach((s,i)=>s.classList.toggle('is-live',i===stacks.length-1));
    const mr=msgsEl.getBoundingClientRect();
    if(!mr||!mr.height)return;
    stacks.forEach(s=>{
      if(typeof s.getBoundingClientRect!=='function')return;
      const sr=s.getBoundingClientRect();
      s.classList.toggle('is-pinned',!!sr&&sr.height>0&&sr.bottom>=mr.bottom-14&&sr.top<mr.bottom);
    });
  }catch(_){}
}
function queueStackPins(){if(!pinRaf)pinRaf=raf(syncStackPins)}
O.syncStackPins=queueStackPins;
function syncStack(turn){
  const owners=turn.msgs.map(x=>msgEls.get(x.info.id)).filter(Boolean);
  const actions=owners.flatMap(e=>e._actions||[]);
  const host=owners.find(e=>e._actions?.length);
  let stack=owners.find(e=>e._stack)?._stack;
  for(const e of owners)if(e._stack&&e!==host){
    if(e._stack!==stack||!host)e._stack.remove();
    e._stack=null;
  }
  if(!host)return;
  if(!stack){
    const key=JSON.stringify([S.sid,turn.msgs[0].info.id]);
    stack=h('div',{class:'tool-stack'+(expandedTurns.has(key)?' expanded':'')});
    const head=h('button',{class:'tool-stack-head','aria-expanded':String(expandedTurns.has(key)),onclick:()=>{
      const on=stack.classList.toggle('expanded');
      if(on)expandedTurns.add(key);else expandedTurns.delete(key);
      head.setAttribute('aria-expanded',String(on));
    }},O.icon('terminal'),h('span',{class:'grow'}),h('span',{class:'tool-stack-state'}),h('span',{class:'stack-state-text'}),O.icon('chevR','chev'));
    stack.append(head,h('div',{class:'tool-stack-list'}));
  }
  host._stack=stack;
  const body=host.firstChild,list=stack.lastChild;
  const after=host._order.slice(host._order.indexOf(actions[0])+1).find(n=>n.parentNode===body)||body.querySelector(':scope>.errbox,:scope>.st-line,:scope>.status-line,:scope>.response-metrics');
  if(stack.parentNode!==body||stack.nextSibling!==after)body.insertBefore(stack,after);
  let next=list.firstChild,running=0,errors=0;
  for(const node of actions){
    if(next!==node)list.insertBefore(node,next);
    next=node.nextSibling;
    const p=node._p,status=p.state?.status;
    if(status==='running'||status==='pending'||(p.type==='reasoning'&&!p.time?.end))running++;
    if(toolFailed(p)||p.type==='retry')errors++;
  }
  while(next){const old=next;next=next.nextSibling;old.remove()}
  const key=[actions.length,running,errors].join(':');
  if(stack._summary===key)return;
  stack._summary=key;
  stack.classList.toggle('has-error',!!errors);stack.classList.toggle('is-running',!!running);
  stack.querySelector('.grow').textContent='Действия агента · '+actions.length;
  stack.querySelector('.stack-state-text').textContent=[running?'В работе: '+running:'',errors?'Ошибки: '+errors:''].filter(Boolean).join(' · ')||'Готово';
  const icon=stack.querySelector('.tool-stack-state');
  icon.className='tool-stack-state '+(errors?'err':running?'active':'ok');
  icon.replaceChildren(running?h('span',{class:'spin'}):O.icon(errors?'alert':'check'));
  queueStackPins();
}
function fillPart(el,p,m,fresh){
  el._p=p;
  switch(p.type){
  case'imagegen':O.imggen.fill(el,p);break;
  case'text':
    if(m.info.role==='user'){el.className='part p-user';if(el._t!==p.text){el._t=p.text;O.renderUserText(el,p.text)}}
    else{el.className='part p-text';const lm=O.visibleMsgs(S.sid).slice(-1)[0];el._anim=busy()&&lm&&lm.info.id===m.info.id;
      if(fresh||m.info.time?.completed){clearTimeout(timers.get(el));timers.delete(el);render(el)}
      else if(el._t!==p.text)sched(el,()=>render(el))}break;
  case'reasoning':{
     el.className='part think';
     const run=!(p.time&&p.time.end),wasRun=el._thinkingRun;
     if(!el._d){
         const remembered=O.store&&O.store.get?O.store.get('thinkingExpanded',false)===true:false;
         const initiallyOpen=remembered;
         const summary=h('button',{type:'button',class:'thinking-summary','aria-expanded':String(initiallyOpen),onclick:e=>{e.preventDefault();const on=!el._d.hasAttribute('open');if(on)el._d.setAttribute('open','');else el._d.removeAttribute('open');el._summary.setAttribute('aria-expanded',String(on));if(O.store&&O.store.set)O.store.set('thinkingExpanded',on)}},h('span',{class:'thinking-dot','aria-hidden':'true'}),h('span',null,O.tr('Thinking','Думает')),h('span',{class:'thinking-chevron','aria-hidden':'true'}));
         el._summary=summary;
        el._d=h('details',{class:'thinking-status',open:initiallyOpen},
         summary,
         h('div',{class:'thinking-note'},O.tr('Private reasoning is hidden.','Приватные рассуждения скрыты.')));
       el.append(el._d);
     }
     // The only content exposed for a private part is this neutral status.
         if(!run&&wasRun&&!((O.store&&O.store.get)&&O.store.get('thinkingExpanded',false)===true)){el._d.removeAttribute('open');el._summary.setAttribute('aria-expanded','false')}
     el._thinkingRun=run;el._end=p.time?.end;break}
  case'tool':{const st=p.state||{};
    if(fresh)el._openKey=JSON.stringify([S.sid,m.info.id,p.id]);
    if(st.status==='running'&&p.tool==='bash'&&!el._auto){el._auto=1;open.add(el._openKey)}else if(st.status!=='running'&&el._auto===1){el._auto=2;open.delete(el._openKey)}
    if(fresh||el._state!==st||el._status!==st.status){clearTimeout(timers.get(el));timers.delete(el);fillTool(el,p)}
    el._state=st;el._status=st.status;break}
  case'file':{el.className='part fchips';
    const mediaSrc=p.url||p.uri||'';
    const fname=p.filename||p.name||O.basename(String(mediaSrc).split('?')[0])||'file';
    const isImg=(p.mime||'').startsWith('image/')||/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(mediaSrc||fname);
    if(isImg&&mediaSrc&&el._src===mediaSrc)break;
    el.textContent='';el._src=mediaSrc;
    if(isImg&&mediaSrc&&O.renderMediaCard){
      el.append(O.renderMediaCard({rawSrc:mediaSrc,caption:p.description||p.caption||'',filename:fname,userPhoto:m.info.role==='user'}));
    }else if(isImg&&mediaSrc){
      el.append(h('img',{class:'thumb',src:mediaSrc}));
    }else if(mediaSrc&&O.renderFileCard&&!/^data:/i.test(mediaSrc)&&!/directory/i.test(p.mime||'')&&!mediaSrc.replace(/[?#].*$/,'').endsWith('/')){
      el.append(O.renderFileCard({path:mediaSrc,filename:p.filename||p.name,compact:m.info.role==='user'}));
    }else{
      el.append(h('span',{class:'chip'},O.fileIcon(fname),h('span',null,fname)));
    }
    break}
  case'agent':el.className='part fchips';el.textContent='';el.append(h('span',{class:'chip'},O.icon('bot'),h('span',null,'@'+p.name)));break;
  case'patch':el.className='part';el.textContent='';el.append(h('span',{class:'chip'},O.icon('edit'),h('span',null,'Изменено файлов: '+((p.files||[]).length))));break;
  case'retry':el.className='part warn s';el.textContent='Повтор: '+((p.error&&p.error.data&&p.error.data.message)||'запрос не удался');break;
  case'compaction':el.className='part sep';el.textContent='Контекст сжат';break}}
function countDiffLines(txt){
  let a=0,d=0;
  String(txt||'').split('\n').forEach(l=>{
    if(l.startsWith('+')&&!l.startsWith('+++'))a++;
    else if(l.startsWith('-')&&!l.startsWith('---'))d++;
  });
  return{a,d};
}
function countOps(ops){
  let a=0,d=0;
  for(const o of ops||[]){
    if(o[0]==='+')a++;
    else if(o[0]==='-')d++;
  }
  return{a,d};
}
function getMsgDiff(m){
  let patchA=0,patchD=0,patchFound=false;
  let toolA=0,toolD=0,toolFound=false;
  for(const p of m.parts){
    if(p.type==='patch'){
      patchFound=true;
      let fileA=0,fileD=0,hasFiles=false;
      if(Array.isArray(p.files)){
        p.files.forEach(f=>{
          if(typeof f.additions==='number'){fileA+=f.additions;hasFiles=true}
          if(typeof f.deletions==='number'){fileD+=f.deletions;hasFiles=true}
        });
      }
      if(hasFiles){patchA+=fileA;patchD+=fileD}
      else if(p.diff){
        const c=countDiffLines(p.diff);patchA+=c.a;patchD+=c.d;
      }
    }
    if(p.type==='tool'){
      const st=p.state||{},md=st.metadata||p.metadata||{},i=st.input||{};
      let counted=false;
      const diff=md.diff||p.diff;
      if(typeof diff==='string'&&diff){const c=countDiffLines(diff);toolA+=c.a;toolD+=c.d;counted=true}
      else if(p.tool==='edit'&&i.oldString!=null){const c=countOps(O.diffOps(String(i.oldString),String(i.newString||'')));toolA+=c.a;toolD+=c.d;counted=true}
      else if(p.tool==='write'&&typeof i.content==='string'){toolA+=i.content.replace(/\n$/,'').split('\n').length;counted=true}
      else if((p.tool==='patch'||p.tool==='apply_patch')&&typeof i.patch==='string'){const c=countDiffLines(i.patch);toolA+=c.a;toolD+=c.d;counted=true}
      if(counted)toolFound=true;
    }
  }
  if(patchFound&&(patchA>0||patchD>0||!toolFound))return{added:patchA,deleted:patchD,found:patchFound};
  if(toolFound)return{added:toolA,deleted:toolD,found:true};
  return{added:0,deleted:0,found:false};
}

O.showMessageDiff=async m=>{
  const collect=parts=>{
    const items=[];
    for(const p of parts||[]){
      if(p.type==='patch'){
        if(typeof p.diff==='string'&&p.diff.trim())items.push({name:(p.files&&p.files[0]&&(p.files[0].file||p.files[0].filename))||'patch',diff:p.diff});
        else if(Array.isArray(p.files))p.files.forEach(f=>{
          if(typeof f.before==='string'||typeof f.after==='string')items.push({name:f.file||f.filename||'file',ops:O.diffOps(f.before||'',f.after||'')});
          else if(typeof f.additions==='number'||typeof f.deletions==='number')items.push({name:f.file||f.filename||'file',note:(f.additions?'+'+f.additions+' ':'')+(f.deletions?'-'+f.deletions:'')});
        });
      }else if(p.type==='tool'){
        const st=p.state||{},md=st.metadata||p.metadata||{},i=st.input||{};
        const diff=md.diff||p.diff;
        if(typeof diff==='string'&&diff.trim())items.push({name:i.filePath||i.path||i.filename||p.tool||'diff',diff});
        else if(p.tool==='edit'&&i.oldString!=null)items.push({name:i.filePath||i.path||'edit',ops:O.diffOps(String(i.oldString),String(i.newString||''))});
        else if(p.tool==='write'&&typeof i.content==='string')items.push({name:i.filePath||i.path||'write',ops:O.diffOps('',String(i.content))});
        else if((p.tool==='patch'||p.tool==='apply_patch')&&typeof i.patch==='string')items.push({name:i.filePath||'patch',diff:i.patch});
      }
    }
    return items;
  };
  let items=collect(m&&m.parts);
  if(!items.length&&m&&m.id){
    try{const r=await api('GET','/session/'+(m.sessionID||S.sid)+'/message/'+m.id);items=collect(r&&r.parts)}catch(e){}
  }
  if(!items.length&&m){
    try{
      const sid=m.sessionID||S.sid;
      const r=await api('GET','/session/'+sid+'/diff'+(m.id?'?messageID='+encodeURIComponent(m.id):''));
      (Array.isArray(r)?r:[]).forEach(f=>{
        if(!f||(typeof f.before!=='string'&&typeof f.after!=='string'))return;
        items.push({name:f.file||'file',ops:O.diffOps(f.before||'',f.after||'')});
      });
    }catch(e){}
  }
  if(!items.length){O.toast(O.tr('Server did not return the diff for this message','Сервер не вернул изменения для этого сообщения'),3000);return}
  const body=h('div');
  items.forEach(it=>{
    body.append(h('div',{class:'diff-file-head'},O.fileIcon(O.basename(it.name)),h('b',null,O.basename(it.name)),h('span',{class:'mut s'},O.dirname(it.name)==='.'?'':O.dirname(it.name))));
    if(it.note)body.append(h('div',{class:'mut s',style:{padding:'2px 2px 8px'}},it.note));
    else body.append(it.diff!=null?O.unifiedEl(it.diff):O.diffEl(it.ops,3));
  });
  O.sheet(O.tr('Changes in this message','Изменения в этом сообщении'),body,{full:true});
};

// Слова в хвосте ответа проявляются по очереди. Старше ~0,3 с слова остаются обычным текстом, DOM не раздувается.
O.revealTail=(root,prev)=>{
  const tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>(n.parentElement&&n.parentElement.closest('pre,code,.codeblock,button,svg,.ocm-media-card'))||!n.nodeValue.trim()?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  const nodes=[];let total=0;
  for(let n;(n=tw.nextNode());){nodes.push(n);total+=(n.nodeValue.match(/\S+/g)||[]).length}
  let fresh=total-prev;if(fresh<=0)return total;
  for(let i=nodes.length-1;i>=0&&fresh>0;i--){
    const n=nodes[i],parts=n.nodeValue.split(/(\s+)/);
    const words=parts.filter(x=>x&&!/^\s+$/.test(x)).length,take=Math.min(words,fresh);
    let wrapped=0;const out=[];
    for(let j=parts.length-1;j>=0;j--){const t=parts[j];if(!t)continue;
      if(!/^\s+$/.test(t)&&wrapped<take){const sp=document.createElement('span');sp.className='w';sp.style.setProperty('--i',Math.min(fresh-wrapped-1,14));sp.textContent=t;out.push(sp);wrapped++}
      else out.push(document.createTextNode(t))}
    out.reverse();const fr=document.createDocumentFragment();out.forEach(x=>fr.append(x));n.replaceWith(fr);
    fresh-=take}
  return total};
function revealAfter(el){
  const hist=el._wh||(el._wh=[]),now=Date.now();
  if(!el._anim||S.opts.reveal===false||document.documentElement.dataset.anim==='off'){
    hist.length=0;return}
  let prev=0;for(let i=hist.length-1;i>=0;i--){if(now-hist[i].t>=300){prev=hist[i].n;break}}
  const total=O.revealTail(el,prev);hist.push({t:now,n:total});if(hist.length>12)hist.shift()}
function splitStickers(el){
  const has=!!el.querySelector('img.lc-sticker');
  el.dataset.stk=has?'1':'';
  if(!has)return;
  let bub=null;
  [...el.childNodes].forEach(n=>{
    const stk=n.nodeType===1&&(n.matches('img.lc-sticker')||(n.matches('p')&&n.querySelector('img.lc-sticker')&&!n.textContent.trim()));
    if(stk){bub=null;return}
    if(n.nodeType!==1&&!n.textContent.trim())return;
    if(!bub){bub=document.createElement('div');bub.className='bub';el.insertBefore(bub,n)}
    bub.append(n);
  });
}
function render(el){
  const p=el._p;if(el._t===p.text)return;el._t=p.text;
  let cleanText=p.text||'';
  // Strip trailing "+N -M" line from text so it is not duplicated above the badge!
  cleanText=cleanText.replace(/(?:\r?\n)+\s*[+]\d+\s+[-]\d+\s*$/g,'');
  if(O.renderAssistantText&&O.renderAssistantText(el,cleanText,el._p&&el._p.id))return;
  O.mdInto(el,cleanText);
  splitStickers(el);
  if(O.initCustomWidgets)O.initCustomWidgets(el);
  revealAfter(el);
}
 function renderR(el){
   // Kept as a compatibility no-op for streamed part updates. Never render private text.
   el.classList.toggle('thinking',!(el._p&&el._p.time&&el._p.time.end));
 }
function sched(id,fn){if(timers.has(id))return;timers.set(id,setTimeout(()=>{timers.delete(id);fn();if(stick)scrollEnd()},48))}

function metaUpdate(el,m){
  const meta=el.lastChild;const i=m.info;meta.textContent='';
  const at=i.time&&(i.role==='user'?i.time.created:i.time.completed);
  if(at&&i.role!=='user')el.firstChild.dataset.time=new Date(at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});   // на своих сообщениях — только текст
  if(i.role==='assistant'&&!i.img){
    const t=[];if(i.modelID)t.push(i.modelID);
    if(i.time&&i.time.completed&&i.time.created)t.push(((i.time.completed-i.time.created)/1000).toFixed(1)+'s');
    if(i.tokens&&(i.tokens.output||i.tokens.input))t.push(O.fmtK((i.tokens.input||0)+(i.tokens.output||0))+' tok');
    if(i.cost)t.push('$'+i.cost.toFixed(4));
    meta.append(h('span',null,t.join('  ')));

    el.firstChild.querySelector(':scope>.errbox')?.remove();
    if(i.error&&i.error.name!=='MessageAbortedError'){
      let em=(i.error.data&&i.error.data.message)||i.error.name||'Ошибка';
      const quota=/quota|usage.?limit|rate.?limit|limit\s+reached|insufficient|exceeded|credit|balance|funds|\b429\b/i.test(String(em));
      const suppress=quota&&warpRetryJobs.has(i.sessionID||S.sid);
      if(quota&&!suppress){
        em+='\n\n'+quotaHint();
        O.notifyLimit(O.tr('Limit Reached','Лимит исчерпан'),O.tr('Free quota limit reached.','Бесплатные лимиты закончились.'));
        O.showQuotaAccountModal(em);
      }
      if(!suppress){el.firstChild.append(h('div',{class:'errbox'},em));el.classList.remove('msg-empty')}}
    else if(i.error)meta.append(h('span',{class:'warn'},'прервано'))}
  meta.append(h('span',{class:'grow'}),h('button',{class:'ibtn s',onclick:()=>msgActions(m)},O.icon('dots')));
  updateStatusLine(el,m)}
// ---- серая строка статуса под ответом: что делает агент сейчас и что сделал ----
const VIEW_TOOLS=/^(read|view|view_image|look_at|open)$/i;
const DONE_LABEL={search:'Поиск завершён',terminal:'Команда выполнена',code:'Правки внесены',files:'Файлы просмотрены',helpers:'Помощники закончили',connector:'Сервис ответил',plan:'План обновлён',skill:'Навык загружен',question:'Вопрос задан',working:'Готово'};
const TEST_RE=/\b(pytest|jest|vitest|mocha|phpunit|unittest|(npm|yarn|pnpm|bun)\s+(run\s+)?test|go\s+test|cargo\s+test|gradlew?\s+\S*test|mvn\s+\S*test|rspec|tox)\b/i;
// Один ответ агента приходит несколькими сообщениями (шаг за шагом) — это один «ход».
// Строка статуса у хода одна, под последним сообщением.
function turnOf(m){
  const list=O.visibleMsgs(S.sid),i=list.findIndex(x=>x.info.id===m.info.id);
  if(i<0)return{msgs:[m],last:true,newest:false};
  let a=i,b=i;
  const step=x=>x.info.role==='assistant'&&!isCompactionMsg(x)&&!x.info.img;
  while(a>0&&step(list[a-1]))a--;
  while(b<list.length-1&&step(list[b+1]))b++;
  return{msgs:list.slice(a,b+1),last:i===b,newest:b===list.length-1};
}
const IMG_RE=/\.(png|jpe?g|webp|gif|bmp|avif|heic)$/i;
const toolPath=p=>{const i=(p.state&&p.state.input)||{};return String(i.filePath||i.path||i.file||'')};
const isPhotoView=p=>VIEW_TOOLS.test(p.tool||'')&&IMG_RE.test(toolPath(p));
const toolFailed=p=>p.state?.status==='error'||(p.tool==='bash'&&p.state?.metadata?.exit!=null&&Number(p.state.metadata.exit)!==0);
function statusInfo(turn){
  const msgs=turn.msgs,lastM=msgs[msgs.length-1],all=msgs.flatMap(x=>x.parts);
  const tools=all.filter(p=>p.type==='tool');
  const sess=S.status[S.sid];
  const live=turn.newest&&!lastM.info.error&&(sess?sess.type!=='idle':!(lastM.info.time&&lastM.info.time.completed));
  const compression=turn.msgs.find(x=>x.info.mode==='compaction'||x.info.summary===true);
  if(compression)return{live:false,label:'Контекст сжат',detail:'',kind:'ok',diff:null};
  const ls=O.liryState||{};
  const classify=p=>ls.classifyTool?ls.classifyTool(p.tool):null;
  if(live){
    const running=[...tools].reverse().find(p=>p.state&&(p.state.status==='running'||p.state.status==='pending'));
    if(running){
      if(isPhotoView(running))return{live:true,label:'Смотрю фото',detail:O.basename(toolPath(running)),kind:'run'};
      const a=classify(running),t=toolMeta(running);
      return{live:true,label:(a&&a.label)||'Работаю',detail:String(t.s||'').slice(0,60),kind:'run'}}
    const lp=lastM.parts[lastM.parts.length-1];
    if(lp&&lp.type==='text')return{live:true,label:'Пишу ответ',detail:'',kind:'run'};
    return{live:true,label:'Думаю',detail:'',kind:'run',think:true}}
  if(lastM.info.error)return null;
  if(!tools.length)return null;
  const last=tools[tools.length-1];
  const ts=[...tools].reverse().find(p=>p.tool==='bash'&&TEST_RE.test(String((p.state&&p.state.input&&p.state.input.command)||'')));
  const diff={found:false,added:0,deleted:0};
  msgs.forEach(x=>{const d=getMsgDiff(x);if(d.found){diff.found=true;diff.added+=d.added;diff.deleted+=d.deleted}});
  const changed=diff.found&&(diff.added||diff.deleted),photos=tools.filter(isPhotoView).length;
  const a=classify(last);
  let label=(a&&DONE_LABEL[a.activity])||'Готово',kind='ok',detail='';
  if(ts&&toolFailed(ts)){label='Тесты не прошли';kind='err'}
  else if(tools.some(toolFailed)){label='Ошибка';kind='err'}
  else if(ts&&ts.state?.status==='completed')label='Тесты прошли';
  else if(changed)label=DONE_LABEL.code;
  else if(photos)label='Просмотрела фото';
  if(changed){
    const f=tools.find(p=>/^(edit|multiedit|write|apply_patch|patch)$/.test(p.tool)&&toolPath(p));
    detail=f?O.basename(toolPath(f)):''}
  else if(label==='Просмотрела фото')detail=photos>1?String(photos):'';
  else detail=tools.length>1?(tools.length+' '+O.tr('actions','действий')):'';
  if(photos&&label!=='Просмотрела фото')detail=(detail?detail+' · ':'')+'просмотрела фото';
  return{live:false,label,detail,kind,diff:changed?diff:null}}
// Текст строки меняется только в «тёмной» точке мигания: фаза общая для всех строк.
const BLINK=1500;
function paintStatus(st){
  const info=st._info;if(!info)return;
  st.classList.toggle('live',info.live);st.dataset.kind=info.kind;
  st.querySelector('.st-t').textContent=info.label;
  st.querySelector('.st-d').textContent=info.detail?'· '+info.detail:'';
  const c=st.querySelector('.st-c');c.textContent='';
  if(info.diff){c.append(h('span',{class:'diff-stat-val add'},'+'+info.diff.added),h('span',{class:'diff-stat-val del'},'\u2212'+info.diff.deleted))}
  st._shown=info.label+'|'+info.detail}
function updateStatusLine(el,m){
  if(!m||m.info.role!=='assistant')return;
  if(el&&(el._compaction||el.classList.contains('context-compaction')))return;
  if(m.info.img){markEmpty(msgEls.get(m.info.id)||el);return}   // у картинки свой прогресс, строки статуса нет
  const turn=turnOf(m),lastM=turn.msgs[turn.msgs.length-1];
  updateResponseMetrics(el,m);
  if(!turn.last){const lastEl=msgEls.get(lastM.info.id);if(lastEl&&lastEl!==el)updateStatusLine(lastEl,lastM);else markEmpty(el);return}
  syncStack(turn);
  const body=el.firstChild;let st=body.querySelector(':scope>.st-line');
  // забираем строку у прошлых шагов этого же ответа
  for(const x of turn.msgs){if(x===lastM)continue;const e=msgEls.get(x.info.id),old=e&&e.firstChild.querySelector(':scope>.st-line');
    if(old){if(st)old.remove();else{st=old;body.append(st)}}}
  let info=statusInfo(turn);
  // пока текста ещё нет, «думаю» показывают прыгающие точки — вторая строка не нужна
  if(info&&info.think&&!lastM.parts.some(p=>p.type==='text'&&String(p.text||'').trim()))info=null;
  if(!info){if(st){clearTimeout(st._tm);st.remove()}}
  else{
    if(!st){st=h('div',{class:'st-line',role:'button',tabindex:0},h('i',{class:'st-dot'}),h('b',{class:'st-t'}),h('span',{class:'st-d'}),h('span',{class:'st-c'}));
      st.onclick=e=>{e.stopPropagation();const cur=st._m;if(cur&&st._info&&st._info.diff)O.showMessageDiff(cur);else if(O.liryOpenDetails)O.liryOpenDetails()}}
    st._m={info:lastM.info,parts:turn.msgs.flatMap(x=>x.parts),sessionID:lastM.info.sessionID,id:lastM.info.id};
    st._info=info;st._think=!!info.think;
    const blink=info.live&&st.classList.contains('live')&&S.opts.anim!==false&&st._shown!=null;
    if(!blink){clearTimeout(st._tm);st._tm=null;paintStatus(st)}
    else if(st._shown!==info.label+'|'+info.detail&&!st._tm)st._tm=setTimeout(()=>{st._tm=null;paintStatus(st)},BLINK-(performance.now()%BLINK));
    const metrics=body.querySelector(':scope>.response-metrics');
    if(st.parentNode!==body||st.nextSibling!==metrics)body.insertBefore(st,metrics);
    st.style.setProperty('--blink-at',-(performance.now()%BLINK)+'ms')}
  turn.msgs.forEach(x=>{const e=msgEls.get(x.info.id);if(e&&!e._compaction)markEmpty(e)})}
function updateResponseMetrics(el,m){
  if(!el||!m||m.info.role!=='assistant')return;
  if(el._compaction||el.classList.contains('context-compaction'))return;
  const body=el.firstChild,i=m.info,t=i.tokens||{},out=Number(t.output)||0;
  let row=body.querySelector(':scope>.response-metrics');
  const start=Number(i.time&&i.time.created),end=Number(i.time&&i.time.completed);
  if(!(end>0&&Number.isFinite(end))||!m.parts.some(p=>p.type==='text'&&p.text?.trim())){row?.remove();return}
  const elapsed=start>0&&end>start?(end-start)/1000:null;
  const tokens=out>0&&Number.isFinite(out)?out:null;
  const provider=i.providerID||i.model?.providerID;
  const model=i.modelID||i.model?.modelID||(typeof i.model==='string'?i.model:'');
  const label=[provider,model].filter(v=>typeof v==='string'&&v.trim()).join(' · ');
  const key=JSON.stringify([end,elapsed,tokens,label]);
  if(!row)row=h('div',{class:'response-metrics'});
  if(body.lastChild!==row)body.append(row);
  if(row._key===key)return;
  row._key=key;
  const actual=new Date(end).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const values=[actual,elapsed&&tokens?(tokens/elapsed).toFixed(1)+' Ток./с':'—',elapsed?elapsed.toFixed(1)+' С':'—',tokens?tokens+' ток.':'—'];
  row.replaceChildren(h('span',null,values.join(' | ')));
  if(label)row.append(h('span',{class:'response-model'},label));
}
O.contextAutoCompact=async()=>{
  if(!S.sid||!S.model||!O.contextUsage)return false;
  const u=O.contextUsage(S.sid),key='compact:'+S.sid;
  if(!u||!u.lim||u.pct==null)return false;
  if(u.pct<70){if(O.store.get(key,0))O.store.set(key,0);return false}
  const last=Number(O.store.get(key,0))||0;
  if(u.pct<88||busy()||(last&&Date.now()-last<5*60*1000))return false;
  // Метка нужна только как пауза между попытками; ошибка не должна отключать сжатие навсегда.
  O.store.set(key,Date.now());
  const ok=await doCompact();
  if(!ok)O.store.set(key,0);
  return ok;
};
// Шаг без видимого содержимого не должен занимать место в ленте.
function markEmpty(el){
  const vis=[...el.firstChild.children].some(c=>!c.classList.contains('tool-hidden')&&!c.classList.contains('think'));
  el.classList.toggle('msg-empty',!vis)}
function refreshStatusLine(){
  const list=S.sid?O.visibleMsgs(S.sid):[],m=list[list.length-1];
  if(m&&m.info.role==='assistant'){const el=msgEls.get(m.info.id);if(el)updateStatusLine(el,m)}}
function msgText(m){return m.parts.filter(p=>p.type==='text'&&!p.synthetic).map(p=>p.text).join('\n')}
// Put a sent user message back into the composer; attached paths return as chips, not as text.
function reuseUserText(m){
  const raw=msgText(m),mm=PATH_RE.exec(raw);
  const body=mm?raw.slice(0,mm.index).trim():raw;
  if(mm)mm[1].split('\n').map(x=>x.replace(/^- /,'').trim()).filter(Boolean).forEach(pth=>O.attachPath(pth,O.basename(pth)));
  ta.value=body;onInput();ta.focus();
}
function prevUserMsg(m){
  const list=O.visibleMsgs(S.sid),i=list.findIndex(x=>x.info.id===m.info.id);
  for(let k=i-1;k>=0;k--)if(list[k].info.role==='user')return list[k];
  return null;
}
function msgActions(m){
  const el=msgEls.get(m.info.id);if(!el)return;
  const isUser=m.info.role==='user',src=isUser?m:prevUserMsg(m);
  const info=[];const i=m.info;
  if(i.modelID)info.push(i.modelID);
  if(i.time&&i.time.completed&&i.time.created)info.push(((i.time.completed-i.time.created)/1000).toFixed(1)+' с');
  if(i.tokens&&(i.tokens.output||i.tokens.input))info.push(O.fmtK((i.tokens.input||0)+(i.tokens.output||0))+' ток.');
  if(i.cost)info.push('$'+i.cost.toFixed(4));
  O.msgMenu(el,m,{text:msgText(m),info:info.join(' · '),
    retry:src?()=>reuseUserText(src):null,
    exportMd:()=>exportSessionMd(),
    revert:isUser&&!i.img?()=>revertTo(m):null,
    fork:i.img?null:()=>forkAt(m)})}
function exportSessionMd(){
  if(!S.sid)return;
  const list=O.visibleMsgs(S.sid);
  if(!list.length)return O.toast('Сессия пуста');
  let out='# Liry Code — '+(S.sessions.find(x=>x.id===S.sid)?.title||'Сессия')+'\n\n';
  list.forEach(m=>{
    out+=(m.info.role==='user'?'### Пользователь':'### Ассистент')+'\n\n';
    m.parts.forEach(p=>{
      if(p.type==='text'&&p.text)out+=p.text+'\n\n';
       else if(p.type==='reasoning')out+='> *Думает: содержимое скрыто*\n\n';
      else if(p.type==='tool'&&p.state&&p.state.input)out+='```bash\n# Tool: '+(p.tool||'')+'\n'+JSON.stringify(p.state.input,null,2)+'\n```\n\n';
    });
  });
  O.actions('Экспорт сессии в Markdown',[
    {label:'Скопировать Markdown',icon:'copy',fn:()=>O.native.copy(out)},
    {label:'Поделиться файлом/текстом',icon:'share',fn:()=>{if(O.native&&O.native.share)O.native.share(out);else O.native.copy(out)}}]);
}
async function revertTo(m){try{await api('POST','/session/'+S.sid+'/revert',{messageID:m.info.id});if(m.info.role==='user'){ta.value=msgText(m);onInput()}}catch(e){O.toast(e.message)}}
async function forkAt(m){try{const s=await api('POST','/session/'+S.sid+'/fork',{messageID:m.info.id});await O.loadSessions();await O.openSession(s.id)}catch(e){O.toast(e.message)}}

// ---- tools ----
function toolMeta(p){const st=p.state||{},i=st.input||{},r=O.rel;
  switch(p.tool){
  case'bash':return{ic:'terminal',t:i.description||'Команда',s:String(i.command||'').split('\n')[0]};
  case'read':{
    const out=st.output!=null?st.output:(st.metadata&&st.metadata.output);
    const lineCnt=out?String(out).split('\n').length:null;
    return{ic:'file',t:'Чтение',s:r(i.filePath)+(lineCnt?(' ('+lineCnt+' строк)'):'')};
  }
  case'edit':return{ic:'edit',t:'Правка',s:r(i.filePath)};
  case'write':return{ic:'edit',t:'Запись',s:r(i.filePath)};
  case'patch':case'apply_patch':return{ic:'edit',t:'Патч',s:''};
  case'glob':return{ic:'search',t:'Glob',s:i.pattern};
  case'grep':return{ic:'search',t:'Grep',s:i.pattern};
  case'list':return{ic:'folder',t:'Список',s:r(i.path||'.')};
  case'webfetch':return{ic:'globe',t:'Загрузка',s:i.url};
  case'websearch':case'codesearch':return{ic:'globe',t:'Поиск',s:i.query};
  case'task':return{ic:'bot',t:i.description||'Субагент',s:i.subagent_type};
  case'todowrite':case'todoread':return{ic:'list',t:'Задачи',s:(i.todos||[]).length?(i.todos.length+' шт.'):''};
  case'skill':return{ic:'bulb',t:'Навык',s:i.name};
  default:return{ic:'code',t:st.title||p.tool,s:''}}}
function toolBody(p){const st=p.state||{},i=st.input||{},md=st.metadata||{};
  const out=O.stripAnsi(st.output!=null?st.output:(md.output||''));const b=h('div');
  const pre=(t,c)=>h('pre',{class:c||'term-pre'},t);
  switch(p.tool){
  case'bash':{
    const bad=md.exit!=null&&Number(md.exit)!==0,run=st.status==='running'||st.status==='pending'||st.status==='error'&&!bad;
    const box=h('div',{class:'term-box'},
      h('div',{class:'term-cmd'},h('span',{class:'term-prompt'},'$'),h('code',{class:'term-cmdtxt'},i.command||''),
        h('button',{class:'term-copy',title:O.tr('Copy','Копировать'),onclick:e=>{e.stopPropagation();try{O.native.copy(i.command||'');O.toast(O.tr('Copied','Скопировано'),1200)}catch(_){}}},O.icon('copy'))));
    if(out)box.append(h('pre',{class:'term-out'},out.replace(/\s+$/,'')));
    if(!run)box.append(h('div',{class:'term-foot'+(bad?' bad':'')},h('span',{class:'term-dot'}),bad?O.tr('Exit code ','Код выхода ')+md.exit:O.tr('Done','Готово')));
    b.append(box);break}
  case'edit':if(typeof md.diff==='string'&&md.diff)b.append(O.unifiedEl(md.diff));else if(i.oldString!=null)b.append(O.diffEl(O.diffOps(String(i.oldString),String(i.newString||'')),2));break;
  case'write':b.append(pre(String(i.content||'').split('\n').slice(0,80).join('\n'),'code-pre'));break;
  case'read':b.append(pre(out.split('\n').slice(0,60).join('\n'),'code-pre'));break;
  case'todowrite':(i.todos||[]).forEach(t=>b.append(h('div',{class:'todo-i'+(t.status==='completed'?' done':'')},O.icon(t.status==='completed'?'check':'chevR'),t.content)));break;
  case'task':{const sid=md.sessionId||md.sessionID;if(i.prompt)b.append(h('div',{class:'mut s'},String(i.prompt).slice(0,500)));
    if(sid)b.append(h('button',{class:'btn sm',style:{marginTop:'8px'},onclick:()=>openChild(sid)},'Открыть сессию субагента'));if(out)b.append(pre(out.slice(0,3000),'code-pre'));break}
  default:if(Object.keys(i).length)b.append(pre(JSON.stringify(i,null,2).slice(0,3000),'code-pre'));if(out)b.append(pre(out.slice(0,6000),'code-pre'))}
  if(st.status==='error'&&st.error)b.append(h('div',{class:'errbox'},String(st.error)));return b}
function extractToolMedia(p){
  const st=p.state||{},md=st.metadata||{},out=String(st.output||md.output||'');
  const seen=new Set(),res=[];
  const add=(raw,fname,cap)=>{
    const u=String(raw||'').trim();if(!u||seen.has(u))return;
    const isImg=/^data:image\//i.test(u)||/\.(png|jpe?g|webp|gif|bmp|avif)(?:$|[?#])/i.test(u)||/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(fname||'');
    if(!isImg)return;
    seen.add(u);res.push({rawSrc:u,filename:fname||O.basename(u.split('?')[0])||'image.png',caption:cap||''});
  };
  let m;const re=/^MEDIA_SAVED:([^\r\n]+)/gm;
  while((m=re.exec(out))!==null)add(m[1].trim());
  if(VIEW_TOOLS.test(p.tool||'')||/^(glob|grep|list|ls)$/i.test(p.tool||''))return res;
  if(Array.isArray(st.attachments))st.attachments.forEach(a=>{if(a&&(a.url||a.uri||a.path))add(a.url||a.uri||a.path,a.filename||a.name,a.description||a.caption)});
  if(Array.isArray(st.content))st.content.forEach(c=>{if(c&&(c.type==='file'||c.type==='image')&&(c.url||c.uri||c.data)){
    const mime=c.mime||c.mimeType||'image/png';
    const src=c.url||c.uri||(c.data?'data:'+mime+';base64,'+c.data:'');
    if(mime.startsWith('image/')||src.startsWith('data:image/'))add(src,c.filename||c.name);
  }});
  [md.outputPaths,md.files,md.attachments].forEach(arr=>{if(Array.isArray(arr))arr.forEach(x=>add(typeof x==='string'?x:(x&&(x.url||x.path))))});
  return res;
}
function fillTool(el,p){
  el._p=p;el.textContent='';
  const st=p.state||{},m=toolMeta(p),run=st.status==='running'||st.status==='pending';
  el.className='part tool tool-stack-action '+(toolFailed(p)?'error':st.status||'pending');
  const key=el._openKey,isOpen=open.has(key);
  el.classList.toggle('open',isOpen);
  const head=h('button',{class:'tool-h',onclick:()=>{el._auto=2;open.has(key)?open.delete(key):open.add(key);fillTool(el,el._p)}},O.icon(m.ic),h('span',{class:'t'},m.t),h('span',{class:'sub grow'},m.s||''),run?h('span',{class:'spin'}):toolFailed(p)?O.icon('alert','err'):O.icon('check','ok'),O.icon('chevR','chev'));
  el.append(head);
  const body=isOpen&&toolBody(p);
  if(body&&body.childNodes.length&&isOpen)el.append(h('div',{class:'tool-b'},body));
  const media=extractToolMedia(p);
  if(media.length){const box=h('div',{class:'tool-media-box'});media.forEach(it=>box.append(O.renderMediaCard({rawSrc:it.rawSrc,filename:it.filename,caption:it.caption,compact:true})));el.append(box)}
}
function fillToolLegacy(el,p){const st=p.state||{},m=toolMeta(p),isOpen=S.opts.details&&open.has(p.id);
  el.className='part tool '+(st.status||'pending')+(isOpen?' open':'');el.textContent='';el._p=p;
  const stat=st.status==='running'||st.status==='pending'?h('span',{class:'spin'}):st.status==='error'?O.icon('alert','err'):O.icon('check','ok');
  el.append(h('button',{class:'tool-h',onclick:()=>{if(!S.opts.details)return;el._auto=2;open.has(p.id)?open.delete(p.id):open.add(p.id);fillTool(el,el._p)}},
    O.icon(m.ic),h('span',{class:'t'},m.t),h('span',{class:'sub grow'},m.s||''),stat,S.opts.details?O.icon('chevR','chev'):null));
  const media=extractToolMedia(p);
  if(media.length&&O.renderMediaCard){
    const box=h('div',{style:{marginTop:'8px',display:'flex',flexDirection:'column',gap:'8px'}});
    media.forEach(it=>box.append(O.renderMediaCard({rawSrc:it.rawSrc,filename:it.filename,caption:it.caption,compact:true})));
    el.append(box);
  }
  if(isOpen)el.append(h('div',{class:'tool-b'},toolBody(p)))}
async function openChild(sid){try{if(!O.child(sid)){const s=await api('GET','/session/'+sid);(S.childSessions=S.childSessions||{})[sid]=s}const from=S.sid;await O.openSession(sid);if(O.child(S.sid)&&from&&from!==S.sid&&!trail.includes(from))trail.push(from);bus.emit('session')}catch(e){O.toast(e.message||'Не удалось открыть сессию субагента',3000)}}

// ---- banners / dock ----
function renderRevert(){const s=cur();revEl.textContent='';
  if(trail.length&&S.sid&&O.child(S.sid)){revEl.classList.remove('hide');revEl.append(h('div',{class:'card revert-banner',style:{display:'flex',alignItems:'center',gap:'10px'}},h('span',{class:'grow'},'Сессия субагента'),h('button',{class:'btn sm',onclick:()=>{const p=trail.pop();O.openSession(p)}},'Назад')));return}
  if(s&&s.revert){revEl.classList.remove('hide');revEl.append(h('div',{class:'card revert-banner',style:{display:'flex',alignItems:'center',gap:'10px'}},h('span',{class:'revert-icon'},O.icon('undo')),h('span',{class:'grow',style:{color:'var(--fg)'}},'Изменения отменены'),h('button',{class:'btn sm',onclick:doRedo},O.icon('redo'),'Вернуть')))}
  else revEl.classList.add('hide')}
let todoOpen=false;
function renderTodos(){const t=(S.todos[S.sid]||[]).filter(x=>x.status!=='cancelled');todoEl.textContent='';
  if(!t.length||t.every(x=>x.status==='completed')){todoEl.classList.add('hide');return}
  todoEl.classList.remove('hide');
  const done=t.filter(x=>x.status==='completed').length;
  const cur=t.find(x=>x.status==='in_progress')||t.find(x=>x.status!=='completed');
  const list=h('ol',{class:'tk-list'},t.map(x=>h('li',{class:x.status==='completed'?'done':x===cur?'now':''},
    h('i',null,x.status==='completed'?O.icon('check'):null),h('span',null,x.content))));
  const card=h('div',{class:'tk'+(todoOpen?' open':'')});
  const head=h('button',{class:'tk-head','aria-expanded':String(todoOpen),onclick:()=>{todoOpen=!todoOpen;card.classList.toggle('open',todoOpen);head.setAttribute('aria-expanded',String(todoOpen))}},
    h('span',{class:'tk-ring',style:{'--p':Math.round(done/t.length*100)}},h('b',null,done+'/'+t.length)),
    h('span',{class:'tk-t'},h('b',null,O.tr('Tasks','Задачи')),h('span',null,cur?cur.content:'')),
    h('span',{class:'tk-chev'},O.icon('chevD')));
  card.append(head,h('div',{class:'tk-wrap'},list));
  todoEl.append(card)}
function renderStatus(){const s=S.status[S.sid];
  const lm=S.sid&&O.visibleMsgs(S.sid).slice(-1)[0];
  const said=lm&&lm.info.role==='assistant'&&lm.parts.some(p=>p.type==='text'&&String(p.text||'').trim());
  const retry=!!s&&s.type==='retry';
  chatRoot&&chatRoot.classList.toggle('is-retry',retry);   // пока повторяем, строку «Думаю» не дублируем
  statusEl.classList.toggle('is-card',retry);
  const active=s&&s.type!=='idle'&&!retry&&!lm?.info.error;
  const turn=active&&lm?.info.role==='assistant'&&!isCompactionMsg(lm)&&!lm.info.img?turnOf(lm):null;
  const row=turn&&turn.msgs.slice().reverse().map(x=>msgEls.get(x.info.id)?.firstChild.querySelector(':scope>.response-metrics')).find(Boolean);
  if(row){
    if(statusEl.nextSibling!==row)row.parentNode.insertBefore(statusEl,row);
  }else if(dockEl?.parentNode&&statusEl.nextSibling!==dockEl)dockEl.parentNode.insertBefore(statusEl,dockEl);
  if(!retry&&!active){statusEl.classList.add('hide');statusEl.textContent='';statusEl._k='';return}
  statusEl.classList.remove('hide');
  const key=retry?'r'+s.attempt+'|'+(s.message||''):'typing';
  if(statusEl._k===key)return;statusEl._k=key;statusEl.textContent='';
  if(!retry){statusEl.append(typingBubble());return}
  const why=O.humanError(s.message),sid=S.sid;
  statusEl.append(h('div',{class:'retry-card'},
    h('div',{class:'rc-head'},h('span',{class:'rc-ic'},O.icon('alert')),h('div',{class:'rc-t'},h('b',null,why.title),h('span',null,why.detail))),
    h('div',{class:'rc-foot'},h('span',{class:'rc-n'},h('span',{class:'spin'}),O.tr('Retry ','Повтор ')+s.attempt),
      h('button',{class:'btn sm',onclick:async()=>{try{await api('POST','/session/'+sid+'/abort',{})}catch(e){O.toast(e.message)}}},O.tr('Stop','Остановить')),
      h('button',{class:'btn sm pri',onclick:async()=>{try{await api('POST','/session/'+sid+'/abort',{})}catch(e){}O.openModels()}},O.tr('Another model','Другая модель')))))}
const askCache=new Map();
function renderDock(){dockEl.textContent='';
  const curPerms=S.perms.filter(p=>p.sessionID===S.sid);
  const curQuestions=S.questions.filter(q=>q.sessionID===S.sid);
  curPerms.forEach(p=>dockEl.append(permCard(p)));
  // окно вопроса переиспользуется, чтобы выбранные ответы не слетали при обновлениях
  for(const id of askCache.keys())if(!S.questions.some(q=>q.id===id))askCache.delete(id);
  curQuestions.forEach(q=>{if(!askCache.has(q.id))askCache.set(q.id,questionCard(q));dockEl.append(askCache.get(q.id))});
  const other=S.perms.filter(p=>p.sessionID!==S.sid)[0]||S.questions.filter(q=>q.sessionID!==S.sid)[0];
  if(other)dockEl.append(h('button',{class:'hud-dock-card',style:{padding:'12px 16px',display:'flex',alignItems:'center',gap:'10px',textAlign:'left',cursor:'pointer'},onclick:()=>O.openSession(other.sessionID)},O.icon('alert','warn'),h('b',null,'Другая сессия ждёт вас')));
  if(chatRoot){chatRoot.classList.toggle('dock-active',curPerms.length>0||curQuestions.length>0)}
  O.updateBadges&&O.updateBadges()}
function permCard(p){const btns=[];
  const reply=async r=>{btns.forEach(b=>b.disabled=true);try{await O.replyPermission(p,r)}catch(e){btns.forEach(b=>b.disabled=false);O.toast(e.message)}};
  const kind=String(p.permission||p.type||p.title||'').toLowerCase();
  const K=/bash|shell|command/.test(kind)?['terminal',O.tr('Run a command?','Выполнить команду?')]
    :/edit|write|patch/.test(kind)?['edit',O.tr('Change a file?','Изменить файл?')]
    :/webfetch|web|fetch/.test(kind)?['globe',O.tr('Open a link?','Открыть ссылку?')]
    :/external|directory|read/.test(kind)?['folder',O.tr('Open a folder?','Открыть папку?')]
    :['shield',O.tr('Allow this action?','Разрешить действие?')];
  const b=(cls,label,r,ic)=>{const x=h('button',{class:cls,onclick:()=>reply(r)},ic?O.icon(ic):null,h('span',null,label));btns.push(x);return x};
  const diff=p.metadata&&typeof p.metadata.diff==='string'?p.metadata.diff:'';
  const what=p.patterns.length?p.patterns.join('\n'):p.title;
  return h('div',{class:'hud-dock-card perm'},
    h('div',{class:'perm-head'},
      h('span',{class:'perm-ic'},O.icon(K[0])),
      h('div',{class:'perm-t'},h('b',null,K[1]),h('span',null,(O.nick&&O.nick()?O.nick()+', ':'')+O.tr('Liry is waiting for your answer','Лири ждёт твоего ответа')))),
    what?h('div',{class:'perm-cmd'+(K[0]==='terminal'?' sh':'')},what):null,
    diff?h('details',{class:'perm-diff'},h('summary',null,O.tr('Show changes','Показать изменения')),O.unifiedEl(diff)):null,
    b('perm-ok',O.tr('Allow once','Разрешить раз'),'once','check'),
    h('div',{class:'perm-row'},
      b('perm-no',O.tr('Reject','Отклонить'),'reject'),
      b('perm-all',O.tr('Always allow','Разрешать всегда'),'always')));
}
function questionCard(q){const qs=q.questions||[];const sel=qs.map(()=>new Set());const custom=qs.map(()=>'');
  qs.forEach((x,i)=>{
    if(Array.isArray(x.default))x.default.forEach(d=>sel[i].add(d));
    else if(typeof x.default==='string'&&x.default)sel[i].add(x.default);
  });
  const send=async()=>{
    const answers=qs.map((_,i)=>[...sel[i],...(custom[i]?.trim()?[custom[i].trim()]:[])]);
    const hasAny=answers.some(a=>a.length>0);
    if(!hasAny&&qs.length>0){
      O.toast(O.tr('Please select an option or type an answer, or click Skip','Выберите вариант или введите ответ, либо нажмите «Пропустить»'));
      return;
    }
    try{
      await api('POST','/question/'+q.id+'/reply',{answers});
      S.questions=S.questions.filter(x=>x.id!==q.id);
      renderDock();
    }catch(e){O.toast(e.message)}
  };
  const rej=async()=>{try{await api('POST','/question/'+q.id+'/reject',{});S.questions=S.questions.filter(x=>x.id!==q.id);renderDock()}catch(e){O.toast(e.message)}};
  // по одному вопросу на экране: точки сверху, «Дальше», в конце «Ответить»
  let at=0;
  const answered=k=>sel[k].size>0||!!custom[k].trim();
  const pages=qs.map((x,i)=>{
    const isMulti=!!x.multiple;
    const opts=h('div',{class:'ask-opts',role:isMulti?'group':'radiogroup'},(x.options||[]).map(o=>
      h('button',{type:'button',class:'ask-opt'+(isMulti?' multi':'')+(sel[i].has(o.label)?' on':''),role:isMulti?'checkbox':'radio','aria-checked':String(sel[i].has(o.label)),
        onclick:()=>{
          if(isMulti){sel[i].has(o.label)?sel[i].delete(o.label):sel[i].add(o.label)}
          else{sel[i].clear();sel[i].add(o.label);custom[i]='';const c=pages[i].querySelector('.ask-inp');if(c)c.value=''}
          paint()}},
        h('i',null,O.icon('check')),
        h('span',null,h('b',null,o.label),o.description?h('small',null,o.description):null))));
    const inp=x.custom===false?null:h('input',{class:'ask-inp',type:'text',
      placeholder:O.tr('Your own answer…','Свой вариант…'),
      oninput:e=>{custom[i]=e.target.value;if(!isMulti&&e.target.value.trim())sel[i].clear();paint()},
      onkeydown:e=>{if(e.key==='Enter'){e.preventDefault();step()}},
      onfocus:e=>{setTimeout(()=>e.target.scrollIntoView({block:'nearest'}),250)}});
    return h('div',{class:'ask-page'},
      x.header?h('div',{class:'ask-kicker'},x.header):null,
      h('div',{class:'ask-q'},x.question),
      isMulti?h('div',{class:'ask-hint'},O.tr('You can pick several','Можно выбрать несколько')):null,
      opts,inp);
  });
  const step=()=>{if(!answered(at)){O.toast(O.tr('Pick an option or type an answer','Выбери вариант или напиши ответ'));return}
    if(at<qs.length-1){at++;paint()}else send()};
  const dots=h('div',{class:'ask-dots'},qs.map((_,k)=>h('button',{type:'button','aria-label':O.tr('Question ','Вопрос ')+(k+1),onclick:()=>{at=k;paint()}})));
  const next=h('button',{type:'button',class:'ask-btn pri',onclick:step});
  function paint(){
    pages.forEach((pg,k)=>{pg.hidden=k!==at;
      pg.querySelectorAll('.ask-opt').forEach((b,n)=>{const on=sel[k].has(qs[k].options[n].label);b.classList.toggle('on',on);b.setAttribute('aria-checked',String(on))})});
    [...dots.children].forEach((d,k)=>{d.className=k===at?'on':answered(k)?'done':''});
    next.textContent=at<qs.length-1?O.tr('Next','Дальше'):O.tr('Answer','Ответить');
    next.classList.toggle('off',!answered(at));
  }
  paint();
  return h('div',{class:'ask'},
    h('div',{class:'ask-head'},
      h('span',{class:'ask-ava'},O.icon('help')),
      h('b',null,O.tr('Liry asks','Лири спрашивает')),
      qs.length>1?dots:null),
    h('div',{class:'ask-body'},pages),
    h('div',{class:'ask-foot'},
      h('button',{type:'button',class:'ask-btn',onclick:rej},O.tr('Skip','Пропустить')),
      next));
}

// ---- composer ----
let quotaModalOpen=false;
O.showQuotaAccountModal=msg=>{
  if(quotaModalOpen)return;
  quotaModalOpen=true;
  const content=h('div',{class:'quota-compact'},
    h('div',{class:'quota-compact-badge'},O.icon('zap'),h('span',null,O.tr('Quota limit','Лимит квоты'))),
    h('p',{class:'mut',style:{fontSize:'12.5px',lineHeight:'1.45',margin:'0 0 12px',textAlign:'center'}},
      O.tr('Pick another model or add your own API key.','Выберите другую модель или добавьте свой API-ключ.')
    ),
     h('button',{class:'btn pri wide',style:{marginBottom:'8px'},onclick:()=>{s.close();O.openModels()}},O.icon('cpu'),O.tr('Choose model','Выбрать модель')),
     h('button',{class:'btn wide',style:{marginBottom:'8px'},onclick:()=>{s.close();if(O.native&&O.native.warpRotate){O.toast(O.tr('Changing IP via WARP...','Меняем IP через WARP...'),2500);O.native.warpRotate(S.sid||'')}else O.toast(O.tr('WARP is unavailable','WARP недоступен'),2500)}},O.icon('zap'),O.tr('Rotate IP via WARP','Сменить IP через WARP')),
     h('button',{class:'btn wide',onclick:()=>{s.close();O.openConnect()}},O.icon('key'),O.tr('Add API key','Свой API-ключ'))
  );
  const s=O.sheet(O.tr('Limit reached','Лимит исчерпан'),content,{hud:true,onClose:()=>{quotaModalOpen=false}});
};

const quotaHint=()=>'Квота этой модели исчерпана. Выберите другую модель или подключите свой ключ: Настройки → Модели → Подключить провайдера';
let voiceOv=null;
O.openVoiceModal=function(opts){
  opts=opts||{};
  if(voiceOv)return;
  const lang=O.store.get('lang','ru')==='en'?'en':'ru';
  if(O.playSfx)O.playSfx('voice-start');

  let finalText='',rafId=null,timerId=null,stream=null,audioCtx=null,rec=null;
  let closing=false,smoothRms=0,targetRms=0;
  const t0=Date.now();
  const BAR_COUNT=24;
  const history=new Array(BAR_COUNT).fill(0);
  const bars=[];
  const waveBox=h('div',{class:'voice-wave-box'});
  for(let i=0;i<BAR_COUNT;i++){
    const b=h('span',{class:'voice-bar',style:{height:'6px'}});
    bars.push(b);waveBox.append(b);
  }
  const timerEl=h('span',{class:'voice-timer'},'0:00');
  const transEl=h('div',{class:'voice-transcript empty'},O.tr('Speak now…','Говорите…'));
  const hasNativeVoice=Boolean(window.OC&&window.OC.startVoiceInput&&!opts.demo);

  const renderBarsFromLevel=lvl=>{
    // Symmetric rolling energy meter: real sound moves the bars; silence stays flat calm
    const mid=Math.floor(BAR_COUNT/2);
    for(let i=0;i<mid-1;i++){
      history[i]=history[i+1];
      history[BAR_COUNT-1-i]=history[BAR_COUNT-2-i];
    }
    history[mid-1]=lvl;
    history[mid]=lvl;
    for(let i=0;i<BAR_COUNT;i++){
      const env=0.35+0.65*Math.sin(((i+0.5)/BAR_COUNT)*Math.PI);
      const v=Math.max(0,Math.min(1,history[i]*env));
      const px=Math.round(6+v*50);
      bars[i].style.height=px+'px';
      bars[i].classList.toggle('loud',v>0.38);
    }
  };

  const closeWith=(mode)=>{
    if(closing)return;
    closing=true;
    const txt=(finalText||'').trim();
    if(O.playSfx)O.playSfx(mode==='send'?'send':'voice-stop');
    if(rafId){cancelAnimationFrame(rafId);rafId=null;}
    if(timerId){clearInterval(timerId);timerId=null;}
    if(rec){try{rec.stop()}catch(_){};rec=null;}
    if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}
    if(audioCtx){try{audioCtx.close()}catch(_){};audioCtx=null;}
    if(hasNativeVoice){
      try{
        if(mode==='cancel'&&window.OC.cancelVoiceInput)window.OC.cancelVoiceInput();
        else if(window.OC.stopVoiceInput)window.OC.stopVoiceInput();
      }catch(_){}
    }
    const ov=voiceOv;
    const finish=()=>{
      if(ov){ov.remove();if(voiceOv===ov)voiceOv=null;}
      if(mode==='cancel'||!txt)return;
      ta.value=(ta.value?ta.value+' ':'')+txt;
      onInput();
      if(mode==='send')onSend();
      else ta.focus();
    };
    if(ov){
      ov.classList.remove('open');
      ov.classList.add(mode==='send'?'sending':'closing');
      setTimeout(finish, mode==='send'?280:230);
    }else{
      finish();
    }
  };

  const card=h('div',{class:'voice-modal-card',onclick:e=>e.stopPropagation()},
    h('div',{class:'voice-head'},
      h('div',{class:'voice-live-pill'},h('span',{class:'voice-rec-dot'}),h('span',null,O.tr('Voice input','Голосовой ввод'))),
      timerEl),
    waveBox,
    transEl,
    h('div',{class:'voice-actions'},
      h('button',{class:'voice-btn-cancel',type:'button',onclick:()=>closeWith('cancel')},O.tr('Cancel','Отмена')),
      h('button',{class:'voice-btn-send',type:'button',title:O.tr('Send','Отправить'),onclick:()=>closeWith('send')},O.icon('send')),
      h('button',{class:'voice-btn-insert',type:'button',onclick:()=>closeWith('insert')},O.tr('Insert','В текст'))));
  voiceOv=h('div',{class:'voice-ov',onclick:()=>closeWith('cancel')},card);
  document.body.append(voiceOv);
  requestAnimationFrame(()=>requestAnimationFrame(()=>{if(voiceOv)voiceOv.classList.add('open');}));

  timerId=setInterval(()=>{
    const sec=Math.floor((Date.now()-t0)/1000);
    timerEl.textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
  },250);

  // Bind Android headless SpeechRecognizer events (once)
  if(!O._voiceEventsBound&&O.on){
    O._voiceEventsBound=true;
    O.on('voice_rms',d=>{if(O._onVoiceRms)O._onVoiceRms(d)});
    O.on('voice_partial',d=>{if(O._onVoicePartial)O._onVoicePartial(d)});
    O.on('voice',d=>{if(O._onVoiceFinal)O._onVoiceFinal(d)});
    O.on('voice_error',d=>{if(O._onVoiceError)O._onVoiceError(d)});
  }
  O._onVoiceRms=d=>{
    if(!voiceOv||closing)return;
    const raw=d&&typeof d.level==='number'?d.level:0;
    // Slight noise gate so room silence stays flat at 0
    targetRms=raw<0.08?0:Math.min(1,(raw-0.08)/0.85);
  };
  O._onVoicePartial=d=>{
    if(!voiceOv||closing||!d||!d.text)return;
    finalText=String(d.text).trim();
    transEl.classList.toggle('empty',!finalText);
    transEl.textContent=finalText||O.tr('Speak now…','Говорите…');
  };
  O._onVoiceFinal=d=>{
    if(!voiceOv||closing||!d||!d.text)return;
    finalText=String(d.text).trim();
    transEl.classList.toggle('empty',!finalText);
    transEl.textContent=finalText||O.tr('Speak now…','Говорите…');
  };
  O._onVoiceError=d=>{
    if(!voiceOv||closing)return;
    targetRms=0;
    if(d&&d.message&&!finalText){
      transEl.classList.add('empty');
      transEl.textContent=d.message;
    }
  };

  if(hasNativeVoice){
    // Pure Android headless SpeechRecognizer — NO popup dialog, NO getUserMedia mic conflict!
    let frameTick=0;
    const loop=()=>{
      if(!voiceOv||closing)return;
      smoothRms=smoothRms*0.62+targetRms*0.38;
      // Decay softly between RMS callbacks
      targetRms*=0.90;
      frameTick++;
      if(frameTick%2===0)renderBarsFromLevel(smoothRms);
      rafId=requestAnimationFrame(loop);
    };
    loop();
    try{window.OC.startVoiceInput(lang)}catch(e){
      transEl.textContent=O.tr('Voice input unavailable','Голосовой ввод недоступен');
    }
  }else{
    // Web/Desktop: real AudioContext mic AnalyserNode (zero fake bouncing when quiet!)
    if(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia&&!opts.demo){
      navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{
        if(!voiceOv||closing){s.getTracks().forEach(t=>t.stop());return}
        stream=s;
        const AC=window.AudioContext||window.webkitAudioContext;
        audioCtx=new AC();
        const src=audioCtx.createMediaStreamSource(s);
        const an=audioCtx.createAnalyser();an.fftSize=64;an.smoothingTimeConstant=0.68;
        src.connect(an);
        const data=new Uint8Array(an.frequencyBinCount);
        const tick=()=>{
          if(!voiceOv||closing)return;
          an.getByteFrequencyData(data);
          for(let i=0;i<BAR_COUNT;i++){
            const raw=(data[i%data.length]||0)/255;
            const v=raw<0.06?0:Math.min(1,(raw-0.06)/0.85);
            const px=Math.round(6+v*50);
            bars[i].style.height=px+'px';
            bars[i].classList.toggle('loud',v>0.38);
          }
          rafId=requestAnimationFrame(tick);
        };
        tick();
      }).catch(()=>{
        transEl.textContent=O.tr('No microphone access','Нет доступа к микрофону');
      });
    }
    const SpeechRec=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(SpeechRec&&!opts.demo){
      try{
        rec=new SpeechRec();
        rec.lang=lang==='en'?'en-US':'ru-RU';
        rec.interimResults=true;
        rec.continuous=true;
        rec.onresult=e=>{
          let str='';
          for(let k=0;k<e.results.length;k++)str+=e.results[k][0].transcript+' ';
          finalText=str.trim();
          transEl.classList.toggle('empty',!finalText);
          transEl.textContent=finalText||O.tr('Speak now…','Говорите…');
        };
        rec.start();
      }catch(_){}
    }
  }
  if(opts.sampleText){
    finalText=opts.sampleText;
    transEl.classList.remove('empty');
    transEl.textContent=opts.sampleText;
  }
};
function onMic(){O.openVoiceModal()}
function updateChips(){
  const m=S.model,mi=m&&O.modelInfo(m.providerID,m.modelID);
  const ag=S.agents.find(a=>a.name===S.agent);
  const agName=ag?ag.name:(S.agent||'Build');
  const spanAg=agentChip.querySelector('span');
  if(spanAg)spanAg.textContent=agName.charAt(0).toUpperCase()+agName.slice(1);
  let mName=O.tr('Select model','Выбрать модель');
  if(mi)mName=mi.name||m.modelID;
  else if(m)mName=m.modelID;
  const spanMo=modelChip.querySelector('span');
  if(spanMo)spanMo.textContent=mName;
  const capabilities=modelChip.querySelector('.model-capabilities');
  if(capabilities){
    capabilities.textContent='';
    const input=mi&&mi.modalities&&mi.modalities.input;
    const vision=Boolean(mi&&(mi.attachment===true||mi.capabilities&&mi.capabilities.input&&mi.capabilities.input.image||Array.isArray(input)&&input.includes('image')||Array.isArray(mi.modalities)&&mi.modalities.includes('image')));
    const reasoning=Boolean(mi&&(mi.reasoning||mi.variants&&Object.keys(mi.variants).length||mi.capabilities&&mi.capabilities.reasoning));
    if(reasoning)capabilities.append(O.icon('reasoning'));
    if(vision)capabilities.append(O.icon('vision'));
  }
  const mk=m?(m.providerID+'/'+m.modelID):'';
  lastModelKey=mk;
  const nokey=!m&&S.up;
  nokeyEl.classList.toggle('hide',!nokey);
  ta.disabled=!S.up;
  if(ta.disabled){
    ta.placeholder=O.tr('Waiting for the local runtime...','Ожидание локального сервера...');
  }else{
    ta.placeholder=O.tr('Message Liry…','Сообщение Лири…');
  }
  updateSend();
}
function updateSend(){
  const b=busy(),has=!!ta.value.trim()||!!atts.length||!!pathAtts.length;
  sendBtn.className=b&&!has?'stop':(has?'ready':'');
  sendBtn.textContent='';
  sendBtn.append(O.icon(b&&!has?'stop':'send'));
  sendBtn.disabled=!b&&!has;
}
function autosize(){
  ta.style.height='auto';
  ta.style.height=Math.min(ta.scrollHeight,180)+'px';
}
const BUILTINS=[
 {n:'new',d:'Начать новую сессию',i:'plus',run:()=>O.newSession()},
 {n:'sessions',d:'Переключить сессию',i:'list',run:()=>O.openSessions()},
 {n:'models',d:'Выбрать модель',i:'cpu',run:()=>O.openModels()},
 {n:'agents',d:'Выбрать агента',i:'bot',run:()=>O.openAgents()},
 {n:'widgets',d:'Интерактивные виджеты HUD',i:'sliders',run:()=>O.openWidgetsModal()},
 {n:'preview',d:'Веб-предпросмотр проекта',i:'globe',run:arg=>O.openPreview(arg)},
 {n:'open',d:'Открыть приложение Android (например /open telegram)',i:'out',run:arg=>O.dispatchAction('open_app',arg)},
 {n:'connect',d:'Подключить провайдера (OpenCode Zen, OpenAI, ...)',i:'key',run:()=>O.openConnect()},
 {n:'init',d:'Создать или обновить AGENTS.md',i:'doc',run:()=>doInit()},
 {n:'undo',d:'Отменить последнее сообщение и его изменения файлов',i:'undo',run:()=>doUndo()},
 {n:'redo',d:'Вернуть отменённые изменения',i:'redo',run:()=>doRedo()},
  {n:'compact',d:'Сжать сессию, чтобы освободить контекст',i:'refresh',run:()=>doCompact()},
 {n:'share',d:'Поделиться сессией',i:'share',run:()=>doShare()},
 {n:'unshare',d:'Отключить шаринг',i:'share',run:()=>doUnshare()},
 {n:'export',d:'Экспорт диалога в Markdown',i:'down',run:()=>doExport()},
 {n:'themes',d:'Сменить тему',i:'palette',run:()=>O.openThemes()},
 {n:'thinking',d:'Показать или скрыть размышления',i:'bulb',run:()=>{S.opts.thinking=!S.opts.thinking;O.saveOpts();renderAll()}},
 {n:'details',d:'Раскрыть или закрепить детали инструментов',i:'code',run:()=>{S.opts.details=!S.opts.details;O.saveOpts();renderAll()}},
 {n:'connectors',d:'Коннекторы: GitHub, Magnific, Meshy и другие',i:'plug',run:()=>O.openConnectors&&O.openConnectors()},
 {n:'status',d:'Серверы MCP, LSP и плагины',i:'server',run:()=>O.openStatus()},
 {n:'files',d:'Файлы проекта',i:'folder',run:()=>O.setTab('files')},
 {n:'terminal',d:'Терминал',i:'terminal',run:()=>O.setTab('term')},
 {n:'settings',d:'Настройки приложения',i:'sliders',run:()=>O.openSettings()},
 {n:'help',d:'Что я умею',i:'info',run:()=>O.openHelp()},
 {n:'exit',d:'Свернуть приложение (сервер продолжает работать)',i:'out',run:()=>OC.minimize()}];
async function sess(){if(S.sid)return S.sid;const s=await O.newSession();return s.id}
async function doInit(){if(!S.model)return O.openConnect();try{const sid=await sess();api('POST','/session/'+sid+'/init',{messageID:O.mid(),providerID:S.model.providerID,modelID:S.model.modelID},{timeout:3600000}).catch(e=>O.toast(e.message))}catch(e){O.toast(e.message)}}
async function doUndo(){const l=O.visibleMsgs(S.sid||'').filter(m=>m.info.role==='user'&&!m.info.img);if(!l.length)return O.toast('Нечего отменять');revertTo(l[l.length-1])}
async function doRedo(){try{await api('POST','/session/'+S.sid+'/unrevert',{})}catch(e){O.toast(e.message)}}
 async function doCompact(){if(!S.sid||!S.model||chatRoot&&chatRoot.classList.contains('is-compacting'))return false;const sid=S.sid;chatRoot&&chatRoot.classList.add('is-compacting');O.toast(O.tr('Compacting context…','Сжимаю контекст…'),1600);try{await api('POST','/session/'+sid+'/summarize',{providerID:S.model.providerID,modelID:S.model.modelID},{timeout:600000});await O.syncSessionMessages(sid);O.toast(O.tr('Context compacted','Контекст сжат'));return true}catch(e){O.toast(e.message,3500);return false}finally{chatRoot&&chatRoot.classList.remove('is-compacting')}}
 O.compactSession=doCompact;
async function doShare(){try{const s=await api('POST','/session/'+S.sid+'/share',{});const u=s.share&&s.share.url;if(u){O.native.copy(u);O.native.share(u)}}catch(e){O.toast(e.message)}}
async function doUnshare(){try{await api('DELETE','/session/'+S.sid+'/share');O.toast('Шаринг остановлен')}catch(e){O.toast(e.message)}}
function doExport(){if(!S.sid)return;const md=O.visibleMsgs(S.sid).map(m=>'## '+(m.info.role==='user'?'Пользователь':'Ассистент')+'\n\n'+m.parts.filter(p=>p.type==='text'&&!p.synthetic).map(p=>p.text).join('\n\n')).join('\n\n');O.native.share(md)}
O.builtins=BUILTINS;
function hidePop(){popEl.classList.add('hide');popEl.textContent=''}
function showPop(items){popEl.textContent='';if(!items.length){hidePop();return}popEl.classList.remove('hide');
  items.slice(0,40).forEach(it=>popEl.append(h('button',{class:'it',style:{width:'100%',textAlign:'left'},onclick:it.pick},it.icon?it.icon:null,h('b',null,it.t),h('span',{class:'d grow'},it.d||''))))}
let atTimer;
function onInput(){autosize();updateSend();const v=ta.value,pos=ta.selectionStart||0,before=v.slice(0,pos);
  const sm=/^\/(\S*)$/.exec(before);
  if(sm){const q=sm[1].toLowerCase();
    const srv=(S.commands||[]).filter(c=>!BUILTINS.some(b=>b.n===c.name)).map(c=>({t:'/'+c.name,d:c.description||'Пользовательская команда',icon:O.icon('slash'),f:c.name,pick:()=>{ta.value='/'+c.name+' ';ta.focus();onInput()}}));
    const bi=BUILTINS.map(b=>({t:'/'+b.n,d:b.d,icon:O.icon(b.i),f:b.n,pick:()=>{ta.value='';autosize();hidePop();updateSend();b.run()}}));
    showPop([...bi,...srv].filter(x=>x.f.startsWith(q)||(q.length>1&&x.f.includes(q))));return}
  const am=/(?:^|\s)@(\S*)$/.exec(before);
  if(am){const q=am[1];clearTimeout(atTimer);atTimer=setTimeout(async()=>{
    const ags=O.subagents().filter(a=>a.name.startsWith(q)).map(a=>({t:'@'+a.name,d:a.description||'Субагент',icon:O.icon('bot'),pick:()=>insertMention('@'+a.name,{type:'agent',name:a.name},pos-q.length-1,pos)}));
    let files=[];try{files=await api('GET','/find/file?query='+encodeURIComponent(q)+'&limit=30')}catch{}
    const fi=(files||[]).map(f=>{const dir=f.endsWith('/');return{t:O.basename(f),d:f,icon:O.fileIcon(O.basename(f),dir),pick:()=>insertMention('@'+f,{type:'file',mime:dir?'application/x-directory':'text/plain',url:'file://'+S.dir+'/'+f.replace(/\/$/,''),filename:O.basename(f),source:{type:'file',path:S.dir+'/'+f.replace(/\/$/,''),text:{value:'@'+f,start:0,end:0}}},pos-q.length-1,pos)}});
    if(ta.value.slice(0,pos)===before)showPop([...ags,...fi])},160);return}
  hidePop()}
O.subagents=()=>(S.agents||[]).filter(a=>a.mode==='subagent'||a.mode==='all');
function insertMention(tok,part,from,to){ta.value=ta.value.slice(0,from)+tok+' '+ta.value.slice(to);const p=from+tok.length+1;ta.setSelectionRange(p,p);mentions.push({tok,part});hidePop();ta.focus();onInput()}
O.addMention=(path,isDir)=>{const rel=O.rel(path);const tok='@'+rel;const abs=path.startsWith('/')?path:S.dir+'/'+path;
  ta.value=(ta.value?ta.value+' ':'')+tok+' ';mentions.push({tok,part:{type:'file',mime:isDir?'application/x-directory':'text/plain',url:'file://'+abs,filename:O.basename(path),source:{type:'file',path:abs,text:{value:tok,start:0,end:0}}}});O.setTab('chat');ta.focus();onInput()};
const PATH_HEAD='Attached files (paths on the phone, content not included):';
const PATH_RE=/\n*Attached files \(paths on the phone[^)]*\):\n((?:- [^\n]+\n?)+)/;
// Вложения из системного «Поделиться» (native share): [{mime,filename,data(base64)}]
O.chatAttach=list=>{
  const mi=S.model&&O.modelInfo(S.model.providerID,S.model.modelID);
  (list||[]).slice(0,8).forEach(f=>{
    if(!f||!f.data)return;
    const mime=f.mime||'application/octet-stream';
    if(!mime.startsWith('text/')&&!mime.startsWith('image/')&&mime!=='application/pdf'&&mi&&mi.attachment===false){
      O.toast(O.tr('This model does not accept attachments','Эта модель не принимает вложения'));return;
    }
    const a={type:'file',mime,filename:f.filename||'shared',url:'data:'+mime+';base64,'+f.data};
    Object.defineProperty(a,'seq',{value:attSeq++});atts.push(a);
  });
  renderAtts();O.setTab('chat');
};
O.attachPath=(path,name,size)=>{if(!path)return;const abs=String(path).startsWith('/')?String(path):'/'+path;
  if(pathAtts.some(a=>a.path===abs))return;
  pathAtts.push({path:abs,name:name||O.basename(abs),size:size||null,seq:attSeq++});
  renderAtts();updateSend();ta.focus()};
const fmtSize=n=>{if(!n&&n!==0)return'';if(n<1024)return n+' Б';if(n<1048576)return (n/1024).toFixed(n<10240?1:0)+' КБ';return (n/1048576).toFixed(1)+' МБ'};
const shortDir=p=>{const d=O.dirname(p).replace(/^\/storage\/emulated\/0/,'/sdcard').replace(/^\/root(?=\/|$)/,'~');
  const parts=d.split('/').filter(Boolean);return d==='~'||d==='/'||(d.startsWith('~/')&&parts.length<=2)?d:'…/'+parts[parts.length-1]};
const attMeta=(name,size,path)=>{const ext=(O.ext(name)||'файл').toUpperCase();
  return [ext,fmtSize(size)||(path?shortDir(path):'')].filter(Boolean).join(' · ')};
const attThumb=(name,src)=>{
  const t=h('span',{class:'att-thumb'},O.fileBadge?O.fileBadge(name,false):O.fileIcon(name));
  if(src){const img=h('img',{src,alt:'',loading:'lazy'});img.onerror=()=>img.remove();t.append(img)}
  return t};
O.renderUserText=(el,text)=>{
  el.textContent='';const m=PATH_RE.exec(text||'');
  if(!m){el.textContent=text||'';return}
  const before=(text.slice(0,m.index)).trim();
  if(before)el.append(h('div',{class:'att-text'},before));
  const paths=m[1].split('\n').map(x=>x.replace(/^- /,'').trim()).filter(Boolean);
  el.append(h('div',{class:'att-grid'+(paths.length===1?' single':'')},paths.map(pp=>{
    const nm=O.basename(pp);
    const isImg=/\.(png|jpe?g|webp|gif|bmp|avif|heic)$/i.test(nm);
    const open=isImg?()=>{if(O.openImageLightbox)O.openImageLightbox(O.resolveMediaUrl?O.resolveMediaUrl(pp):pp,nm,nm);else O.openFile(pp)}:()=>O.openFile(pp);
    return h('button',{class:'att-card',title:pp,onclick:open},
      attThumb(nm,isImg&&O.resolveMediaUrl?O.resolveMediaUrl(pp):null),
      h('span',{class:'att-txt'},h('b',null,nm),h('i',null,attMeta(nm,null,pp))))})) )};
O.insertText=t=>{ta.value=t;onInput();ta.focus()};
function onFiles(){const files=[...fileIn.files];for(const f of files){
  const mi=S.model&&O.modelInfo(S.model.providerID,S.model.modelID);
  if(!(f.type||'').startsWith('text/')&&mi&&mi.attachment===false){O.toast('Эта модель не принимает вложения');continue}
  if(f.size>8e6){O.toast(f.name+' слишком большой (макс. 8 МБ)');continue}
  const r=new FileReader();r.onload=()=>{if(typeof r.result!=='string'){O.toast('Не удалось прочитать файл: '+f.name,3500);return}const a={type:'file',mime:f.type||'application/octet-stream',filename:f.name,url:r.result};
    Object.defineProperty(a,'size',{value:f.size});Object.defineProperty(a,'seq',{value:attSeq++});atts.push(a);renderAtts()};
  r.onerror=()=>O.toast('Не удалось прочитать файл: '+f.name,3500);
  try{r.readAsDataURL(f)}catch(e){O.toast('Не удалось прочитать файл: '+f.name,3500)}}}
function renderAtts(){
  const total=atts.length+pathAtts.length;
  attsEl.textContent='';attsEl.classList.toggle('hide',!total);
  if(!total){updateSend();return}
  const scroll=h('div',{class:'atts-scroll'});
  const item=(name,meta,src,onDel,title)=>h('span',{class:'att-item',title:title||name},
    attThumb(name,src),
    h('span',{class:'att-txt'},h('b',null,name),h('i',null,meta)),
    h('button',{class:'att-del','aria-label':O.tr('Remove','Убрать'),onclick:onDel},O.icon('x')));
  const merged=[...atts.map(a=>({a,path:false})),...pathAtts.map(a=>({a,path:true}))]
    .sort((x,y)=>(x.a.seq||0)-(y.a.seq||0));
  merged.forEach(({a,path})=>{
    if(path)scroll.append(item(a.name,attMeta(a.name,a.size,a.path),
      /\.(png|jpe?g|webp|gif|bmp|avif|heic)$/i.test(a.name)&&O.resolveMediaUrl?O.resolveMediaUrl(a.path):null,
      ()=>{pathAtts=pathAtts.filter(x=>x!==a);renderAtts()},a.path));
    else scroll.append(item(a.filename,attMeta(a.filename,a.size),
      (a.mime||'').startsWith('image/')?a.url:null,
      ()=>{atts=atts.filter(x=>x!==a);renderAtts()}));
  });
  attsEl.append(
    h('div',{class:'atts-head'},h('span',null,O.tr('Attachments','Вложения')+' · '+total),
      total>1?h('button',{class:'atts-clear',onclick:()=>{atts=[];pathAtts=[];renderAtts()}},O.tr('Clear all','Убрать все')):null),
    scroll);
  updateSend()}

// «Лири печатает»: маленькое сообщение с тремя прыгающими точками, пропадает, когда начинается текст
const typingBubble=()=>h('span',{class:'typing',role:'status','aria-label':O.tr('Liry is typing','Лири печатает')},h('i'),h('i'),h('i'));
let pending=null,pendingEl=null;
const warpRetryJobs=new Map();
const quotaError=e=>/FreeUsageLimitError|GoUsageLimitError|BudgetLimitError|insufficient_quota|insufficient credit|quota\s+(?:exceeded|exhausted)|billing.{0,20}(?:limit|hard)/i.test(String(e&&((e.data&&e.data.message)||e.message||e.name)||''));
if(O.on)O.on('serror',p=>{
  if(!p||!p.sessionID||p.sessionID!==S.sid||!quotaError(p.error)||!O.native||!O.native.warpStatus)return;
  const st=O.native.warpStatus();
  if(!st||st.mode==='direct'||st.enabled===false||st.autoRotate===false||warpRetryJobs.has(p.sessionID))return;
  const last=O.visibleMsgs(p.sessionID).slice(-1)[0];
  if(!last||last.info.role!=='user'||!last.info.id)return;
  const msg=O.msgs(p.sessionID).idx.get(last.info.id);
  const parts=(msg&&msg.parts||[]).filter(x=>x.type==='text'&&x.text).map(x=>({type:'text',text:x.text}));
  if(!parts.length)return;
  const job={sid:p.sessionID,body:{messageID:O.mid(),agent:sendAgent(),model:S.model,variant:S.variant||undefined,system:systemText(),parts}};
  warpRetryJobs.set(p.sessionID,job);
  for(const m of O.visibleMsgs(p.sessionID))if(m.info.role==='assistant'){
    const el=msgEls.get(m.info.id);
    if(el){el.firstChild.querySelector(':scope>.errbox')?.remove();markEmpty(el)}
  }
  setTimeout(()=>{if(warpRetryJobs.get(p.sessionID)===job){warpRetryJobs.delete(p.sessionID);O.toast(O.tr('WARP rotation timed out','Время ротации WARP истекло'),5000)}},180000);
  const started=O.native.warpRotate(p.sessionID);
  if(started===false)warpRetryJobs.delete(p.sessionID);
  else O.toast(O.tr('Rotating IP before retrying the request','Меняем IP перед повтором запроса'),3000);
});
function hidePending(){if(pendingEl){pendingEl.remove();pendingEl=null}}
function showPending(){hidePending();pendingEl=h('div',{class:'status-line pending-line'},typingBubble());msgsEl.append(pendingEl);scrollEnd(true)}
async function onSend(opts){
  const voice=Boolean(opts&&opts.voice);
  if(pending)return false;
  if(busy()&&(ta.value.trim()||atts.length||pathAtts.length)){
    const q={sid:S.sid,text:ta.value.trim(),atts:atts.slice(),paths:pathAtts.slice()};
    if(queuedFollowup){q.text=queuedFollowup.text+'\n\n'+q.text;q.atts=queuedFollowup.atts.concat(q.atts);q.paths=queuedFollowup.paths.concat(q.paths)}
    queuedFollowup=q;clear();updateSend();
    api('POST','/session/'+S.sid+'/abort',{}).catch(()=>{});
    O.toast('Сообщение поставлено следующим. Останавливаю текущий шаг, затем передам его Лири.',2200);return true;
  }
  if(!busy()&&!ta.value.trim()&&!atts.length&&!pathAtts.length){
    const box=O.$('#composer .cbox');
    if(box){box.classList.remove('shake');void box.offsetWidth;box.classList.add('shake')}
    if(O.playSfx)O.playSfx('error');
    return false;
  }
  if(chatRoot&&chatRoot.classList.contains('is-empty')){
    chatRoot.classList.add('chat-launching');
    setTimeout(()=>chatRoot.classList.remove('chat-launching'),380);
  }
  if(sendBtn){sendBtn.classList.remove('pulse-send');void sendBtn.offsetWidth;sendBtn.classList.add('pulse-send')}
  if(O.playSfx&&!voice)O.playSfx('send');
  if(busy()&&!ta.value.trim()&&!atts.length&&!pathAtts.length){try{await api('POST','/session/'+S.sid+'/abort',{})}catch(e){O.toast(e.message)}return false}
  const text=ta.value.trim();if(!text&&!atts.length&&!pathAtts.length)return false;
  const cm=voice?null:/^\/(\S+)(?:\s+([\s\S]*))?$/.exec(text);
  if(cm){const b=BUILTINS.find(x=>x.n===cm[1]);if(b){clear();b.run(cm[2]);return}
    const sc=(S.commands||[]).find(c=>c.name===cm[1]);
    if(sc){if(!S.model)return O.openConnect();clear();try{const sid=await sess();api('POST','/session/'+sid+'/command',{command:sc.name,arguments:cm[2]||'',agent:S.agent,model:modelStr()},{timeout:3600000}).catch(e=>O.toast(e.message))}catch(e){O.toast(e.message)}return}}

  if(!S.up&&!(O.native.state()||{}).ready){O.toast(O.tr('The local server is still starting. Your message is kept.','Локальный сервер ещё запускается. Сообщение сохранено в поле ввода.'),4000);return false}
  if(!S.model){O.toast('Подключите провайдера, чтобы выбрать модель');O.openConnect();return false}
  if(!O.modelOnline({pid:S.model.providerID,mid:S.model.modelID})){
    O.toast(O.tr('This model is offline. Select another one.','Модель недоступна. Выберите другую.'));
    O.openModels();return false;
  }
  if(S.model.providerID==='hyxem'&&O.hyxemHasKey&&!O.hyxemHasKey()){if(O.hyxemAsk)O.hyxemAsk(S.model.modelID);return false}
  if(!voice&&text.startsWith('!')){const cmd=text.slice(1).trim();
    if(/^opencode(\s+tui)?\s*$/i.test(cmd)){O.toast('Приложение уже является интерфейсом OpenCode. TUI — во вкладке «Терминал» → Shell, агент — во вкладке «Чат»',6000);clear();return}
    clear();try{const sid=await sess();api('POST','/session/'+sid+'/shell',{agent:S.agent,model:S.model,command:cmd},{timeout:3600000}).catch(e=>O.toast(e.message))}catch(e){O.toast(e.message)}return}
  if(O.imggen.isSelected()){
    if(voice){O.toast(O.tr('Image models do not work in voice chat','Картиночная модель не работает в голосовом чате'));return false}
    const photos=atts.filter(a=>(a.mime||'').startsWith('image/')&&/^data:/.test(a.url||''));
    if(pathAtts.length||photos.length!==atts.length){O.toast(O.tr('Edit mode takes photos only: one character photo, a second for the pose. Remove the other attachments.','Для edit нужны только фото: первое — персонаж, второе — поза. Уберите остальные вложения.'),3500);return false}
    if(photos.length>2){O.toast(O.tr('Attach at most two photos: the first is the character, the second is the pose.','Можно прикрепить не больше двух фото: первое — персонаж, второе — поза.'),3500);return false}
    return sendImage(text,photos);
  }
  const parts=[];
  try{
    if(O.updateReadmeForModel && S.model && S.model.modelID){
      O.updateReadmeForModel(S.model.modelID);
    }
  }catch(_){}
  let sendText=pathAtts.length?(text?text+'\n\n':'')+PATH_HEAD+'\n'+pathAtts.map(a=>'- '+a.path).join('\n'):text;
  if(!voice&&sendText&&O.takeQuote)sendText=O.takeQuote(sendText);   // ответ с цитатой
  const savedPaths=pathAtts.slice();
  if(sendText)parts.push({type:'text',text:sendText});
  mentions.filter(m=>text.includes(m.tok)).forEach(m=>{const p=JSON.parse(JSON.stringify(m.part));if(p.source&&p.source.text){p.source.text.start=sendText.indexOf(m.tok);p.source.text.end=p.source.text.start+m.tok.length}parts.push(p)});
  atts.forEach(a=>parts.push(a));
  const mid=O.mid();clear();if(!voice)bus.emit('send');
  if(!S.sid){
    const info={id:mid,sessionID:'',role:'user',time:{created:Date.now()},agent:S.agent,model:S.model};
    pending={info,local:true,parts:parts.map((p,i)=>Object.assign({id:'prt_local'+i,sessionID:'',messageID:mid},p))};
    renderAll();showPending();
  }
  try{const sid=await sess();
    if(!sid)throw new Error(O.tr('Could not create session','Не удалось создать сессию'));
    if(chatRoot)chatRoot.classList.remove('chat-launching','is-empty');
    const m=O.upsertMsg({id:mid,sessionID:sid,role:'user',time:{created:Date.now()},agent:S.agent,model:S.model});m.local=true;
    m.parts=parts.map((p,i)=>Object.assign({id:'prt_local'+i,sessionID:sid,messageID:mid},p));pending=null;bus.emit('msg',sid,m);hidePending();scrollEnd(true);
    if(!onDevice()&&O.contextAutoCompact)await O.contextAutoCompact();
    if(!onDevice()&&O.teamSync&&O.team&&O.team.mode!=='off')await O.teamSync();
    await api('POST','/session/'+sid+'/prompt_async',{messageID:mid,agent:sendAgent(),model:S.model,variant:(O.voiceChatActive?voiceVariant():S.variant)||undefined,system:systemText(),parts},{timeout:30000});
    return true;
  }catch(e){
    pending=null;hidePending();if(!S.sid)renderAll();
    const s=O.msgs(S.sid);s.list=s.list.filter(x=>x.info.id!==mid);s.idx.delete(mid);const el=msgEls.get(mid);if(el){el.remove();msgEls.delete(mid)}
    if(/quota|usage.?limit|rate.?limit|limit\s+reached|insufficient|exceeded|credit|\b429\b/i.test(String(e.message))){
      O.notifyLimit(O.tr('Limit Reached','Лимит исчерпан'),O.tr('Free quota limit reached.','Бесплатные лимиты закончились.'));
      O.showQuotaAccountModal(e.message);
    }else{
      O.toast(e.message,4000);
    }
    if(!voice){ta.value=text;pathAtts=savedPaths;renderAtts();onInput()}
    return false;
  }}
// Картинка: свой запрос и своя карточка, модель и variant пользователя не трогаются.
let sending=false;
async function sendImage(text,photos=[]){
  if(sending)return false;sending=true;
  const model=Object.assign({},S.model),variant=S.variant,fresh=!S.sid;
  clear();bus.emit('send');
  try{
    const sid=await sess();
    if(!sid)throw new Error(O.tr('Could not create session','Не удалось создать сессию'));
    if(chatRoot)chatRoot.classList.remove('chat-launching','is-empty');
    if(fresh){O.store.set('session.model.'+sid,model);S.model=model;S.variant=variant;bus.emit('meta')}   // новый чат не должен менять выбор
    O.imggen.start(sid,text,model,photos);scrollEnd(true);
    if(fresh)api('PATCH','/session/'+sid,{title:text.slice(0,60)}).catch(()=>{});
    return true;
  }catch(e){O.toast(e.message,4000);ta.value=text;atts=photos.slice();renderAtts();onInput();return false}
  finally{sending=false}
}
function clear(){wdNudges=0;ta.value='';atts=[];pathAtts=[];mentions=[];renderAtts();autosize();hidePop();updateSend()}
/* Voice answers are spoken: deep reasoning only adds seconds of silence. In voice mode pick the lightest
   reasoning variant the model offers (none/minimal/low/...); models without variants are left untouched. */
function voiceVariant(){
  if(!O.voiceChatActive||!S.model)return null;
  const mi=O.modelInfo(S.model.providerID,S.model.modelID);
  const vs=mi&&mi.variants?Object.keys(mi.variants):[];
  if(!vs.length)return null;
  for(const k of ['none','off','minimal','low','instant','fast','light','small'])if(vs.includes(k))return k;
  return null;
}
async function sendVoice(text){
  // The composer may hold a draft and attachments: a spoken phrase must
  // neither overwrite the draft nor drag the attachments along with it.
  const draft=ta.value,savedAtts=atts,savedPathAtts=pathAtts;
  atts=[];pathAtts=[];ta.value=text;onInput();
  let ok=false;
  try{ok=await onSend({voice:true})}finally{
    ta.value=draft;atts=savedAtts;pathAtts=savedPathAtts;renderAtts();onInput();
  }
  if(!ok)throw new Error(O.tr('Could not send the message','Не удалось отправить сообщение'));
}
O.chat={renderAll,sess,sendVoice,focus:()=>ta&&ta.focus()};
})();
