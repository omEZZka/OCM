// Лента новостей: карточки постов. Читают все, публикует, правит и удаляет только администратор.
// Посты лежат на Cloudflare (cloudflare/news-worker.js); без адреса воркера лента работает локально на телефоне.
(function(){
const O=window.OCM,h=O.h;
let listEl=null,headEl=null,plusBtn=null,emptyShown=false;

O.isAdmin=()=>!!O.store.get('admin',false);

// Профиль пользователя: ник и аватар задаёт админка, по умолчанию — гость.
O.profile=()=>{
  const p=O.store.get('profile',null)||{};
  const st=(O.native&&O.native.state)?O.native.state():{};
  return{
    name:p.name||st.name||O.tr('Guest','Гость'),
    avatar:p.avatar||'',
    admin:O.isAdmin()
  };
};

// Ник, который человек назвал при входе: им Лири обращается и он виден в интерфейсе.
O.cleanNick=v=>String(v||'').replace(/[^\p{L}\p{N} _.\-]/gu,'').replace(/\s+/g,' ').trim().slice(0,24);
O.nick=()=>O.cleanNick((O.store.get('profile',null)||{}).name);
O.setNick=v=>{const n=O.cleanNick(v);if(!n)return'';const p=O.store.get('profile',null)||{};p.name=n;O.store.set('profile',p);O.store.set('nickAsked',true);O.bus&&O.bus.emit('profile');return n};

// Сжатие картинки с телефона до разумных размеров (dataURI jpeg).
O.compressImage=(file,maxSide,quality)=>new Promise((res,rej)=>{
  try{
    const fr=new FileReader();
    fr.onerror=()=>rej(new Error('read'));
    fr.onload=()=>{
      const img=new Image();
      img.onerror=()=>rej(new Error('decode'));
      img.onload=()=>{
        const s=Math.min(1,(maxSide||1280)/Math.max(img.width||1,img.height||1));
        const c=document.createElement('canvas');
        c.width=Math.max(1,Math.round(img.width*s));
        c.height=Math.max(1,Math.round(img.height*s));
        c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        res(c.toDataURL('image/jpeg',quality||0.82));
      };
      img.src=fr.result;
    };
    fr.readAsDataURL(file);
  }catch(e){rej(e)}
});

const NEWS_KEY='news';
const MAX_POSTS=50;
const MAX_BYTES=3.6*1024*1024; // держимся под лимитом localStorage
// Адрес воркера Cloudflare. Прописывается один раз после развёртывания (см. cloudflare/README), админ может переопределить в настройках.
const DEFAULT_URL=window.LIRY_HUB||'';
const cfg=()=>Object.assign({url:'',token:''},O.store.get('news_cfg',{}));
const base=()=>(cfg().url||DEFAULT_URL).replace(/\/+$/,'');
O.newsCfg={get:cfg,set:v=>{O.store.set('news_cfg',Object.assign(cfg(),v));pullSoon(true)}};

function load(){return O.store.get(NEWS_KEY,[])}
function save(list){
  let out=list.slice(0,MAX_POSTS);
  while(out.length&&JSON.stringify(out).length>MAX_BYTES)out.pop();
  O.store.set(NEWS_KEY,out);
}
// ---- облако ----
let lastPull=0,pulling=false;
async function pull(){
  const b=base();if(!b||pulling)return;
  pulling=true;
  try{
    const r=await fetch(b+'/news',{cache:'no-store'});
    if(r.ok){const list=await r.json();if(Array.isArray(list)){save(list);lastPull=Date.now();render()}}
  }catch(e){}finally{pulling=false}
}
function pullSoon(force){if(force||Date.now()-lastPull>45000)pull()}
async function remote(method,id,body){
  const b=base(),c=cfg();
  if(!b)return true;                                  // без облака — только локально
  if(!c.token){O.toast(O.tr('Add the admin token in Settings → Admin','Добавьте токен администратора в Настройки → Админ'),2600);return false}
  try{
    const r=await fetch(b+'/news/'+encodeURIComponent(id),{method,headers:Object.assign({'Authorization':'Bearer '+c.token},body?{'Content-Type':'application/json'}:{}),body:body?JSON.stringify(body):undefined});
    if(!r.ok){O.toast(O.tr('Server refused: ','Сервер отклонил: ')+r.status,2600);return false}
    return true;
  }catch(e){O.toast(O.tr('No connection to the feed server','Нет связи с сервером ленты'),2400);return false}
}

const when=ts=>{
  const d=new Date(ts),n=new Date(),hm=d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
  const day0=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();
  const diff=Math.round((day0(n)-day0(d))/864e5);
  if(diff<=0)return O.tr('today, ','сегодня, ')+hm;
  if(diff===1)return O.tr('yesterday, ','вчера, ')+hm;
  return d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})+', '+hm;
};
const poster=()=>(window.OCM_LIRY_ASSETS&&window.OCM_LIRY_ASSETS.poster)||'';

