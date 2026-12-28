// Первый запуск: разрешения → выбор языка + распаковка Linux (параллельно) →
// профиль → запуск. Всё на стекле, по-русски, без технического мусора.
(function(){
const O=window.OCM,h=O.h;let el=null,entered=false,permsRender=null,waitT=null,inst=null;
const screen=(...k)=>{if(!el){el=h('div',{id:'boot'});document.body.append(el)}

  el.textContent='';el.append(h('div',{class:'center'},...k.flat()));return el};


O.bootHide=()=>{if(el){el.remove();el=null}};
const logo=()=>[h('img',{class:'boot-liry',src:window.OCM_LIRY_ASSETS.poster}),h('b',{style:{fontSize:'22px'}},'Liry Code')];

// Универсальная стеклянная карточка-экран онбординга.
const card=(...kids)=>h('div',{class:'glass-card'},...kids);

let awaitingSignin=false;
function login(msg){
  const st=O.native.state();
  let em=null,gb=null,gbtn=null;
  const error=h('div',{role:'alert',class:'err'});
  const goEmail=()=>{
    if(gb.disabled||!gb.isConnected)return;
    const v=em.value.trim();
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)){error.textContent='Введите корректный email';return}
    gb.disabled=true;error.textContent='';awaitingSignin=false;
    try{
      // Gate.run синхронный: Prefs уже обновлены, даже если событие потерялось.
      OC.signInEmail(v);
      const saved=O.native.state();
      if(saved.user!==v.toLowerCase()||saved.guest!==false)throw Error('profile mismatch');
      advance(saved);
    }catch(e){
      error.textContent='Не удалось создать профиль. Нажмите «Создать», чтобы повторить.';
    }finally{gb.disabled=false}
  };
  const emailBox=h('div',{style:{width:'100%',display:'flex',gap:'6px'}},
    em=h('input',{type:'email',placeholder:'ваша@почта.ru',autocapitalize:'off',autocorrect:'off',style:{flex:1,minWidth:0},onkeydown:e=>{if(e.key==='Enter')goEmail()}}),
    gb=h('button',{class:'btn pri',onclick:goEmail},'Создать'));
  if(st.user){
    // профиль уже есть на этом телефоне: продолжаем или создаём нового гостя
    screen(logo(),card(
      h('b',{style:{fontSize:'20px',textAlign:'center',display:'block'}},'Профиль на этом телефоне'),
      h('button',{class:'btn pri wide',style:{marginTop:'12px'},onclick:next},'Продолжить как '+(st.name||st.user)),
      h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:()=>{awaitingSignin=true;OC.signInGuest(true)}},O.icon('user'),'Новый профиль гостя'),
      h('div',{class:'note',style:{margin:'10px 0'}},'Новому гостю создастся свой случайный ник, пароль и отдельный профиль.')));
    return}
  screen(logo(),card(
    h('b',{style:{fontSize:'20px',textAlign:'center',display:'block'}},'Профиль на этом телефоне'),
    h('p',{class:'mut',style:{textAlign:'center'}},msg||'Чаты, файлы и ключи хранятся только на этом телефоне. Гостю ник и пароль создаются автоматически.'),
    gbtn=h('button',{class:'btn pri wide',style:{marginTop:'6px'},onclick:()=>{gbtn.disabled=true;awaitingSignin=true;OC.signInGuest(false)}},O.icon('user'),'Продолжить как гость'),
    h('details',{style:{width:'100%',marginTop:'10px'}},
      h('summary',{class:'mut',style:{cursor:'pointer',padding:'6px 0'}},'Войти по почте (не Google)'),
      h('p',{class:'mut s'},'Почта нужна только для имени профиля. Пароль не требуется, данные не покидают телефон.'),
      emailBox,error),
    st.googleConfigured?h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:()=>{awaitingSignin=true;OC.signIn()}},O.icon('user'),'Войти через Google'):null,
    h('span',{class:'mut s',style:{marginTop:'10px'}},'Бесплатные модели работают сразу. Свою квоту можно подключить позже: Настройки → Подписка Go.')))
}
function perms(){const render=()=>{const rows=O.permRows();const box=el&&el.querySelector('#pl');if(box){box.textContent='';box.append(...rows)}};permsRender=render;
  screen(h('img',{class:'boot-liry',src:window.OCM_LIRY_ASSETS.poster}),card(
    h('b',{class:'welcome-h'},'Привет, я Лири'),
    h('p',{class:'mut',style:{textAlign:'center',margin:'0 0 12px'}},'Чтобы работать с проектами и слышать вас, мне нужны разрешения.'),
    h('div',{id:'pl'},...O.permRows()),
    h('button',{class:'btn pri wide',style:{marginTop:'14px'},onclick:()=>{O.store.set('permsSeen',true);permsRender=null;next()}},'Продолжить')))}
