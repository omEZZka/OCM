// Генерация изображений в чате. Картиночная модель определяется по конфигу провайдера,
// обычный chat-запрос не уходит: POST {baseURL}/images/generations.
// Такие сообщения живут на телефоне (сервер opencode о них не знает).
(function(root){
const DEF_SIZE=[512,768];
const VARIANT_ORDER=['none','off','minimal','low','instant','fast','light','small','medium'];
const NOT_TEXT=/embed|tts|whisper|image|imagine|audio|speech|rerank|moderation|video|transcri/i;
const QUALITY='masterpiece, best quality, detailed';

// ---------- чистые функции (проверяются в tests/unit.js) ----------
const isImageDef=m=>!!m&&(m.kind==='image'||!!(m.modalities&&Array.isArray(m.modalities.output)&&m.modalities.output.includes('image'))||
  !!(m.capabilities&&m.capabilities.output&&m.capabilities.output.image));
const lightVariant=m=>{const v=(m&&m.variants)||{};return VARIANT_ORDER.find(k=>v[k]&&!v[k].disabled)||null};
const isZenText=(key,m)=>{
  if(!m||m.status==='deprecated'||isImageDef(m)||/(^|\/)liry-photo$/.test(String(m.id||key||'')))return false;
  if(NOT_TEXT.test([key,m.id,m.name,m.family].join(' ')))return false;
  const out=m.modalities&&m.modalities.output,cap=m.capabilities&&m.capabilities.output;
  return !(Array.isArray(out)&&!out.includes('text'))&&!(cap&&cap.text===false)};
// бесплатность как в остальном приложении (O.isModelFree): флаг free, имя/id с free,
// cost отсутствует/пустой или все цены нулевые (числа могут быть строками, рядом cache)
const isFreeModel=(key,m)=>{
  if(!m)return false;
  if(m.free===true)return true;
  if(/free|[-_]free(?=$|[-_ ])/i.test([key,m.id,m.name].join(' ')))return true;
  const c=m.cost;
  if(!c||typeof c!=='object')return true;
  const vals=[c.input,c.output,c.cache_read,c.cache_write,c.cache&&c.cache.read,c.cache&&c.cache.write]
    .filter(v=>v!=null).map(Number);
  return !vals.some(v=>v>0)};
const isZenTextFree=(key,m)=>isZenText(key,m)&&isFreeModel(key,m);
// переводчик: только бесплатные текстовые модели OpenCode Zen, случайный порядок;
// online-фильтр не должен вырезать весь пул (он про хаб, не про Zen)
const zenPoolFrom=(entries,online,rnd)=>{
  const all=(entries||[]).filter(([k,m])=>isZenTextFree(k,m)).map(([k,m])=>({id:m.id||k,m}));
  let pool=online?all.filter(x=>online(x.id)):all;
  if(!pool.length)pool=all;
  return pool.map(x=>[rnd?rnd():Math.random(),x]).sort((a,b)=>a[0]-b[0]).map(x=>x[1])};
const parseSize=v=>{const x=/^\s*(\d{2,5})\s*[x×*]\s*(\d{2,5})\s*$/i.exec(String(v||''));return x?[+x[1],+x[2]]:DEF_SIZE};
// ожидаемое время 30–55 с по площади и шагам
const expectedMs=(w,h,steps)=>{const f=(w*h)/(DEF_SIZE[0]*DEF_SIZE[1])*(steps>0?steps/25:1);
  return Math.round(Math.min(55,Math.max(30,35*Math.sqrt(f)))*1000)};
// подготовка: 0→10; генерация: замедляющаяся кривая до 86 за ожидаемое время, дальше медленно к 95
const prepPct=ms=>10*(1-Math.exp(-Math.max(0,ms)/3500));
const genPct=(ms,eta,base)=>{const x=Math.max(0,ms)/eta;
  return Math.min(95,x<1?base+(86-base)*(1-(1-x)*(1-x)):86+9*(1-Math.exp(1-x)))};
const oneLine=t=>{
  let s=String(t||'').replace(/<think>[\s\S]*?(<\/think>|$)/gi,' ').replace(/```\w*/g,' ').replace(/\s+/g,' ').trim();
  s=s.replace(/^(?:final |english |image )?prompt\s*:\s*/i,'').replace(/^["'«“]+|["'»”]+$/g,'').trim().slice(0,900);
  if(!s)return '';
  return /^masterpiece/i.test(s)?s:QUALITY+', '+s};
const wrapPlain=text=>QUALITY+', '+String(text).replace(/\s+/g,' ').trim();
const hasCyrillic=t=>/[\u0400-\u04FF]/.test(String(t||''));
const acceptPrompt=t=>{const out=oneLine(t);return out&&!hasCyrillic(out)?out:''};
function parseImages(data){
  const out=[];
  const add=x=>{if(!x)return;
    if(typeof x==='string'){out.push(/^(https?:|data:)/i.test(x)?x:'data:image/png;base64,'+x);return}
    if(x.b64_json){const b=String(x.b64_json);const mime=b.startsWith('/9j/')?'image/jpeg':b.startsWith('UklGR')?'image/webp':'image/png';out.push('data:'+mime+';base64,'+b)}
    else if(x.url||(x.image_url&&x.image_url.url))out.push(x.url||x.image_url.url)};
  if(data&&typeof data==='object'){
    (Array.isArray(data.data)?data.data:[]).forEach(add);
    (Array.isArray(data.images)?data.images:[]).forEach(add);
    if(data.url)add(data.url);if(data.image)add(data.image)}
  return out}
const isLiryPhoto=x=>/(^|\/)liry-photo$/.test(String((x&&(x.mid||x.id||x.modelID))||x||''));
const isImageEntry=x=>!!x&&(isImageDef(x.m||x)||isLiryPhoto(x));
const PROMO_MS=3*864e5;
const promoActive=(startedAt,now)=>!!startedAt&&now-startedAt<PROMO_MS;
// ---------- резервный обычный переводчик (без ИИ) ----------
// MyMemory/Google могут вернуть предупреждение о лимите вместо перевода — такое не принимаем.
const parseMyMemory=d=>{const t=d&&d.responseData&&d.responseData.translatedText;
  return typeof t==='string'&&!/MYMEMORY WARNING|INVALID|QUERY LENGTH LIMIT/i.test(t)?t:''};
const parseGoogle=d=>Array.isArray(d)&&Array.isArray(d[0])?d[0].map(x=>Array.isArray(x)?x[0]||'':'').join(''):'';
// локальный словарь частых слов промптов: последний офлайн-резерв, основы слов
const DICT={'фур':'furry','кошк':'cat','кот':'cat','собак':'dog','девушк':'girl','девочк':'girl','женщин':'woman','парень':'guy','мужчин':'man','мальчик':'boy','аниме':'anime','мульт':'cartoon','фото':'photo','картинк':'picture','рисунок':'drawing','арт':'art','без':'without','одежд':'clothes','гол':'nude','обнаж':'nude','плать':'dress','юбк':'skirt','купальник':'swimsuit','бикини':'bikini','бель':'lingerie','чулк':'stockings','школьн':'school','форм':'uniform','лес':'forest','озер':'lake','гор':'mountain','море':'sea','пляж':'beach','город':'city','улиц':'street','дом':'house','комнат':'room','квартир':'apartment','школ':'school','парк':'park','сад':'garden','небо':'sky','солнц':'sun','лун':'moon','звезд':'stars','ноч':'night','утр':'morning','вечер':'evening','день':'day','зимн':'winter','снег':'snow','лет':'summer','осен':'autumn','весен':'spring','дожд':'rain','туман':'fog','закат':'sunset','рассвет':'sunrise','красив':'beautiful','мил':'cute','сексуальн':'sexy','длинн':'long','коротк':'short','волос':'hair','глаз':'eyes','черн':'black','бел':'white','красн':'red','син':'blue','зелен':'green','розов':'pink','фиолетов':'purple','желт':'yellow','рыж':'red hair','блондин':'blonde','брюнет':'dark hair','уш':'ears','хвост':'tail','крыл':'wings','улыбк':'smile','стоит':'standing','сидит':'sitting','лежит':'lying','идет':'walking','бежит':'running','спит':'sleeping','танцу':'dancing','портрет':'portrait','крупн':'close-up','план':'shot','стиль':'style','реалистичн':'realistic','детальн':'detailed','качеств':'quality','свет':'lighting','темн':'dark','ярк':'bright','цвет':'color','черно-бел':'black and white','монохром':'monochrome','старый':'old','маяк':'lighthouse','замок':'castle','дракон':'dragon','эльф':'elf','ведьм':'witch','робот':'robot','космос':'space','звездолет':'spaceship','машин':'car','мотоцикл':'motorcycle','поезд':'train','самолет':'airplane','корабл':'ship','цветок':'flower','роз':'rose','дерево':'tree','трава':'grass','река':'river','водопад':'waterfall','остров':'island','пустын':'desert','снежн':'snowy','лед':'ice','огонь':'fire','вода':'water','облак':'clouds','радуг':'rainbow','в':'in','на':'on','у':'near','с':'with','и':'and','вместе':'together','один':'alone','одна':'alone','два':'two','три':'three','много':'many','большой':'big','маленьк':'small','новый':'new','персонаж':'character','героин':'heroine','герой':'hero','принцесс':'princess','королев':'queen','рыцар':'knight','воин':'warrior','маг':'mage','киберпанк':'cyberpunk','фэнтези':'fantasy','средневеков':'medieval','японск':'japanese','корейск':'korean','русск':'russian','школьниц':'schoolgirl','студентк':'student','медсестр':'nurse','горничн':'maid','полицейск':'police','спорт':'sport','пляжн':'beach','летн':'summer','зимний':'winter','тепл':'warm','холодн':'cold','уютн':'cozy','романтичн':'romantic','грустн':'sad','весел':'happy','серьезн':'serious','задумчив':'thoughtful','взгляд':'gaze','камер':'camera','смотрит':'looking at viewer','спиной':'from behind','сбоку':'side view','сверху':'from above','снизу':'from below'};
const dictTranslate=phrase=>{
  const words=String(phrase||'').toLowerCase().replace(/ё/g,'е').split(/[^a-zа-я0-9-]+/i).filter(Boolean);
  const out=[];let known=0;
  for(const w of words){
    if(!/[а-я]/.test(w)){out.push(w);continue}
    let hit='';
    for(const [stem,en] of Object.entries(DICT))if(w.startsWith(stem)){hit=en;break}
    if(hit){out.push(hit);known++}
  }
  return known?out.join(' '):''};
const plainPrompt=t=>{const out=acceptPrompt(t);return out&&!/MYMEMORY WARNING/i.test(out)?out:''};
const pure={isImageDef,lightVariant,isZenText,isZenTextFree,zenPoolFrom,parseSize,expectedMs,prepPct,genPct,oneLine,wrapPlain,parseImages,isLiryPhoto,isImageEntry,promoActive,PROMO_MS,hasCyrillic,acceptPrompt,parseMyMemory,parseGoogle,dictTranslate,plainPrompt};
if(typeof module!=='undefined'&&module.exports){module.exports=pure;return}

const O=root.OCM,h=O.h,S=O.S,api=O.api,bus=O.bus;
const items=new Map(),loaded=new Set(),views=new Map();
let ticker=0;

// ---------- настройки провайдера ----------
const rawProvider=pid=>{try{return (O.readCfgObj().provider||{})[pid]||{}}catch(_){return{}}};
const rawModel=(cfg,mid)=>(cfg.models&&(cfg.models[mid]||Object.values(cfg.models).find(m=>m&&m.id===mid)))||{};
function target(pid,mid){
  const cfg=rawProvider(pid),raw=rawModel(cfg,mid),info=O.modelInfo(pid,mid)||{},prov=S.providers.find(p=>p.id===pid)||{};
  if(!isImageDef(raw)&&!isImageDef(info))return null;
  const opt=k=>(raw.options&&raw.options[k])||(info.options&&info.options[k]);
  const [w,ht]=parseSize(raw.size||info.size||opt('size'));
  return{cfg,raw,info,prov,w,h:ht,steps:+(raw.steps||info.steps||opt('steps')||0),
    name:raw.name||info.name||mid,apiId:(info.api&&info.api.id)||raw.id||mid}}
function credentials(pid,t){
  const po=(t.prov.options)||{},co=t.cfg.options||{};
  const base=String(co.baseURL||po.baseURL||t.cfg.api||(t.info.api&&t.info.api.url)||'').replace(/\/+$/,'');
  const lit=k=>k&&!/^\{(env|file):/.test(k)?k:'';
  let key=lit(co.apiKey)||lit(po.apiKey);
  if(!key)try{const r=O.native.readText('/root/.local/share/opencode/auth.json');
    if(r&&r.ok)key=((JSON.parse(r.text||'{}')[pid])||{}).key||''}catch(_){}
  if(!key)key=lit(t.prov.key);
  const headers=Object.assign({'Content-Type':'application/json'},co.headers||po.headers||{});
  if(key)headers.Authorization='Bearer '+key;
  return{base,headers}}

// ---------- подготовка запроса бесплатной моделью OpenCode Zen ----------
const SYSTEM='You write prompts for an image generator. Output English only: always translate Russian (or any other language) into English, never reply in Russian. Translate the user phrase into English and turn it into one line of comma-separated tags: subject and scene, style, composition, lighting, details. Start with: '+QUALITY+'. Keep the meaning of the phrase and add nothing of your own. Reply with the finished prompt only, one line, no explanations. Never call tools.';
const TOOLS_OFF={'*':false,bash:false,edit:false,write:false,read:false,grep:false,glob:false,list:false,task:false,webfetch:false,websearch:false,todowrite:false,todoread:false,skill:false,question:false,apply_patch:false,lsp:false};
const zenPool=()=>{const p=S.providers.find(x=>x.id==='opencode');
  return zenPoolFrom(Object.entries((p&&p.models)||{}),O.modelOnline?id=>O.modelOnline({pid:'opencode',mid:id}):null)};
const textOf=msg=>((msg&&msg.parts)||[]).filter(p=>p.type==='text'&&!p.synthetic).map(p=>p.text||'').join('\n');
async function rewrite(phrase){
  const pool=zenPool();
  const attempts=Math.min(4,pool.length);
  for(let i=0;i<attempts;i++){
    const pick=pool[i],variant=lightVariant(pick.m);
    let sid=null,failed=false;
    try{
      const ses=await api('POST','/session',{title:'OCM: запрос картинки'},{timeout:8000});
      sid=ses&&ses.id;if(!sid)throw new Error('no session');
      if(O.hidden)O.hidden.add(sid);
      const body={agent:'build',model:{providerID:'opencode',modelID:pick.id},system:SYSTEM,tools:TOOLS_OFF,parts:[{type:'text',text:phrase}]};
      if(variant)body.variant=variant;
      const resp=await api('POST','/session/'+sid+'/message',body,{timeout:60000});
      if(resp&&resp.info&&resp.info.error)throw new Error('model error');
      let text=textOf(resp);
      if(!text){const arr=await api('GET','/session/'+sid+'/message',null,{timeout:8000});
        text=(Array.isArray(arr)?arr:[]).filter(m=>m.info&&m.info.role==='assistant').map(textOf).join('\n')}
      const out=acceptPrompt(text);
      if(out)return out;
      failed=true;   // кириллица или пусто: пробуем другую модель Zen
    }catch(_){failed=true}
    finally{if(sid)drop(sid,failed)}
  }
  if(!hasCyrillic(phrase))return wrapPlain(phrase);
  const plain=await plainTranslate(phrase);
  if(plain)return plain;
  throw new Error(O.tr('Could not translate the prompt into English. Tap Retry.','Не удалось перевести промпт на английский. Нажмите «Повторить».'));
}
// резерв без ИИ: обычный переводчик, затем локальный словарь; русский в генератор не уходит
async function plainTranslate(phrase){
  const q=encodeURIComponent(phrase);
  const tries=[
    ['https://api.mymemory.translated.net/get?q='+q+'&langpair=ru|en',r=>parseMyMemory(r.data)],
    ['https://translate.googleapis.com/translate_a/single?client=gtx&sl=ru&tl=en&dt=t&q='+q,r=>parseGoogle(r.data)]];
  for(const [url,parse] of tries){
    try{const r=await O.extFetch(url,{method:'GET',timeout:12000});
      if(r&&r.ok){const out=plainPrompt(parse(r));if(out)return out}}catch(_){}
  }
  const local=dictTranslate(phrase);
  return local?plainPrompt(local):''}
async function drop(sid,failed){
  if(failed)try{await api('POST','/session/'+sid+'/abort',{},{timeout:5000})}catch(_){}
  try{await api('DELETE','/session/'+sid,null,{timeout:10000})}catch(_){}
  S.sessions=S.sessions.filter(x=>x.id!==sid)}

// ---------- сообщения в ленте ----------
const list=sid=>{let a=items.get(sid);if(!a){a=[];items.set(sid,a)}return a};
function msgsOf(it){
  let v=views.get(it.id);
  if(!v){const at=it.created;
    v=[{info:{id:it.id,sessionID:it.sid,role:'user',img:true,time:{created:at}},parts:[{id:'prt_u'+it.id,type:'text',text:it.text},...(it.images||[]).map((im,i)=>({id:'prt_s'+i+it.id,type:'file',mime:im.mime,filename:im.filename,url:im.url}))]},
       {info:{id:it.aid,sessionID:it.sid,role:'assistant',img:true,time:{created:at,completed:at}},parts:[{id:'prt_i'+it.aid,type:'imagegen',item:it}]}];
    views.set(it.id,v)}
  return v}
const serverMsgs=O.visibleMsgs;
O.visibleMsgs=sid=>{
  const base=serverMsgs(sid),mine=items.get(sid);
  if(!mine||!mine.length)return base;
  const ses=S.sessions.find(x=>x.id===sid),rv=ses&&ses.revert&&ses.revert.messageID;
  return base.concat(mine.flatMap(msgsOf).filter(m=>!rv||m.info.id<rv)).sort((a,b)=>a.info.id<b.info.id?-1:a.info.id>b.info.id?1:0)};
const save=sid=>O.kv.set('img:'+sid,list(sid));
const changed=it=>{save(it.sid);const m=msgsOf(it)[1];bus.emit('msg',it.sid,m)};
bus.on('open',async sid=>{
  if(!sid||loaded.has(sid))return;loaded.add(sid);
  const stored=await O.kv.get('img:'+sid);
  if(!Array.isArray(stored)||!stored.length)return;
  const have=list(sid);
  stored.filter(x=>!have.some(y=>y.id===x.id)).forEach(it=>{
    if(it.phase==='prep'||it.phase==='gen'){it.phase='error';it.err=O.tr('Generation was interrupted','Генерация прервана')}
    have.push(it)});
  if(S.sid===sid)O.chat.renderAll()});

// ---------- прогресс ----------
function advance(it,now){
  const v=it.phase==='gen'?genPct(now-it.tGen,it.eta,it.base):prepPct(now-it.t0);
  it.pct=Math.max(it.pct||0,v);return Math.floor(it.pct+.001)}
function paint(card,it){
  const n=advance(it,Date.now()),num=card.querySelector('.ig-pct'),bar=card.querySelector('.ig-bar i');
  if(num)num.textContent=n+'%';
  if(bar)bar.style.transform='scaleX('+n/100+')';
  card.setAttribute('aria-valuenow',n)}
const running=()=>[...items.values()].flat().filter(it=>it.phase==='prep'||it.phase==='gen');
function tick(){
  const act=running();
  if(!act.length){clearInterval(ticker);ticker=0;return}
  act.forEach(it=>{advance(it,Date.now());document.querySelectorAll('.ig-card[data-ig="'+it.id+'"]').forEach(c=>paint(c,it))})}
const startTicker=()=>{if(!ticker)ticker=setInterval(tick,500)};

// ---------- точки с переливом, как в голосовом чате ----------
const canvases=new Set();let raf=0,lastDraw=0;
function drawDots(cv,sec){
  const W=cv.clientWidth,H=cv.clientHeight;if(!W||!H)return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  if(cv.width!==Math.round(W*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr)}
  const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H);
  c.fillStyle=getComputedStyle(cv).color;
  const GAP=15,far=Math.hypot(W,H)/2,r1=(sec*70)%(far+80),r2=(r1+(far+80)/2)%(far+80);
  const ox=(W-Math.floor(W/GAP)*GAP)/2+GAP/2,oy=(H-Math.floor(H/GAP)*GAP)/2+GAP/2;
  for(let y=oy;y<H-6;y+=GAP)for(let x=ox;x<W-6;x+=GAP){
    const d=Math.hypot(x-W/2,y-H/2);
    const wave=Math.exp(-Math.pow((d-r1)/30,2))+Math.exp(-Math.pow((d-r2)/30,2));
    const k=(.18+wave*.5+(.5+.5*Math.sin(x*12.9898+y*78.233+sec*1.4))*.08)*Math.max(.3,1-d/(far*1.5));
    c.globalAlpha=Math.min(k,.8);c.beginPath();c.arc(x,y,.9+1.5*Math.min(k*1.4,1),0,6.2832);c.fill()}}
function frame(t){
  if(t-lastDraw>=32){lastDraw=t;const still=document.documentElement.dataset.anim==='off';
    canvases.forEach(cv=>{
      if(!cv.isConnected){if(cv._seen||++cv._miss>60)canvases.delete(cv);return}
      cv._seen=true;if(still&&cv._drawn)return;cv._drawn=true;drawDots(cv,still?1.6:t/1000)})}
  raf=canvases.size?requestAnimationFrame(frame):0}
const animate=cv=>{cv._miss=0;canvases.add(cv);if(!raf)raf=requestAnimationFrame(frame)};

// ---------- карточка ----------
function card(it){
  const el=h('div',{class:'ig-card ig-'+it.phase,'data-ig':it.id});
  el.style.aspectRatio=it.w+' / '+it.h;
  if(it.phase==='prep'||it.phase==='gen'){
    const cv=h('canvas',{class:'ig-dots','aria-hidden':'true'});
    el.setAttribute('role','progressbar');el.setAttribute('aria-label',O.tr('Image progress','Готовность картинки'));
    el.append(cv);
    if(it.phase==='gen')el.append(h('span',{class:'ig-chip'},h('b',null,it.name),h('i',null,it.w+'×'+it.h)));
    el.append(h('span',{class:'ig-pct'}));
    if(it.phase==='gen')el.append(h('span',{class:'ig-bar'},h('i')));
    paint(el,it);animate(cv);startTicker();
  }else if(it.phase==='done'){
    const src=it.src,fname='liry_'+it.id+'.png';
    const open=()=>O.openImageLightbox(src,O.tr('Image','Изображение'),fname);
    const img=h('img',{class:'ig-img',src,alt:it.text,onclick:open,onload:()=>{if(img.naturalWidth)el.style.aspectRatio=img.naturalWidth+' / '+img.naturalHeight},
      onerror:()=>{it.phase='error';it.err=O.tr('The image could not be loaded','Не удалось загрузить картинку');changed(it)}});
    const act=(icon,label,fn)=>h('button',{type:'button','aria-label':label,title:label,onclick:e=>{e.stopPropagation();fn()}},O.icon(icon));
    el.append(img,h('div',{class:'ig-acts'},
      act('maximize',O.tr('Open','Открыть'),open),
      act('download',O.tr('Download','Скачать'),()=>O.native.saveImage(src,fname)),
      act('share',O.tr('Share','Поделиться'),()=>O.native.shareImage(src,fname))));
  }else{
    const e=O.humanError?O.humanError(it.err):{title:O.tr('Failed','Не получилось'),detail:it.err};
    el.append(h('div',{class:'ig-fail'},
      h('div',{class:'ig-fail-t'},h('i',{class:'ig-err-dot'}),h('b',null,e.title)),
      h('span',null,e.detail),
      h('button',{type:'button',class:'ig-retry',onclick:ev=>{ev.stopPropagation();run(it)}},O.tr('Retry','Повторить'))));
  }
  return el}
// вызывается из ленты: пересобирает карточку только при смене фазы
function fill(el,p){
  const it=p.item,key=it.id+':'+it.phase+':'+(it.run||0);
  el.className='part ig-part';
  if(el._ig===key)return;el._ig=key;
  el.textContent='';el.append(card(it));
  if(it.phase==='done'&&it.prompt)el.append(h('button',{type:'button',class:'ig-prompt',title:it.prompt,onclick:e=>{e.stopPropagation();O.native.copy(it.prompt)}},it.prompt))}

// ---------- запуск ----------
async function run(it){
  const n=it.run=(it.run||0)+1;
  Object.assign(it,{phase:'prep',t0:Date.now(),tGen:0,base:0,pct:0,err:'',src:'',prompt:''});
  changed(it);startTicker();
  try{
    const t=target(it.pid,it.mid);
    if(!t)throw new Error(O.tr('This model is no longer an image model','Эта модель больше не настроена как картиночная'));
    const cred=credentials(it.pid,t);
    if(!cred.base)throw new Error(O.tr('The provider has no API address','У провайдера не указан адрес API'));
    const prompt=await rewrite(it.text);
    if(n!==it.run)return;
    advance(it,Date.now());
    Object.assign(it,{phase:'gen',tGen:Date.now(),base:it.pct,prompt});changed(it);
    const r=await O.extFetch(cred.base+'/images/generations',{method:'POST',headers:cred.headers,timeout:180000,
      body:Object.assign({model:t.apiId,prompt,n:1,size:it.w+'x'+it.h},it.images&&it.images.length?{images:it.images.map(x=>x.url)}:{})});
    if(!r.ok){const d=r.data,m=d&&d.error&&(d.error.message||d.error);
      throw new Error((typeof m==='string'&&m)||(d&&d.message)||('HTTP '+r.status))}
    const src=parseImages(r.data)[0];
    if(!src)throw new Error(O.tr('The generator returned no image','Генератор не вернул картинку'));
    let kept=src;
    try{const c=await O.native.cacheMedia(src,'liry_'+it.id+'.png');if(c&&c.ok&&c.url)kept=c.url}catch(_){}
    if(n!==it.run)return;
    Object.assign(it,{phase:'done',pct:100,src:kept});
  }catch(e){
    if(n!==it.run)return;
    Object.assign(it,{phase:'error',err:String((e&&e.message)||e)});
  }
  changed(it);tick();
  if(O.markSessionUnread)O.markSessionUnread(it.sid,it.aid);
}
function start(sid,text,model,photos=[]){
  const t=target(model.providerID,model.modelID);
  const id=O.mid(),aid=O.mid();
  const images=(photos||[]).slice(0,2).map(a=>({mime:a.mime||'image/png',filename:a.filename||'photo',url:a.url}));
  const it={id,aid,sid,text,images,pid:model.providerID,mid:model.modelID,name:t.name,w:t.w,h:t.h,eta:Math.round(expectedMs(t.w,t.h,t.steps)*(images.length?1.6:1)),created:Date.now(),phase:'prep',t0:Date.now(),pct:0};
  list(sid).push(it);
  bus.emit('msg',sid,msgsOf(it)[0]);
  run(it);
  return it}

O.imggen={isLiryPhoto,isImageEntry,promoActive,isSelected:()=>!!(S.model&&target(S.model.providerID,S.model.modelID)),start,fill,
  items:sid=>list(sid),ticking:()=>!!ticker};
})(typeof window!=='undefined'?window:globalThis);