function postCard(p){
  const card=h('div',{class:'news-card','data-id':p.id});
  if(p.img)card.append(h('img',{class:'news-cover',src:p.img,alt:'',loading:'lazy'}));
  const ava=h('img',{class:'news-ava',src:(p.author&&p.author.avatar)||poster(),alt:'',draggable:false});
  const meta=h('div',{class:'news-meta'},ava,
    h('b',null,(p.author&&p.author.name)||'Liry'),
    h('span',{class:'news-when'},'· '+when(p.ts)+(p.edited?O.tr(' · edited',' · изм.'):'')));
  if(O.isAdmin()){
    // Только администратор видит «⋯» с правкой и удалением.
    const more=h('button',{class:'news-more','aria-label':O.tr('Actions','Действия')},O.icon('dots'));
    more.onclick=e=>{e.stopPropagation();toggleMenu(card,more,p)};
    meta.append(more);
  }
  card.append(meta,h('div',{class:'news-body'},
    h('h3',{class:'news-title-post'},p.title||O.tr('Untitled','Без заголовка')),
    p.text?h('div',{class:'news-text'},p.text):null));
  return card;
}
function closeMenus(){O.$$('.news-menu').forEach(m=>{m.classList.add('out');setTimeout(()=>m.remove(),180)})}
function toggleMenu(card,btn,p){
  if(card.querySelector('.news-menu')){closeMenus();return}
  closeMenus();
  const item=(ic,label,fn,danger)=>h('button',{class:'news-mi'+(danger?' d':''),onclick:e=>{e.stopPropagation();closeMenus();fn()}},O.icon(ic),label);
  const menu=h('div',{class:'news-menu'},
    item('edit',O.tr('Edit','Редактировать'),()=>openComposer(p)),
    item('trash',O.tr('Delete','Удалить'),async()=>{
      if(!O.isAdmin())return;
      if(!await O.confirm(O.tr('Delete post?','Удалить пост?'),p.title||'',O.tr('Delete','Удалить'),true))return;
      if(!await remote('DELETE',p.id))return;
      save(load().filter(x=>x.id!==p.id));render();O.toast(O.tr('Post deleted','Пост удалён'),1800);
    },true));
  card.append(menu);
  const off=e=>{if(!menu.contains(e.target)){closeMenus();document.removeEventListener('pointerdown',off,true)}};
  setTimeout(()=>document.addEventListener('pointerdown',off,true),0);
}

function render(){
  if(!listEl)return;
  listEl.textContent='';
  const posts=load();
  if(!posts.length){
    listEl.append(h('div',{class:'news-empty'},
      h('img',{src:'stickers/sleep.webp',alt:'',class:'lc-sticker'}),
      h('b',null,O.tr('No news yet','Пока новостей нет')),
      O.tr('Project updates will appear here.','Здесь появятся новости проекта: обновления, релизы и анонсы.')));
    return;
  }
  const fr=document.createDocumentFragment();
  posts.forEach((p,i)=>{const c=postCard(p);c.style.setProperty('--k',Math.min(i,8));fr.append(c)});
  listEl.append(fr);
}

// Форма поста: новый пост или правка существующего (admin only)
function openComposer(edit){
  if(!O.isAdmin())return;
  let img=edit?edit.img||'':null;
  const title=h('input',{type:'text',maxlength:'120',placeholder:O.tr('Headline','Заголовок'),value:edit?edit.title||'':''});
  const text=h('textarea',{maxlength:'6000',placeholder:O.tr('Full text of the post','Полный текст поста')});
  if(edit)text.value=edit.text||'';
  const pick=h('button',{class:'news-pick',type:'button'});
  const file=h('input',{type:'file',accept:'image/*',class:'hide'});
  const preview=()=>{pick.textContent='';pick.append(O.icon('image'));
    if(img){pick.append(h('img',{src:img,alt:''}),h('span',null,O.tr('Tap to replace','Нажмите, чтобы заменить')))}
    else pick.append(h('span',null,O.tr('Add photo','Добавить фото')))};
  preview();
  pick.onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files&&file.files[0];if(!f)return;
    try{img=await O.compressImage(f,1100,0.78);preview()}catch(e){O.toast(O.tr('Could not read the image','Не удалось прочитать изображение'))}
  };
  const pub=h('button',{class:'btn pri wide',onclick:async()=>{
    const t=title.value.trim(),x=text.value.trim();
    if(!t&&!x){O.toast(O.tr('Add a headline or text','Добавьте заголовок или текст'));return}
    const prof=O.profile();
    const post=edit
      ?Object.assign({},edit,{title:t,text:x,img:img||'',edited:Date.now()})
      :{id:'n'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),ts:Date.now(),title:t,text:x,img:img||'',author:{name:prof.name,avatar:prof.avatar}};
    pub.disabled=true;
    if(!await remote('PUT',post.id,post)){pub.disabled=false;return}
    save(edit?load().map(q=>q.id===post.id?post:q):[post,...load()]);
    O.playSfx('post');sheet.close();render();
    O.toast(edit?O.tr('Saved','Сохранено'):O.tr('Published','Опубликовано'),1800);
  }},edit?O.tr('Save','Сохранить'):O.tr('Publish','Опубликовать'));
  const sheet=O.sheet(edit?O.tr('Edit post','Правка поста'):O.tr('New post','Новый пост'),h('div',{class:'news-form'},pick,file,title,text,pub),{hud:true});
}

O.refreshNews=()=>{render();pullSoon()};

O.newsInit=pane=>{
  headEl=h('div',{class:'news-head'},
    h('h2',{class:'news-title'},O.tr('Feed','Лента')),
    h('span',{class:'grow'}));
  plusBtn=h('button',{class:'news-plus','aria-label':O.tr('New post','Новый пост'),title:O.tr('New post','Новый пост'),onclick:()=>openComposer()},O.icon('plus'));
  headEl.append(plusBtn);
  listEl=h('div',{class:'news-list'});
  pane.append(headEl,listEl);
  render();pullSoon(true);
  // Плюсик и «⋯» видны только администратору; обновляем при открытии вкладки.
  const sync=()=>{plusBtn.style.display=O.isAdmin()?'inline-grid':'none'};
  sync();
  const mo=new MutationObserver(()=>{sync();if(pane.classList.contains('show')){render();pullSoon()}});
  mo.observe(pane,{attributes:true,attributeFilter:['class']});
  if(O.bus&&O.bus.on)O.bus.on('profile',()=>{sync();render()});
};
})();