// Экран выбора языка + параллельная распаковка Linux-окружения.
function langInstall(){
  const cur=O.store.get('lang','ru');
  const status=h('b',null,'…');
  const bar=h('i');
  const err=h('p',{class:'err'});
  const cont=h('button',{class:'btn pri wide',style:{marginTop:'12px'},disabled:true,onclick:()=>next()},O.tr('Continue','Продолжить'));
  const statusLine=h('p',{class:'mut s',style:{margin:'8px 2px 0',textAlign:'left',display:'flex',alignItems:'center',gap:'6px'}},h('span',{class:'spin',style:{width:'11px',height:'11px'}}),status);
  const langBtn=(code,label)=>{
    const b=h('button',{onclick:()=>{
      O.store.set('lang',code);cont.textContent=O.tr('Continue','Продолжить');
      [...langSeg.children].forEach(x=>x.classList.toggle('on',x===b));
    }},label);
    if(code===cur)b.classList.add('on');
    return b};
  const langSeg=h('div',{class:'lang-seg'},langBtn('ru','Русский'),langBtn('en','English'));
  screen(logo(),card(
    h('b',{style:{fontSize:'20px',textAlign:'center',display:'block'}},O.tr('Choose language','Язык')),
    langSeg,
    h('div',{class:'boot-progress-label'},h('span',null,O.tr('Unpacking the Linux environment…','Распаковка Linux-окружения…')),h('span',{id:'ipct'},'0%')),
    h('div',{class:'bar',style:{width:'100%'}},bar),
    statusLine,
    err,
    cont));
  inst={bar,msg:status,err,errLine:err,cont,pct:el.querySelector('#ipct'),line:statusLine};
  OC.install();
}
O.on('install',d=>{if(!inst||!el)return;
  if(d.error){inst.msg.textContent=O.tr('Installation failed','Установка не удалась');inst.errLine.textContent=d.error;inst.cont.disabled=false;
    if(!el.querySelector('.retry'))el.firstChild.append(h('button',{class:'btn retry',onclick:langInstall},O.icon('refresh'),O.tr('Retry','Повторить')));
    if(!el.querySelector('.reset'))el.firstChild.append(h('button',{class:'btn reset',style:{marginTop:'8px'},onclick:()=>OC.resetInstall()},O.icon('trash'),O.tr('Reset and install again','Сбросить и установить заново')))}
  else if(d.done){
    inst.bar.style.width='100%';inst.pct.textContent='100%';
    const c=inst.cont,line=inst.line;inst=null;
    c.disabled=false;
    const sp=line.querySelector('.spin');if(sp)sp.remove();
    line.textContent='';
    line.append(O.icon('check'),h('b',null,O.tr('Environment is ready','Окружение готово')));
  }
  else{inst.bar.style.width=d.pct+'%';if(inst.pct)inst.pct.textContent=Math.round(d.pct)+'%';inst.msg.textContent=O.tr('Unpacking…','Распаковка…')}});
