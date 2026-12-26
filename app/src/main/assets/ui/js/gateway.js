// Общий API Liry Cloud.
// Обычный пользователь ничего не настраивает: модели администратора сами появляются в списке.
// Ключи, ротация, лимиты и проверки живут на сервере (cloudflare/hub). Экран ниже виден только администратору.
(()=>{
const O=window.OCM,h=O.h,PID='liry-cloud';
const hubUrl=()=>((O.newsCfg&&O.newsCfg.get().url)||window.LIRY_HUB||'').replace(/\/+$/,'');
const adminToken=()=>(O.newsCfg&&O.newsCfg.get().token)||'';
const uid=()=>{let u=O.store.get('hub_uid','');if(!/^u_[A-Za-z0-9_-]{16,64}$/.test(u)){
  const a=new Uint8Array(18);crypto.getRandomValues(a);u='u_'+btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');O.store.set('hub_uid',u)}return u};

async function req(path,{token,method='GET',body,timeout=25000}={}){
  const b=hubUrl();
  if(!/^https:\/\//.test(b))throw Error('Не задан адрес сервера');
  const r=await O.extFetch(b+path,{method,headers:{Authorization:'Bearer '+(token||uid()),'Content-Type':'application/json'},body,timeout});
  if(!r.ok)throw Error((r.data&&(r.data.message||r.data.error))||('Ошибка '+r.status));
  return r.data;
}

/* ---------- модели для всех пользователей ---------- */
let busy=false,last=0;
async function sync(force){
  const b=hubUrl();
  if(!b||busy||(!force&&Date.now()-last<60000))return 0;
  busy=true;
  try{
    const {data}=await req('/v1/models');last=Date.now();
    const list=Array.isArray(data)?data:[];
    const prev=O.readCfgObj().provider?.[PID];
    const sig=list.map(m=>m.id+':'+(m.kind||'text')).join(',');
    const prevSig=Object.entries(prev?.models||{}).map(([id,m])=>id+':'+(m.kind||'text')).join(',');
    const same=prev&&prev.options?.baseURL===b+'/v1'&&prevSig===sig;
    if(same||(!prev&&!list.length))return list.length;
    const models=Object.fromEntries(list.map(m=>[m.id,m.kind==='image'
      ?{name:m.name||m.id,kind:'image',modalities:{input:['text'],output:['image']},tool_call:false}
      :{name:m.name||m.id,tool_call:true}]));
    await O.saveProviderConfig(PID,{npm:'@ai-sdk/openai-compatible',name:'Liry Cloud',options:{baseURL:b+'/v1',apiKey:uid()},models},uid());
    O.bus.emit('meta');
    return list.length;
  }catch(e){return 0}finally{busy=false}
}
O.gateway={sync,url:hubUrl};
// Сервер проверяет модели раз в 5 минут — список обновляем так же часто, но не посреди ответа (смена настроек перезагружает ядро).
O.refreshShared=()=>{if(!document.hidden&&O.S.up&&!Object.keys(O.S.status||{}).some(O.isSessionBusy))sync(false)};
setInterval(O.refreshShared,5*60000);

/* ---------- экран администратора ---------- */
const fmt=t=>{const d=new Date(t),now=Date.now(),hm=d.toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'});
  return t-now>20*3600e3?d.toLocaleDateString('ru',{day:'numeric',month:'short'})+' '+hm:hm};
const STAT={ok:['Работает','ok'],cooldown:['Пауза','mut'],exhausted:['Лимит','err'],invalid:['Недействителен','err']};
const stat=k=>{const s=STAT[k.status]||['?','mut'];return s[0]+((k.status==='cooldown'||k.status==='exhausted')&&k.until?' до '+fmt(k.until):'')};
const field=(ph,type='text')=>h('input',{placeholder:ph,type,autocomplete:'off',autocapitalize:'off',spellcheck:false});
const areaFld=ph=>h('textarea',{placeholder:ph,rows:4,class:'mono',autocapitalize:'off',spellcheck:false});

O.openSharedApi=()=>{
  if(!O.isAdmin())return;
  const body=h('div',{class:'lcx-page'});
  const s=O.sheet('Общий API',body,{hud:true,full:true});
  let st=null;
  const call=(path,o)=>req(path,Object.assign({token:adminToken()},o||{}));

  function setup(){
    const c=O.newsCfg.get();
    const url=field('https://liry-hub.ваш-поддомен.workers.dev');url.value=c.url||window.LIRY_HUB||'';
    const tok=field('Токен администратора','password');tok.value=c.token||'';
    const msg=h('p',{class:'mut s'},'Адрес и токен те же, что у ленты новостей. Развёртывание описано в cloudflare/hub/README.md.');
    body.replaceChildren(h('div',{class:'lcx-card'},h('div',{class:'lcx-title'},'Сервер'),url,tok,msg,
      h('button',{class:'btn pri wide',onclick:()=>{O.newsCfg.set({url:url.value.trim().replace(/\/+$/,''),token:tok.value.trim()});load()}},'Подключить')));
  }
  async function load(){
    body.replaceChildren(h('p',{class:'mut s'},'Загрузка…'));
    try{st=await call('/admin/state');main()}catch(e){
      body.replaceChildren(h('p',{class:'lcx-err'},e.message),h('button',{class:'btn wide',onclick:setup},'Изменить адрес и токен'),h('button',{class:'btn wide',onclick:load},'Повторить'))}
  }
  const keysOf=p=>st.keys.filter(k=>k.provider===p);
  function main(){
    const total=st.keys.length,ok=st.keys.filter(k=>k.status==='ok').length,shown=st.models.filter(m=>m.available).length;
    const rows=Object.entries(st.providers).map(([pid,p])=>{
      const ks=keysOf(pid),w=ks.filter(k=>k.status==='ok').length;
      const sub=ks.length?w+' из '+ks.length+' ключей работают'+(ks.length>w?' · '+ks.filter(k=>k.status!=='ok').map(k=>stat(k)).slice(0,1)[0]:''):'Ключей нет';
      return O.listRow('key',p.name,sub,h('span',{class:'lcx-tag '+(ks.length?(w?'ok':'err'):'')},ks.length?String(ks.length):'+'),()=>provider(pid));
    });
    body.replaceChildren(
      h('div',{class:'lcx-card'},h('div',{class:'lcx-title'},'Состояние'),
        h('div',{class:'lcx-sub'},'Работает ключей: '+ok+' из '+total+'. Моделей у пользователей: '+shown+'.'),
        h('div',{class:'lcx-sub'},'Свои API сервер проверяет раз в 5 минут; не ответившие за 10 секунд скрываются до следующей проверки. Остальных провайдеров не проверяет. Ключи с лимитом ждут сброса и возвращаются сами.')),
      h('div',{class:'settings-group'},...rows),
      h('button',{class:'btn wide',onclick:async e=>{const b=e.currentTarget;b.disabled=true;
        try{const r=await call('/admin/probe',{method:'POST',timeout:60000});O.toast(r.due?'Проверено моделей: '+r.checked+' из '+r.due:'Свои API уже проверены за последние 5 минут');await load();sync(true)}catch(x){O.toast(x.message)}b.disabled=false}},'Проверить свои API'),
      h('button',{class:'btn wide',onclick:setup},'Адрес и токен'));
  }

  function provider(pid){
    const p=st.providers[pid],isCustom=!!p.custom;
    const box=h('div',{class:'lcx-page'}),sh=O.sheet(p.name,box,{hud:true,full:true});
    const msg=h('p',{class:'mut s'});
    const keys=h('div'),models=h('div'),found=h('div');
    const base=isCustom?field('https://api.example.com/v1'):null;
    const ta=areaFld(isCustom?'Ключи, по одному в строке':(p.keyHint?p.keyHint+' · по одному в строке':'Ключи, по одному в строке'));
    const done=async()=>{st=await call('/admin/state');drawKeys();drawModels()};

    function drawKeys(){
      const list=keysOf(pid).filter(k=>!isCustom||!base||true);
      keys.replaceChildren(...(list.length?list.map(k=>{
        const s=STAT[k.status]||['?','mut'];
        return h('div',{class:'lcx-card'},
          h('div',{class:'lcx-row'},h('div',{class:'lcx-main'},
            h('div',{class:'lcx-title mono'},k.key),
            h('div',{class:'lcx-meta'},h('span',{class:'lcx-tag '+s[1]},stat(k)),k.base?h('span',{class:'lcx-ver'},k.base.replace(/^https:\/\//,'')):null)),
            h('div',{class:'lcx-act'},
              h('button',{class:'btn sm',onclick:async e=>{const b=e.currentTarget;b.disabled=true;
                try{const r=await call('/admin/keys/'+k.id+'/test',{method:'POST'});O.toast(r.ok?'Ключ работает · '+r.ms+' мс':(r.kind==='exhausted'?'Лимит исчерпан':r.kind==='invalid'?'Ключ недействителен':'Нет ответа ('+(r.status||'сеть')+')'));await done()}catch(x){O.toast(x.message)}b.disabled=false}},'Проверить'),
              h('button',{class:'ibtn s',title:'Удалить',onclick:async()=>{if(!await O.confirm('Удалить ключ?',k.key,'Удалить',true))return;await call('/admin/keys/'+k.id,{method:'DELETE'});await done()}},O.icon('trash')))),
          k.reason&&k.status!=='ok'?h('div',{class:'lcx-sub'},'Причина: '+k.reason):null,
          k.blocks&&k.blocks.length?h('div',{class:'lcx-sub'},'Отдельные модели на паузе: '+k.blocks.map(b=>b.model+' ('+(b.kind==='exhausted'?'лимит':b.kind==='invalid'?'нет доступа':'пауза')+' до '+fmt(b.until)+')').join(', ')):null,
          h('div',{class:'lcx-sub'},'Запросов всего: '+k.used+' · сегодня: '+k.dayUsed));
      }):[h('p',{class:'mut s'},'Ключей пока нет.')]));
    }
    // как прошла последняя проверка своего API: время ответа или причина отказа
    const ago=t=>{const min=Math.round((Date.now()-t)/60000);return min<1?'только что':min<60?min+' мин назад':fmt(t)};
    const probeText=m=>(m.note?m.note:m.ms?'ответ за '+(m.ms/1000).toFixed(1).replace('.',',')+' с':'проверена')+' · '+ago(m.checked);
    function drawModels(){
      const mine=st.models.filter(m=>m.provider===pid);
      models.replaceChildren(...(mine.length?mine.map(m=>h('div',{class:'lcx-row lcx-line'},
        O.brandIcon&&O.brandIcon(m.model),h('div',{class:'lcx-main'},h('div',{class:'lcx-title'},m.name),h('div',{class:'lcx-meta'},h('span',{class:'lcx-tag '+(!m.enabled?'':m.available?'ok':'err')},!m.enabled?'Выключена':m.available?'В списке':m.online===false?'Скрыта: нет ответа':'Скрыта: нет рабочего ключа'),
          isCustom&&m.checked?h('span',{class:'lcx-ver lcx-probe'},probeText(m)):null)),
        h('button',{class:'ibtn s',onclick:()=>save(st.models.filter(x=>x.id!==m.id))},O.icon('trash')))):[h('p',{class:'mut s'},'Модели не выбраны.')]));
    }
    const asList=arr=>arr.map(m=>({provider:m.provider,base:m.base||'',model:m.model,name:m.name,enabled:m.enabled!==false}));
    async function save(next){try{await call('/admin/models',{method:'PUT',body:{models:asList(next)}});await done();sync(true)}catch(e){O.toast(e.message)}}

    const addBtn=h('button',{class:'btn pri wide',onclick:async e=>{
      const b=e.currentTarget;b.disabled=true;
      try{
        const r=await call('/admin/keys',{method:'POST',body:{provider:pid,keys:ta.value,base:base?base.value.trim():''}});
        ta.value='';msg.textContent='Добавлено ключей: '+r.added+(r.dup?' · повторов: '+r.dup:'');await done();
      }catch(x){msg.textContent=x.message}b.disabled=false}},'Добавить ключи');
    const pingBtn=isCustom?h('button',{class:'btn wide',onclick:async e=>{
      const b=e.currentTarget;b.disabled=true;msg.textContent='Прозвон…';
      try{const key=ta.value.split(/[\n,;]+/).map(x=>x.trim()).find(Boolean)||'';
        const r=await call('/admin/ping',{method:'POST',body:{base:base.value.trim(),key}});
        msg.textContent=r.ok?'Отвечает за '+r.ms+' мс. Найдено моделей: '+r.models.length:(r.kind==='invalid'?'Ключ не подошёл (401/403)':r.error||'Нет ответа ('+(r.status||'сеть')+')');
        if(r.ok&&r.models.length)showFound(r.models)}catch(x){msg.textContent=x.message}b.disabled=false}},'Прозвонить API'):null;

    function showFound(ids){
      const have=new Set(st.models.filter(m=>m.provider===pid&&(!isCustom||m.base===(base?base.value.trim().replace(/\/+$/,''):''))).map(m=>m.model));
      const pick=new Set(have),q=field('Поиск модели'),list=h('div');
      const draw=()=>list.replaceChildren(...ids.filter(i=>i.toLowerCase().includes(q.value.trim().toLowerCase())).slice(0,60).map(i=>O.toggleRow('cpu',i,'',pick.has(i),v=>{v?pick.add(i):pick.delete(i)})));
      q.addEventListener('input',draw);draw();
      found.replaceChildren(q,list,h('button',{class:'btn pri wide',onclick:async()=>{
        const b0=isCustom?base.value.trim().replace(/\/+$/,''):'';
        const keep=st.models.filter(m=>m.provider!==pid||(isCustom&&m.base!==b0));
        const mineOld=new Map(st.models.filter(m=>m.provider===pid).map(m=>[m.model,m]));
        const add=[...pick].map(id=>mineOld.get(id)||{provider:pid,base:b0,model:id,name:id,enabled:true});
        await save([...keep,...add]);found.replaceChildren();msg.textContent='Сохранено. Сервер проверит модели в течение 5 минут.'}},'Сохранить выбор'));
    }
    const discover=h('button',{class:'btn wide',onclick:async e=>{
      const b=e.currentTarget;b.disabled=true;msg.textContent='Ищу модели…';
      try{const r=await call('/admin/discover',{method:'POST',body:{provider:pid,base:base?base.value.trim():''}});
        msg.textContent=r.fallback?'Провайдер не отдал список, показаны популярные модели':'Найдено моделей: '+r.models.length;showFound(r.models)}
      catch(x){msg.textContent=x.message}b.disabled=false}},'Найти модели');

    box.append(h('div',{class:'lcx-label'},'Ключи'),keys,
      h('div',{class:'lcx-card'},base,ta,addBtn,pingBtn),
      h('div',{class:'lcx-label'},'Модели'),models,discover,found,msg);
    drawKeys();drawModels();
  }
  if(hubUrl()&&adminToken())load();else setup();
};
})();
