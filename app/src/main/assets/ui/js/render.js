(function(){
const O=window.OCM,h=O.h;

// ---- Unified Grayscale Media Viewer & Photo Attachment Cards ----
O.openImageLightbox=(src,caption,filename,gallery)=>{
  const resolve=u=>(O.resolveMediaUrl?O.resolveMediaUrl(u):u)||u;
  const fname=filename||(caption&&!/\s{3,}/.test(caption)?caption:'')||'opencode_image.png';
  // Галерея: текущее фото плюс остальные видимые картинки на экране, чтобы листать без закрытия.
  let items=(gallery||[]).map(x=>typeof x==='string'?{src:x,caption:'',filename:O.basename(x.split('?')[0])}:x).filter(x=>x&&x.src);
  if(!items.length){
    document.querySelectorAll('.ocm-media-img,.ig-img,.att-card .att-thumb img').forEach(el=>{
      const raw=el.getAttribute('src')||'';if(raw)items.push({src:raw,caption:el.getAttribute('alt')||'',filename:O.basename(raw.split('?')[0])||'image.png'});
    });
  }
  const current=resolve(src);
  if(!items.some(x=>resolve(x.src)===current))items.unshift({src:current,caption:caption||'',filename:fname});
  items=items.filter((x,i,a)=>a.findIndex(y=>resolve(y.src)===resolve(x.src))===i);
  let idx=Math.max(0,items.findIndex(x=>resolve(x.src)===current)),zoomed=false;
  const img=h('img',{class:'ocm-lb-img',src:resolve(items[idx].src),alt:caption||fname,
    onclick:e=>{e.stopPropagation();zoomed=!zoomed;img.classList.toggle('zoomed',zoomed)}});
  const titleEl=h('b'),subEl=h('span'),counter=h('span',{class:'ocm-lb-count'});
  const close=()=>{if(!lb.isConnected)return;lb.classList.remove('on');setTimeout(()=>{if(lb.isConnected)lb.remove()},200);const i=O.sheets.indexOf(api);if(i>=0)O.sheets.splice(i,1)};
  const api={root:null,close};
  const paint=()=>{const it=items[idx]||items[0];const r=resolve(it.src);img.src=r;img.alt=it.caption||it.filename||'';img.classList.remove('zoomed');zoomed=false;titleEl.textContent=it.caption||O.basename(it.filename||r)||O.tr('Generated image','Изображение');subEl.textContent=it.filename||'';counter.textContent=items.length>1?(idx+1)+' / '+items.length:''};
  const step=d=>{if(items.length<2)return;idx=(idx+d+items.length)%items.length;paint()};
  const save=()=>{const r=img.src||resolve(items[idx].src),n=items[idx].filename||fname;if(O.native&&O.native.saveImage)O.native.saveImage(r,n);else O.toast(O.tr('Saved','Сохранено'))};
  const share=()=>{const r=img.src||resolve(items[idx].src),n=items[idx].filename||fname;if(O.native&&O.native.shareImage)O.native.shareImage(r,n)};
  const nav=h('button',{class:'ibtn','aria-label':'Предыдущее фото',onclick:()=>step(-1)},O.icon('chevL'));
  const next=h('button',{class:'ibtn','aria-label':'Следующее фото',onclick:()=>step(1)},O.icon('chevR'));
  const lb=h('div',{class:'ocm-lightbox',onclick:close},
    h('div',{class:'ocm-lb-top',onclick:e=>e.stopPropagation()},
      h('button',{class:'ibtn',title:O.tr('Close','Закрыть'),onclick:close},O.icon('x')),
      h('div',{class:'ocm-lb-ttl grow'},titleEl,subEl)),
    h('div',{class:'ocm-lb-stage'},img),
    h('div',{class:'ocm-lb-bar',onclick:e=>e.stopPropagation()},
      nav,h('span',{class:'ocm-lb-count'},''),next,
      h('button',{class:'ibtn',title:O.tr('Save to Downloads','Сохранить в Загрузки'),onclick:save},O.icon('download')),
      h('button',{class:'ibtn',title:O.tr('Share','Поделиться'),onclick:share},O.icon('share'))));
  // счётчик и кнопки перелистывания — в нижней прокручиваемой панели
  lb.querySelector('.ocm-lb-bar').replaceChild(counter,lb.querySelector('.ocm-lb-bar .ocm-lb-count'));
  if(items.length<2){nav.style.display='none';next.style.display='none'}
  let sx=0,sy=0;const stage=lb.querySelector('.ocm-lb-stage');
  stage.addEventListener('touchstart',e=>{const t=e.touches[0];if(t){sx=t.clientX;sy=t.clientY}},{passive:true});
  stage.addEventListener('touchend',e=>{const t=e.changedTouches[0];if(!t)return;const dx=t.clientX-sx,dy=t.clientY-sy;if(Math.abs(dx)>46&&Math.abs(dx)>Math.abs(dy)*1.3)step(dx<0?1:-1)},{passive:true});
  paint();api.root=lb;document.body.append(lb);O.sheets.push(api);requestAnimationFrame(()=>lb.classList.add('on'));
};

O.on('media_saved',d=>{
  if(!d)return;
  if(d.ok)O.toast(O.tr('Saved to Downloads/Liry Code: ','Сохранено в Загрузки/Liry Code: ')+(d.name||''),2400);
  else O.toast(O.tr('Save failed: ','Ошибка сохранения: ')+(d.error||''),3000);
});

O.renderMediaCard=opts=>{
  opts=opts||{};
  const rawSrc=String(opts.rawSrc||opts.src||'').trim();
  const src=(O.resolveMediaUrl?O.resolveMediaUrl(rawSrc):rawSrc)||rawSrc;
  const caption=String(opts.caption||'').trim();
  const fname=String(opts.filename||'').trim()||O.basename(rawSrc.split('?')[0])||'image.png';
  const compact=Boolean(opts.compact);

  // Фото от человека оформляется как карточка сгенерированной картинки ИИ:
  // большое скруглённое фото, действия плотной пилюлей поверх угла, подпись под фото.
  if(opts.userPhoto){
    const open=()=>O.openImageLightbox(img.src||src,caption||O.tr('Image','Изображение'),fname);
    const img=h('img',{class:'ig-img',src,alt:caption||fname,loading:'lazy',onclick:open,
      onload:()=>{if(img.naturalWidth&&img.naturalHeight){
        const r=img.naturalWidth/img.naturalHeight;
        card.style.aspectRatio=img.naturalWidth+' / '+img.naturalHeight;
        // очень высокое фото не растягивает ленту: высота как у ИИ-карточки, ширина по пропорциям
        card.style.width='min(280px,100%,'+Math.round(420*r)+'px)';
        cap.style.width=card.style.width;
      }}});
    const card=h('div',{class:'ig-card ig-done ig-user-card'},img);
    const act=(icon,label,fn)=>h('button',{type:'button','aria-label':label,title:label,onclick:e=>{e.stopPropagation();fn()}},O.icon(icon));
    card.append(h('div',{class:'ig-acts'},
      act('maximize',O.tr('Open','Открыть'),open),
      act('download',O.tr('Download','Скачать'),()=>{if(O.native&&O.native.saveImage)O.native.saveImage(img.src||src,fname)}),
      act('share',O.tr('Share','Поделиться'),()=>{if(O.native&&O.native.shareImage)O.native.shareImage(img.src||src,fname)})));
    img.addEventListener('error',()=>{
      if(img._retried||!/^(https?:)/i.test(rawSrc)||!O.native||!O.native.cacheMedia){
        card.textContent='';
        card.append(h('div',{class:'ig-fail'},h('span',null,O.tr('Preview unavailable','Предпросмотр недоступен'))));
        return;
      }
      img._retried=true;
      O.native.cacheMedia(rawSrc,fname).then(r=>{
        if(r&&r.ok&&r.url){img.src=r.url}
        else{card.textContent='';card.append(h('div',{class:'ig-fail'},h('span',null,O.tr('Image failed to load','Не удалось загрузить фото'))))}
      });
    });
    const cap=h('div',{class:'ig-user-cap',title:caption||fname},caption||fname);
    return h('div',{class:'ig-user-photo'},card,cap);
  }

  const img=h('img',{
    class:'ocm-media-img',
    src,
    alt:caption||fname,
    loading:'lazy'
  });
  const stage=h('div',{class:'ocm-media-stage'},img);
  img.addEventListener('error',()=>{
    if(img._retried||!/^(https?:)/i.test(rawSrc)||!O.native||!O.native.cacheMedia){
      stage.textContent='';
      stage.append(h('div',{class:'ocm-media-err'},O.icon('image'),h('span',null,O.tr('Preview unavailable','Предпросмотр недоступен'))));
      return;
    }
    img._retried=true;
    O.native.cacheMedia(rawSrc,fname).then(r=>{
      if(r&&r.ok&&r.url){img.src=r.url}
      else{
        stage.textContent='';
        stage.append(h('div',{class:'ocm-media-err'},O.icon('image'),h('span',null,O.tr('Image failed to load','Не удалось загрузить фото'))));
      }
    });
  });

  const label=caption||fname;
  const card=h('div',{class:'ocm-media-card'+(compact?' compact':'')},
    stage,
    h('div',{class:'ocm-media-bar'},
      h('div',{class:'ocm-media-meta'},O.icon('image'),h('span',null,label)),
      h('div',{class:'ocm-media-acts'},
        h('button',{class:'ibtn s',title:O.tr('Fullscreen','На весь экран'),onclick:e=>{e.stopPropagation();O.openImageLightbox(img.src||src,caption,fname)}},O.icon('maximize')),
        h('button',{class:'ibtn s',title:O.tr('Download','Скачать'),onclick:e=>{e.stopPropagation();if(O.native&&O.native.saveImage)O.native.saveImage(img.src||src,fname)}},O.icon('download')),
        h('button',{class:'ibtn s',title:O.tr('Share','Поделиться'),onclick:e=>{e.stopPropagation();if(O.native&&O.native.shareImage)O.native.shareImage(img.src||src,fname)}},O.icon('share'))
      )
    )
  );
  stage.onclick=()=>O.openImageLightbox(img.src||src,caption,fname);
  return card;
};

// ---- markdown ----
O.STICKERS={hi:'Привет!',done:'Готово!',code:'Пишу код',read:'Читаю файлы',run:'Запускаю',bug:'Ищу баг',ask:'Уточни?',oops:'Ой!',plug:'Подключаю',listen:'Слушаю',tell:'Смотри',sleep:'Я уснула…'};
const stickers=t=>String(t||'')
  .replace(/\[(?:sticker|стикер)\s*:\s*([a-z]+)\]/gi,(m,k)=>{k=k.toLowerCase();return O.STICKERS[k]?'\n\n<img class="lc-sticker" src="stickers/'+k+'.webp" alt="'+O.STICKERS[k]+'">\n\n':''})
  .replace(/\[(?:s(?:t(?:i(?:c(?:k(?:e(?:r)?)?)?)?)?)?|стикер)\s*(?::\s*[a-z]*)?$/i,'');
O.md=t=>{try{t=stickers(t);if(O.chatPre)t=O.chatPre(t);return DOMPurify.sanitize(marked.parse(t,{gfm:true}),{USE_PROFILES:{html:true},FORBID_TAGS:['style','form','textarea','select'],FORBID_ATTR:['onerror','onload'],ADD_TAGS:['button','action','openapp'],ADD_ATTR:['data-action','data-target','data-path','type','target']})}catch{return'<pre>'+O.esc(t)+'</pre>'}};
O.enhance=el=>{
  if(O.chatPost)O.chatPost(el);
  el.querySelectorAll('code').forEach(c=>{if(!c.closest('pre')&&c.textContent.length>26)c.classList.add('long')});   // длинные пути и команды — отдельной строкой
  el.querySelectorAll('pre').forEach(pre=>{if(pre.dataset.e||pre.closest('.codeblock'))return;pre.dataset.e='1';
    const code=pre.querySelector('code');const lang=((code&&code.className.match(/language-([\w+#-]+)/))||[])[1]||'';
    if(code&&window.hljs){try{hljs.highlightElement(code)}catch{}}
    const LANG={py:'Python',python:'Python',js:'JavaScript',javascript:'JavaScript',ts:'TypeScript',sh:'Терминал',bash:'Терминал',shell:'Терминал',kt:'Kotlin',kotlin:'Kotlin',json:'JSON',html:'HTML',xml:'XML',css:'CSS',java:'Java',c:'C',cpp:'C++',rs:'Rust',go:'Go',sql:'SQL',yaml:'YAML',yml:'YAML',md:'Markdown',diff:'Diff'};
    const one=!/\n/.test(pre.textContent.replace(/\n+$/,''));
    const wrap=h('div',{class:'codeblock'+(one?' one':'')},h('div',{class:'code-bar'},h('span',null,LANG[lang.toLowerCase()]||lang||'Текст'),h('button',{class:'ibtn s','data-copy':'1','aria-label':'Копировать'},O.icon('copy'))));
    pre.replaceWith(wrap);wrap.append(pre)});

  // Enhance Markdown images (local /root paths, relative files and data URLs) into unified photo cards
  const shownMedia=new Set();
  el.querySelectorAll('img').forEach(img=>{
    if(img.closest('.ocm-media-card')||img.classList.contains('lc-sticker')||img.classList.contains('lc-emo'))return;
    const raw=img.getAttribute('src')||'';
    if(!raw)return;
    shownMedia.add(raw);
    shownMedia.add(O.resolveMediaUrl?O.resolveMediaUrl(raw):raw);
    const notImg=O.renderFileCard&&!/^data:image\//i.test(raw)&&!/^https?:/i.test(raw)&&!O.isImagePath(raw);
    const card=notImg?O.renderFileCard({path:raw}):O.renderMediaCard({rawSrc:raw,caption:img.getAttribute('alt')||'',filename:O.basename(raw.split('?')[0])});
    const parent=img.parentElement;
    if(parent&&parent.tagName==='P'&&parent.childNodes.length===1){
      parent.replaceWith(card);
    }else{
      img.replaceWith(card);
    }
  });

  // Connect interactive buttons created in markdown
  el.querySelectorAll('button[data-action]').forEach(btn=>{
    if(btn._bound||btn.dataset.bound)return;
    btn._bound=true;
    btn.dataset.bound='1';
    btn.className='btn-widget-action inline-action-btn';

    // Format button text with SVG artifact icon and clean label (remove any raw emojis)
    const rawText=btn.textContent.trim();
    const cleanText=rawText.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\s]+/u,'').trim();
    const act=btn.dataset.action;
    const target=btn.dataset.path||btn.dataset.target||'';

    let iconName='cube';
    let defaultTitle='Открыть сайт';
    if(act==='open_app'){
      iconName='out';
      defaultTitle='Открыть '+target;
    }else if(act==='open_term'||act==='term'){
      iconName='terminal';
      defaultTitle='Терминал';
    }else if(act==='open_files'||act==='files'){
      iconName='folder';
      defaultTitle='Файлы';
    }else if(act==='preview'||act==='web_preview'){
      if(target.toLowerCase().includes('game')||target.toLowerCase().includes('3d')||rawText.includes('игр')){
        iconName='cube';
        defaultTitle='Открыть игру';
      }else{
        iconName='cube';
        defaultTitle='Открыть сайт';
      }
    }

    btn.innerHTML='';
    btn.append(O.icon(iconName), document.createTextNode(' '+(cleanText||defaultTitle)));

    btn.addEventListener('click',e=>{
      e.preventDefault();
      e.stopPropagation();
      if(act==='preview'||act==='web_preview')return O.inlinePreview(btn,target);
      O.dispatchAction(act, target);
    });
  });

  // Connect custom action tags created by agent: <openapp target="..."> or <openapp>...</openapp>
  el.querySelectorAll('openapp, action[type="open_app"]').forEach(tag=>{
    if(tag.dataset.bound)return;tag.dataset.bound='1';
    const target=tag.getAttribute('target')||tag.textContent.trim();
    if(target){
      const btn=h('button',{
        class:'btn-widget-action inline-action-btn',
        onclick:e=>{e.preventDefault();e.stopPropagation();O.dispatchAction('open_app',target)}
      },O.icon('out'),' Открыть '+target);
      btn._bound=true;
      btn.dataset.bound='1';
      tag.replaceWith(btn);
    }
  });

  // Auto-detect project HTML files & generated image file paths mentioned in code spans
  el.querySelectorAll('code').forEach(c=>{
    const txt=c.textContent.trim();
    if(/\b(?:site\/index\.html|\/root\/.*\.html|[a-zA-Z0-9_.-]+\.html)\b/i.test(txt)){
      if(c.nextElementSibling&&c.nextElementSibling.classList.contains('inline-preview-chip'))return;
      const chip=h('button',{class:'inline-preview-chip',title:O.tr('Open in-app preview','Открыть в приложении'),onclick:e=>{
        e.preventDefault();e.stopPropagation();
        O.inlinePreview(chip,txt);
      }},O.icon('cube'),' Открыть сайт');
      c.after(chip);
    }else if(!c.closest('pre')&&/^[^\s"'<>]+\.(?:png|jpe?g|webp|gif|bmp|avif)$/i.test(txt)&&(txt.startsWith('/')||/^\.?[a-zA-Z0-9_./-]+$/.test(txt))){
      const resolved=O.resolveMediaUrl?O.resolveMediaUrl(txt):txt;
      if(!shownMedia.has(txt)&&!shownMedia.has(resolved)&&!(c.nextElementSibling&&c.nextElementSibling.classList.contains('ocm-media-card'))){
        shownMedia.add(txt);shownMedia.add(resolved);
        c.after(O.renderMediaCard({rawSrc:txt,filename:O.basename(txt)}));
      }
    }
  });
};
O.mdInto=(el,t)=>{el.innerHTML=O.md(t);O.enhance(el)};

// ---- diff ----
O.diffOps=(a,b)=>{const A=a.split('\n'),B=b.split('\n');let s=0;while(s<A.length&&s<B.length&&A[s]===B[s])s++;
  let ea=A.length,eb=B.length;while(ea>s&&eb>s&&A[ea-1]===B[eb-1]){ea--;eb--}
  const ops=[];for(let i=0;i<s;i++)ops.push([' ',A[i]]);
  const n=ea-s,m=eb-s;
  if(n*m>4e6){for(let i=s;i<ea;i++)ops.push(['-',A[i]]);for(let j=s;j<eb;j++)ops.push(['+',B[j]])}
  else{const W=m+1,L=new Uint32Array((n+1)*W);
    for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)L[i*W+j]=A[s+i]===B[s+j]?L[(i+1)*W+j+1]+1:Math.max(L[(i+1)*W+j],L[i*W+j+1]);
    let i=0,j=0;while(i<n&&j<m){if(A[s+i]===B[s+j]){ops.push([' ',A[s+i]]);i++;j++}else if(L[(i+1)*W+j]>=L[i*W+j+1]){ops.push(['-',A[s+i]]);i++}else{ops.push(['+',B[s+j]]);j++}}
    while(i<n){ops.push(['-',A[s+i]]);i++}while(j<m){ops.push(['+',B[s+j]]);j++}}
  for(let i=ea;i<A.length;i++)ops.push([' ',A[i]]);return ops};
O.diffEl=(ops,ctx)=>{ctx=ctx==null?3:ctx;const box=h('div',{class:'diff'});const keep=new Array(ops.length).fill(false);
  ops.forEach((o,i)=>{if(o[0]!==' ')for(let k=Math.max(0,i-ctx);k<=Math.min(ops.length-1,i+ctx);k++)keep[k]=true});
  let skipped=0;const flush=()=>{if(skipped){box.append(h('div',{class:'c'},'  … без изменений: '+skipped+' строк'));skipped=0}};
  ops.forEach((o,i)=>{if(!keep[i]){skipped++;return}flush();box.append(h('div',{class:o[0]==='+'?'a':o[0]==='-'?'d':''},o[0]+' '+o[1]))});flush();
  if(!box.childNodes.length)box.append(h('div',{class:'c'},'Нет изменений'));return box};
O.unifiedEl=txt=>{const box=h('div',{class:'diff'});String(txt||'').split('\n').slice(0,2500).forEach(l=>{
  const c=l.startsWith('+')&&!l.startsWith('+++')?'a':l.startsWith('-')&&!l.startsWith('---')?'d':l.startsWith('@@')?'h':(l.startsWith('---')||l.startsWith('+++')||l.startsWith('Index')||l.startsWith('==='))?'c':'';
  box.append(h('div',{class:c},l))});return box};

// ---- vibrant modern file icons ----
const FOLDER_SVG='<svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M3 7a2 2 0 012-2h4.5l2 2H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" fill="#3f3f46"/><path d="M3 9.5h18v6.5a2 2 0 01-2 2H5a2 2 0 01-2-2V9.5z" fill="#52525b" opacity="0.95"/></svg>';
const FOLDER_OPEN_SVG='<svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M3 6a2 2 0 012-2h4.5l2 2H19a2 2 0 012 2v2H6a2 2 0 00-1.9 1.4L2.5 17.5A2 2 0 002 18V6z" fill="#3f3f46"/><path d="M4.5 19h15.2a2 2 0 001.9-1.4l2.1-7a1.5 1.5 0 00-1.4-1.9H6.1a2 2 0 00-1.9 1.4l-2.3 7.5A1.5 1.5 0 003.3 21h1.2z" fill="#71717a"/></svg>';

const RICH_ICONS={
  html:'<svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 3h16l-1.5 15.5L12 21l-6.5-2.5L4 3z" fill="#3f3f46"/><path d="M12 5v14l4.8-1.8 1.1-12.2H12z" fill="#71717a"/><path d="M8 8h8M8 11h8M8 14h5" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>',
  css:'<svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 3h16l-1.5 15.5L12 21l-6.5-2.5L4 3z" fill="#3f3f46"/><path d="M12 5v14l4.8-1.8 1.1-12.2H12z" fill="#a1a1aa"/><text x="7" y="15" fill="#fff" font-size="9" font-weight="bold" font-family="monospace">#</text></svg>',
  js:'<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="4" fill="#334155"/><text x="6" y="16.5" fill="#e2e8f0" font-size="11" font-weight="900" font-family="sans-serif">JS</text></svg>',
  ts:'<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="4" fill="#3f3f46"/><text x="6" y="16.5" fill="#ffffff" font-size="11" font-weight="900" font-family="sans-serif">TS</text></svg>',
  py:'<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="4" fill="#27272a"/><path d="M12 6c-2.5 0-2.3 1.1-2.3 1.1l.02 1.2h2.3v.3H8.3S6 8.3 6 10.8s2 2.4 2 2.4h1.2v-1.2s-.1-1.3 1.3-1.3h2.3s1.2-.1 1.2-1.2V8.3s.2-2.3-2-2.3zm-1.2.7a.5.5 0 110 1 .5.5 0 010-1z" fill="#a1a1aa"/><path d="M12 18c2.5 0 2.3-1.1 2.3-1.1l-.02-1.2h-2.3v-.3h3.7s2.3.3 2.3-2.2-2-2.4-2-2.4h-1.2v1.2s.1 1.3-1.3 1.3h-2.3s-1.2.1-1.2 1.2v1.2s-.2 2.3 2 2.3zm1.2-.7a.5.5 0 110-1 .5.5 0 010 1z" fill="#71717a"/></svg>',
  json:'<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="4" fill="#3f3f46"/><text x="6" y="16.5" fill="#ffffff" font-size="11" font-weight="bold" font-family="monospace">{}</text></svg>',
  md:'<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="4" fill="#27272a" stroke="#3f3f46" stroke-width="1"/><text x="5" y="16.5" fill="#e2e8f0" font-size="10" font-weight="900" font-family="sans-serif">M↓</text></svg>',
  img:'<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="4" fill="#3f3f46"/><circle cx="8" cy="8" r="2" fill="#a1a1aa"/><path d="M5 18l5-5 3 3 4-4 4 4v2H5z" fill="#e4e4e7"/></svg>',
  sh:'<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="4" fill="#0f172a"/><path d="M7 9l3 3-3 3M12 15h5" stroke="#a1a1aa" stroke-width="1.8" stroke-linecap="round"/></svg>',
  git:'<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="4" fill="#334155"/><circle cx="9" cy="15" r="2" fill="#e2e8f0"/><circle cx="15" cy="9" r="2" fill="#e2e8f0"/><path d="M9 13V9l4-2M15 11v4" stroke="#a1a1aa" stroke-width="1.5"/></svg>',
  doc:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none"><rect x="4" y="3" width="16" height="18" rx="3" fill="#27272a"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#a1a1aa" stroke-width="1.5" stroke-linecap="round"/></svg>'
};

O.fileIcon=(name,isDir,open)=>{
  const span=document.createElement('span');
  span.className='fi';
  span.style.display='inline-flex';
  span.style.alignItems='center';
  span.style.justifyContent='center';
  span.style.flex='0 0 20px';
  if(isDir){
    span.innerHTML=open?FOLDER_OPEN_SVG:FOLDER_SVG;
    return span;
  }
  const ext=O.ext(name).toLowerCase();
  const low=String(name).toLowerCase();
  let iconHtml=RICH_ICONS.doc;
  if(ext==='html'||ext==='htm')iconHtml=RICH_ICONS.html;
  else if(ext==='css'||ext==='scss'||ext==='sass'||ext==='less')iconHtml=RICH_ICONS.css;
  else if(ext==='js'||ext==='mjs'||ext==='cjs'||ext==='jsx')iconHtml=RICH_ICONS.js;
  else if(ext==='ts'||ext==='mts'||ext==='tsx')iconHtml=RICH_ICONS.ts;
  else if(ext==='py'||ext==='pyw')iconHtml=RICH_ICONS.py;
  else if(ext==='json'||ext==='jsonc'||ext==='yaml'||ext==='yml'||ext==='toml')iconHtml=RICH_ICONS.json;
  else if(ext==='md'||ext==='mdx'||ext==='txt')iconHtml=RICH_ICONS.md;
  else if(['png','jpg','jpeg','gif','svg','webp','ico','bmp'].includes(ext))iconHtml=RICH_ICONS.img;
  else if(['sh','bash','zsh','fish'].includes(ext))iconHtml=RICH_ICONS.sh;
  else if(low.includes('git')||low==='.gitignore')iconHtml=RICH_ICONS.git;
  span.innerHTML=iconHtml;
  return span;
};
O.iconsReady=Promise.resolve();
// language for highlight.js
const LANG={py:'python',js:'javascript',mjs:'javascript',cjs:'javascript',ts:'typescript',tsx:'typescript',jsx:'javascript',json:'json',jsonc:'json',md:'markdown',html:'xml',htm:'xml',xml:'xml',svg:'xml',css:'css',scss:'scss',less:'less',go:'go',rs:'rust',java:'java',kt:'kotlin',kts:'kotlin',swift:'swift',c:'c',h:'c',cpp:'cpp',cc:'cpp',hpp:'cpp',cs:'csharp',php:'php',rb:'ruby',lua:'lua',sh:'bash',bash:'bash',zsh:'bash',yml:'yaml',yaml:'yaml',toml:'ini',ini:'ini',sql:'sql',dockerfile:'dockerfile',gradle:'groovy',vue:'xml',diff:'diff',patch:'diff'};
O.langOf=p=>LANG[O.ext(p)]||(O.basename(p).toLowerCase()==='dockerfile'?'dockerfile':null);
// highlighted code split into lines (keeps spans balanced across lines)
O.codeLines=(text,lang)=>{let html;try{html=lang&&hljs.getLanguage(lang)?hljs.highlight(text,{language:lang,ignoreIllegals:true}).value:O.esc(text)}catch{html=O.esc(text)}
  const out=[];let open=[];for(const line of html.split('\n')){let s=open.join('')+line;const re=/<span[^>]*>|<\/span>/g;let m;const st=[...open];
    while((m=re.exec(line))){if(m[0]==='</span>')st.pop();else st.push(m[0])}open=st;out.push(s+'</span>'.repeat(st.length))}return out};
O.codeView=(text,path)=>{const lines=text.split('\n');const big=lines.length>4000;const use=big?lines.slice(0,4000).join('\n'):text;
  const hl=O.codeLines(use,big?null:O.langOf(path));const box=h('div',{class:'code-view'});
  const fr=document.createDocumentFragment();hl.forEach((l,i)=>{const row=h('div',{class:'ln'},h('i',null,i+1),h('span',{html:l||' '}));fr.append(row)});box.append(fr);
  if(big)box.append(h('div',{class:'mut s',style:{padding:'8px 12px'}},'Показаны первые 4000 строк'));return box};
})();