function start(){
  const msg=h('p',{class:'mut'},'Запускаем агента'),err=h('p',{class:'err'}),extra=h('div');
  const spin=h('span',{class:'spin'});

  screen(logo(),card(
    h('div',{style:{display:'flex',gap:'8px',alignItems:'center',justifyContent:'center'}},spin,msg),err,extra));

  OC.start();clearTimeout(waitT);
  waitT=setTimeout(()=>{
    if(el&&!entered){
      extra.append(
        h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:()=>{O.bootHide();entered=true;O.enter()}},O.icon('doc'),'Читать кэшированные чаты, пока идёт запуск'),
        h('button',{class:'btn wide',style:{marginTop:'8px'},onclick:()=>{
          if(spin)spin.remove();
          msg.textContent='Сброс конфигурации...';
          if(window.OC&&OC.resetConfig)OC.resetConfig();else if(window.OC&&OC.restartServer)OC.restartServer();
        }},O.icon('refresh'),'Сбросить конфигурацию и перезапустить')
      );
    }
  },12000);
}
// Ник: спрашиваем один раз при входе, Лири потом обращается по нему.
let asking=false,readyWait=false;
function nick(after){
  asking=true;
  const done=()=>{if(!O.setNick(inp.value))return;asking=false;after()};
  const btn=h('button',{class:'btn pri wide nick-ok',style:{marginTop:'14px'},onclick:done},O.tr('Continue','Продолжить'));
  const inp=h('input',{class:'nick-in',placeholder:O.tr('Your nickname','Твой ник'),maxlength:24,autocomplete:'off',spellcheck:'false',enterkeyhint:'done',
    oninput:()=>{btn.disabled=!O.cleanNick(inp.value)},onkeydown:e=>{if(e.key==='Enter')done()}});
  inp.value=O.nick();btn.disabled=!inp.value;
  screen(h('img',{class:'boot-liry',src:window.OCM_LIRY_ASSETS.poster}),card(
    h('b',{class:'welcome-h'},O.tr('What is your name?','Как тебя зовут?')),
    h('p',{class:'mut',style:{textAlign:'center',margin:'0 0 14px'}},O.tr('I will call you by this name. You can change it in Settings.','Буду обращаться к тебе по этому имени. Его можно сменить в настройках.')),
    inp,btn));
}
function next(){advance(O.native.state())}
function advance(st){const p=st.perms||{};
  if(!O.store.get('permsSeen')&&!(p.notifications&&p.microphone&&p.files&&p.battery&&p.install))return perms();
  if(!st.installed)return langInstall();
  if(!st.user)return login();
  if(!O.store.get('nickAsked'))return nick(()=>readyWait?finish():next());
  start()}
function finish(){readyWait=false;clearTimeout(waitT);O.bootHide();if(!entered){entered=true;O.enter()}else O.reconnect()}
O.on('signin',d=>{if(!el||!awaitingSignin)return;awaitingSignin=false;d.ok?next():login(d.error||'Не удалось войти')});
O.on('perms',()=>{if(permsRender)permsRender()});
O.on('boot',d=>{
  if(!el)return;
  const e=el.querySelector('.err');
  if(e)e.textContent=d.error;
  const sp=el.querySelector('.spin');
  if(sp)sp.remove();
  const m=el.querySelector('.mut');
  if(m)m.textContent='Ошибка запуска сервера';
  if(!el.querySelector('.retry')){
    el.firstChild.append(
      h('button',{class:'btn retry pri wide',style:{marginTop:'10px'},onclick:start},O.icon('refresh'),'Повторить запуск'),
      h('button',{class:'btn wide',style:{marginTop:'8px'},onclick:()=>{if(window.OC&&OC.resetConfig)OC.resetConfig();start()}},O.icon('trash'),'Сбросить конфигурацию и запустить')
    );
  }
});
O.on('ready',()=>{if(asking){readyWait=true;return}finish()});
O.bootRun=()=>{const st=O.native.state();
  if(st.ready&&st.user&&st.installed){
    if(!O.store.get('nickAsked')){readyWait=true;nick(finish);return}
    entered=true;O.enter();return}
  next()};
})();
