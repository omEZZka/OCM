// Локальные модели: подборка и поиск по Hugging Face. Размер и sha256 берутся у самого Hugging Face.
(() => {
  const O=window.OCM, h=O.h;
  const HF='https://huggingface.co';
  // [репозиторий, название, примерный вес МБ, раздел, о чём]
  const PICKS=[
    ['Qwen/Qwen2.5-0.5B-Instruct-GGUF','Qwen 2.5 · 0.5B',400,'text','самая лёгкая'],
    ['Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF','Qwen 2.5 Coder · 0.5B',491,'text','код, быстрая'],
    ['ggml-org/gemma-3-1b-it-GGUF','Gemma 3 · 1B',810,'text','общие задачи'],
    ['bartowski/Llama-3.2-1B-Instruct-GGUF','Llama 3.2 · 1B',810,'text','общие задачи'],
    ['bartowski/Qwen2.5-Coder-1.5B-Instruct-GGUF','Qwen 2.5 Coder · 1.5B',990,'text','код'],
    ['bartowski/SmolLM2-1.7B-Instruct-GGUF','SmolLM2 · 1.7B',1060,'text','английский'],
    ['Qwen/Qwen2.5-1.5B-Instruct-GGUF','Qwen 2.5 · 1.5B',1117,'text','русский язык'],
    ['bartowski/gemma-2-2b-it-GGUF','Gemma 2 · 2B',1710,'text','общие задачи'],
    ['bartowski/Llama-3.2-3B-Instruct-GGUF','Llama 3.2 · 3B',2020,'text','умнее, медленнее'],
    ['Qwen/Qwen2.5-3B-Instruct-GGUF','Qwen 2.5 · 3B',2100,'text','русский язык'],
    ['bartowski/Phi-3.5-mini-instruct-GGUF','Phi 3.5 mini',2400,'text','рассуждения'],
    ['second-state/stable-diffusion-v1-5-GGUF','Stable Diffusion 1.5',1567,'image','картинки']
  ];
  const nameOf=id=>{const m=/^(?:hf|sdhf):([^:]+):([^:]+):/.exec(id);return m?m[2].replace(/\.(gguf|safetensors)$/i,''):id};
  const aliasOf=id=>nameOf(id);
  const mine=()=>O.store.get('local_models',[]);
  const remember=(id,title,mb,kind)=>{const old=mine().find(x=>x.id===id);O.store.set('local_models',[{id,title,mb,kind,done:!!old?.done,started:!!old?.started},...mine().filter(x=>x.id!==id)].slice(0,12))};
  const markDone=id=>O.store.set('local_models',mine().map(x=>x.id===id?{...x,done:true}:x));
  let running='', label='', active='';
  // Ход загрузки: что качается, сколько МБ из скольких и с какой скоростью.
  let prog=null, redraw=null;
  const MB=b=>Math.round(b/1048576);
  function paint(box){
    box.hidden=!prog&&!label;
    if(!prog){box.replaceChildren(h('p',{class:'local-state mut s'},label));return}
    const {name,what,done,total,speed}=prog, pct=total>0?Math.min(100,Math.floor(done*100/total)):null;
    box.replaceChildren(
      h('div',{class:'lm-head'},h('b',null,name),pct!=null?h('span',null,pct+'%'):null),
      h('div',{class:'lm-step mut s'},what),
      h('div',{class:'lm-bar'+(pct==null?' wait':'')},h('i',{style:{transform:'scaleX('+(pct==null?.3:pct/100)+')'}})),
      done!=null?h('div',{class:'lm-nums'},h('span',null,total>0?MB(done)+' МБ из '+MB(total)+' МБ':MB(done)+' МБ скачано'),speed?h('span',{class:'mut'},speed+' МБ/с'):null):null,
      h('button',{class:'btn wide',onclick:stop},O.tr('Stop','Остановить')));
  }
  const paintAll=()=>document.querySelectorAll('.local-prog').forEach(paint);
  const update=text=>{label=text;prog=null;paintAll();if(redraw)redraw()};
  function loading(d){
    const name=mine().find(x=>x.id===running)?.title||nameOf(running);
    if(d.done==null){prog={name,what:d.message||'Подготовка…'};return paintAll()}
    const now=Date.now(), same=prog&&prog.part===d.message&&prog.done!=null;
    let speed=same?prog.speed:null;
    if(same&&now>prog.at+400&&d.done>=prog.done)speed=((d.done-prog.done)/1048576/((now-prog.at)/1000)).toFixed(1);
    const what=d.message==='Движок'?'Шаг 2 из 2: скачиваю движок для запуска':d.message==='Модель'?'Шаг 1 из 2: скачиваю модель':d.message;
    prog={name,what,part:d.message,done:d.done,total:d.total,speed,at:now};paintAll();
  }
  function stop(){OC.localModel('stop');active=running='';resetSelection();update('Остановлено. Скачанная часть сохранена, загрузка продолжится с того же места.');O.bus.emit('meta')}
  O.modelOnline=x=>x.pid!=='liry-device'||x.mid===active;
  const resetSelection=()=>{ if(O.S.model?.providerID==='liry-device'){O.pickDefaults();O.bus.emit('meta')} };
  O.on('local_model',async d=>{
    if(d.id!==running)return;
    if(d.state==='loading')return loading(d);
    if(d.state==='error'){active='';running='';resetSelection();update(d.message);O.toast(d.message);O.bus.emit('meta');return}
    if(d.state==='image'){markDone(d.id);O.store.set('localImage',true);running='';update('Модель готова. Попросите Лири нарисовать картинку.');return}
    markDone(d.id);
    const alias=aliasOf(d.id), title=mine().find(x=>x.id===d.id)?.title||alias;
    try{
      active=alias;
      const result=await O.saveProviderConfig('liry-device',{name:'На телефоне',npm:'@ai-sdk/openai-compatible',
        options:{baseURL:'http://127.0.0.1:18592/v1',apiKey:d.key},
        models:{[alias]:{name:title,tool_call:true,limit:{context:8192,output:2048},cost:{input:0,output:0}}}},d.key);
      if(running!==d.id)return;
      if(!result.loaded)throw Error('Модель загружена. Перезапустите сервер и откройте её снова.');
      O.store.set('local_last',d.id);O.setModel('liry-device',alias);update(title+' · на телефоне');O.toast(label);
    }catch(e){update(e.message)}
  });

  async function hf(path){
    const r=await O.extFetch(HF+path,{timeout:20000});
    if(!r.ok)throw Error(r.status===404?'Модель не найдена на Hugging Face':'Hugging Face не отвечает ('+(r.status||'сеть')+')');
    return r.data;
  }
  const SAFE=/^[A-Za-z0-9._-]{1,120}$/;
  /** GGUF-файлы репозитория с размером и контрольной суммой. */
  async function files(repo,kind){
    const ext=kind==='image'?/\.(gguf|safetensors)$/i:/\.gguf$/i;
    const list=await hf('/api/models/'+repo+'/tree/main');
    return (Array.isArray(list)?list:[]).filter(f=>f.type==='file'&&SAFE.test(f.path)&&ext.test(f.path)&&!(kind==='image'&&/(^|[-_.])(vae|lora|unet|clip|t5xxl|text_encoder)([-_.]|$)/i.test(f.path))&&!/mmproj|-of-\d{5}/i.test(f.path)&&/^[0-9a-f]{64}$/.test(f.lfs?.oid||''))
      .map(f=>({file:f.path,sha:f.lfs.oid,mb:Math.round((f.lfs.size||f.size)/1048576)})).sort((a,b)=>a.mb-b.mb);
  }

  function start(id,title,mb,kind){
    remember(id,title,mb,kind);O.store.set('local_models',mine().map(x=>x.id===id?{...x,started:true}:x));running=id;active='';resetSelection();label='';
    prog={name:title,what:'Подготовка…'};paintAll();if(redraw)redraw();OC.localModel(id);
    document.querySelector('.local-prog')?.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  // Ссылка на Hugging Face: репозиторий или конкретный файл.
  O.parseModelLink=t=>{t=String(t||'').trim().replace(/[?#].*$/,'').replace(/\/+$/,'');
    const m=/^(?:https?:\/\/)?(?:www\.)?huggingface\.co\/([A-Za-z0-9._-]+\/[A-Za-z0-9._-]+)(?:\/(?:blob|resolve|tree)\/main(?:\/([A-Za-z0-9._-]+))?)?$/i.exec(t)
      ||/^([A-Za-z0-9._-]+\/[A-Za-z0-9._-]+)$/.exec(t);
    return m?{repo:m[1],file:m[2]||''}:null};
  async function addByLink(text){
    const link=O.parseModelLink(text);
    if(!link)return O.toast('Это не ссылка на модель Hugging Face');
    try{
      const info=await hf('/api/models/'+link.repo), tree=await hf('/api/models/'+link.repo+'/tree/main');
      const names=(Array.isArray(tree)?tree:[]).map(f=>f.path);
      const image=info.pipeline_tag==='text-to-image'||(info.tags||[]).some(x=>/stable-diffusion|text-to-image/i.test(x))
        ||(!names.includes('config.json')&&!names.some(n=>/\.gguf$/i.test(n))&&names.some(n=>/\.safetensors$/i.test(n)));
      const kind=image?'image':'text';
      let found=await files(link.repo,kind);
      if(link.file)found=found.filter(f=>f.file===link.file);
      const big=found.length;found=found.filter(f=>f.mb<=4000);
      if(!found.length&&big)return O.toast('Файлы модели больше 4 ГБ — телефон их не потянет');
      if(!found.length)return O.toast(image?'В репозитории нет файла модели (.gguf или .safetensors)':'Для текстовой модели нужен репозиторий с файлами .gguf');
      const take=async f=>{
        const id=(image?'sdhf':'hf')+':'+link.repo+':'+f.file+':'+f.sha, title=f.file.replace(/\.(gguf|safetensors)$/i,'');
        remember(id,title,f.mb,kind);if(redraw)redraw(kind);
        await confirmStart(id,title,f.mb,kind);
      };
      if(found.length===1)return take(found[0]);
      const sh=O.sheet(link.repo.split('/')[1],h('div',{class:'lcx-page'},h('p',{class:'mut s'},'Какой файл добавить?'),
        ...found.map(f=>O.listRow('download',f.file,f.mb+' МБ',O.icon('chevR'),()=>{sh.close();take(f)}))),{hud:true});
    }catch(e){O.toast(e.message)}
  }
  // Офлайн: без сети включаем последнюю скачанную модель, с сетью возвращаем прежнюю.
  let before=null, warned=false, wasOnline=true;
  function offlineCheck(){
    if(!O.store.get('offlineAuto',true))return;
    const online=O.native.isOnline(), cur=O.S.model;
    if(online){
      warned=false;
      if(before){O.setModel(before.providerID,before.modelID);before=null;O.toast('Сеть есть — вернула прежнюю модель')}
      return;
    }
    if(running||(active&&cur?.providerID==='liry-device'))return;
    const ready=mine().filter(x=>x.done&&x.kind==='text');
    const m=ready.find(x=>x.id===O.store.get('local_last'))||ready[0];
    if(!m){if(!warned){warned=true;O.toast('Нет сети. Скачайте модель в «Локальные модели», чтобы Лири работала офлайн')}return}
    if(cur&&cur.providerID!=='liry-device')before={...cur};
    if(active)return O.setModel('liry-device',active);
    O.toast('Нет сети — запускаю модель на телефоне');start(m.id,m.title,m.mb,m.kind);
  }
  O.offlineCheck=offlineCheck;
  const watch=()=>{const on=O.native.isOnline();if(on!==wasOnline){wasOnline=on;offlineCheck()}};
  window.addEventListener('online',watch);window.addEventListener('offline',watch);setInterval(watch,15000);
  let booted=false;
  O.bus.on('meta',()=>{if(!booted&&O.S.providers.length){booted=true;wasOnline=O.native.isOnline();if(!wasOnline)offlineCheck()}});

  async function confirmStart(id,title,mb,kind){
    const extra=kind==='image'?'При первом запуске соберётся sd-cli: нужно несколько ГБ и много времени.':'Модели нужен свободный объём памяти примерно в полтора раза больше веса.';
    if(await O.confirm(title,'Скачать и запустить на телефоне? '+mb+' МБ. '+extra,'Скачать'))start(id,title,mb,kind);
  }

  function chooseFile(repo,title,kind,maxMb){
    const box=h('div',{class:'lcx-page'},h('p',{class:'mut s'},'Загружаю список файлов…'));
    const sheet=O.sheet(title,box,{hud:true});
    files(repo,kind).then(all=>{
      const fit=all.filter(f=>f.mb<=maxMb);
      const best=fit.find(f=>/q4_k_m/i.test(f.file))||fit.find(f=>/q4_0/i.test(f.file));
      box.replaceChildren(h('p',{class:'mut s'},repo+' · совет: Q4_K_M — лучший баланс веса и качества.'),
        ...(fit.length?fit.map(f=>O.listRow('download',f.file.replace(/\.(gguf|safetensors)$/i,''),f.mb+' МБ'+(best===f?' · советуем':''),O.icon('chevR'),()=>{
          sheet.close();confirmStart((kind==='image'?'sdhf':'hf')+':'+repo+':'+f.file+':'+f.sha,f.file.replace(/\.(gguf|safetensors)$/i,''),f.mb,kind)}))
        :[h('p',{class:'mut'},all.length?'Все файлы тяжелее фильтра. Увеличьте лимит.':'В репозитории нет подходящих GGUF-файлов.')]));
    }).catch(e=>box.replaceChildren(h('p',{class:'lcx-err'},e.message)));
  }

  O.openLocalModels=()=>{
    let images=false,seq=0;
    const list=h('div'), found=h('div'), saved=h('div'), status=h('div',{class:'local-prog'});
    const limit=h('input',{type:'range',min:400,max:4000,step:100,value:2500,oninput:()=>draw()});
    const caption=h('span'), tabs=h('div',{class:'lc-choice'});
    const q=h('input',{type:'search',placeholder:'Поиск на Hugging Face',autocapitalize:'off',spellcheck:false});
    const search=h('div',{class:'lcx-page'},q,found);
    let timer=0;
    q.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(find,500)});
    async function find(){
      const text=q.value.trim(),my=++seq;
      if(text.length<2){found.replaceChildren();return}
      found.replaceChildren(h('p',{class:'mut s'},'Ищу…'));
      try{
        const res=await hf('/api/models?filter=gguf&sort=downloads&direction=-1&limit=20&search='+encodeURIComponent(text));
        if(my!==seq)return;
        const rows=(Array.isArray(res)?res:[]).filter(m=>/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(m.id||''));
        found.replaceChildren(...(rows.length?rows.map(m=>O.listRow('download',m.id.split('/')[1],m.id.split('/')[0]+' · загрузок: '+(m.downloads||0),O.brandIcon(m.id)||O.icon('chevR'),()=>chooseFile(m.id,m.id.split('/')[1],'text',+limit.value))):[h('p',{class:'mut s'},'Ничего не найдено.')]));
      }catch(e){if(my===seq)found.replaceChildren(h('p',{class:'lcx-err'},e.message))}
    }
    function draw(){
      const max=+limit.value;
      caption.textContent='До '+max+' МБ';
      tabs.replaceChildren(...['Текст','Изображения'].map((t,i)=>h('button',{'aria-pressed':String(images===!!i),onclick:()=>{images=!!i;draw()}},t)));
      const kind=images?'image':'text';
      search.style.display=images?'none':'';
      const own=mine().filter(x=>x.kind===kind);
      saved.replaceChildren(...(own.length?[h('div',{class:'lcx-label'},'Мои модели'),...own.map(x=>{
        const on=active&&nameOf(x.id)===active, busy=running===x.id;
        const state=busy?'загружается':on?'работает сейчас':x.done?'скачана · нажмите, чтобы запустить':x.started?'не докачана · нажмите, чтобы продолжить':'не скачана · нажмите, чтобы скачать';
        const drop=busy||on?O.icon('chevR'):h('button',{class:'lm-drop','aria-label':'Убрать из списка',onclick:e=>{e.stopPropagation();O.store.set('local_models',mine().filter(y=>y.id!==x.id));draw()}},O.icon('x'));
        return O.listRow(on?'check':x.done?'cpu':'download',x.title,x.mb+' МБ · '+state,drop,()=>{if(busy)return;if(x.done||x.started)start(x.id,x.title,x.mb,x.kind);else confirmStart(x.id,x.title,x.mb,x.kind)})})]:[]));
      const rows=PICKS.filter(p=>p[3]===kind&&p[2]<=max);
      list.replaceChildren(h('div',{class:'lcx-label'},'Подборка'),...(rows.length?rows.map(([repo,title,mb,,note])=>O.listRow('download',title,'≈ '+mb+' МБ · '+note,O.brandIcon(repo)||O.icon('chevR'),()=>chooseFile(repo,title,kind,max))):[h('p',{class:'mut'},'Увеличьте лимит размера')]));
    }
    const linkIn=h('input',{type:'url',class:'lm-link-in',placeholder:'https://huggingface.co/автор/модель',autocapitalize:'off',spellcheck:false});
    const linkRow=h('div',{class:'lm-link'},linkIn,h('button',{class:'btn pri',onclick:()=>addByLink(linkIn.value)},'Добавить'));
    const offline=O.toggleRow('wave','Офлайн-режим','Без сети включать скачанную модель',O.store.get('offlineAuto',true),v=>{O.store.set('offlineAuto',v);if(v)offlineCheck()});
    redraw=kind=>{if(!list.isConnected)return;if(kind)images=kind==='image';draw()};draw();paint(status);
    O.sheet(O.tr('Local models','Локальные модели'),h('div',{class:'lc-catalog'},
      h('p',{class:'mut s lm-how'},'Выберите модель, дождитесь загрузки — Лири переключится на неё сама.'),status,h('div',{class:'group-card'},offline),h('div',{class:'lcx-label'},'Добавить по ссылке'),linkRow,tabs,
      h('label',{class:'lc-range'},caption,limit),saved,list,search,
      h('p',{class:'mut s'},'GGUF · ARM64. Файлы остаются на телефоне. Маленькие модели слабее облачных и не всегда справляются с инструментами.'),
      h('button',{class:'btn wide',onclick:stop},O.tr('Stop model','Выключить локальную модель'))),{hud:true});
  };
})();
