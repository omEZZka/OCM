// Всё, что делает чат живым: эмодзи Лири, реакции, меню сообщения, ответ с цитатой, избранное,
// озвучка, кнопки-предложения, схемы (режим визуализации) и режим школы.
(()=>{
const O=window.OCM,h=O.h,S=O.S,tr=O.tr;

/* ---------- эмодзи Лири ---------- */
O.EMO={happy:'радуюсь',laughing:'смеюсь','wink-tongue':'дразнюсь','in-love':'обожаю',shy:'смущаюсь',surprised:'удивляюсь',angry:'злюсь',crying:'плачу',sleepy:'хочу спать',thinking:'думаю','thumbs-up':'класс',ok:'окей',shocked:'в шоке',embarrassed:'неловко',smug:'довольна собой',dizzy:'голова кругом',coffee:'кофе',gaming:'играю',hello:'привет',kiss:'целую',facepalm:'рука-лицо',shrug:'не знаю',pointing:'вот это',peace:'мир',clapping:'хлопаю',please:'пожалуйста',ramen:'ем',headphones:'слушаю музыку',reading:'читаю',laptop:'работаю','phone-shock':'ого, в телефоне',money:'деньги',gift:'подарок','birthday-cake':'с днём рождения',cold:'холодно',hot:'жарко',sick:'болею',bandage:'поранилась',sunglasses:'крутая',detective:'расследую',idea:'идея',confused:'не поняла',stop:'стоп','double-thumbs-up':'супер','thank-you':'спасибо',celebration:'праздник','umbrella-rain':'дождик','cat-plush':'котик',singing:'пою',goodnight:'спокойной ночи'};
const ICONS=['list','bulb','search','check','alert','info','code','bug','shield','terminal','folder','doc','globe','sparkles','zap','cube','palette','image','key','clock','help','play','news','phone','download','flask','eye','link','thumbUp'];
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const emoImg=k=>O.EMO[k]?'<img class="lc-emo" src="emoji/'+k+'.webp" alt="'+esc(O.EMO[k])+'">':'';

/* ---------- разметка ответа: теги вне кода ---------- */
const tags=s=>s
  .replace(/\[(?:e|эмодзи)\s*:\s*([a-z-]+)\]/gi,(m,k)=>emoImg(k.toLowerCase()))
  .replace(/\[react\s*:[^\]\n]{1,16}\]/gi,'')
  .replace(/\[icon\s*:\s*([a-zA-Z]+)\]\s*/gi,(m,k)=>ICONS.includes(k)?'<span class="lc-ic" data-ic="'+k+'"></span>':'')
  .replace(/\[choices\s*:\s*([^\]\n]{1,200})\]/gi,(m,c)=>'\n\n<div class="lc-choices" data-c="'+esc(c.trim())+'"></div>\n\n')
  .replace(/\[(?:e|react|icon|choices|эмодзи)\s*:[^\]\n]{0,200}$/i,'');        // тег ещё печатается
// Слабые модели иногда пишут вызов инструмента обычным текстом — такое в чат не выводим
const LEAK=[
  /<(tool_call|function_call|tool_use|tool_code)\b[^>]*>[\s\S]*?(<\/\1>|$)/gi,
  /<function=[\w.-]+>[\s\S]*?(<\/function>|$)/gi,
  /^[ \t]*(?:bash|shell|read|write|edit|grep|glob|list|webfetch|websearch|todowrite|task)[ \t]+(?:command|filePath|file_path|path|pattern|url|query|prompt)[ \t]*[:=][ \t]*["'].*$/gim,
  /^[ \t]*\{[ \t]*"(?:name|tool)"[ \t]*:[ \t]*"(?:bash|shell|read|write|edit|grep|glob|list|webfetch|websearch|todowrite|task)"[ \t]*,[ \t]*"(?:arguments|parameters|input)"[ \t]*:.*\}[ \t]*$/gim];
const unleak=p=>{let cut=false;for(const re of LEAK)p=p.replace(re,()=>{cut=true;return''});
  if(cut&&!p.trim())return '<div class="lc-leak">'+tr('The model wrote a command as text instead of running it. Ask again or pick another model.','Модель написала команду текстом вместо того, чтобы выполнить. Спроси ещё раз или выбери другую модель.')+'</div>';
  return p};
O.chatPre=t=>{
  t=String(t||'');
  // схема ещё не дописана — показываем заглушку вместо сырого кода
  t=t.replace(/(^|\n)```(viz|svg)[ \t]*(\n(?:(?!\n```)[\s\S])*)?$/,'$1\n<div class="lc-viz-wait">Рисую схему…</div>\n');
  return t.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((p,i)=>i%2?p:tags(unleak(p))).join('');
};

/* ---------- схемы ---------- */
const txt=(v,n=300)=>String(v==null?'':v).slice(0,n);
const arr=(v,n=40)=>(Array.isArray(v)?v:[]).slice(0,n);
const node=(cls,title,text,icon)=>h('div',{class:cls},icon&&ICONS.includes(icon)?O.icon(icon):null,h('div',null,h('b',null,txt(title,120)),text?h('span',{class:'vz-sub'},txt(text)):null));
const NS='http://www.w3.org/2000/svg';
const s=(tag,attrs,...kids)=>{const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);kids.forEach(c=>e.append(c));return e};
const wrapWords=(t,w)=>{const out=[''];for(const word of txt(t,60).split(/\s+/)){const i=out.length-1;if(out[i]&&(out[i]+' '+word).length>w)out.push(word.slice(0,w));else out[i]=(out[i]?out[i]+' ':'')+word.slice(0,w)}return out.slice(0,3)};
// «Детальная схема»: узлы на сетке col/row и подписанные стрелки между ними
function scheme(d){
  const nodes=arr(d.nodes,30).map((n,i)=>({id:String(n.id??i),title:n.title||n.label||n.id,col:Math.max(0,Math.min(3,n.col|0)),row:Math.max(0,Math.min(14,n.row==null?i:n.row|0))}));
  if(!nodes.length)throw Error('empty');
  const W=124,H=62,GX=50,GY=44,cols=1+Math.max(...nodes.map(n=>n.col)),rows=1+Math.max(...nodes.map(n=>n.row));
  const vw=cols*W+(cols-1)*GX+16,vh=rows*H+(rows-1)*GY+16,at=n=>({x:8+n.col*(W+GX),y:8+n.row*(H+GY)});
  const svg=s('svg',{viewBox:'0 0 '+vw+' '+vh,class:'vz-svg',style:'max-width:'+vw*1.15+'px'});
  svg.append(s('defs',{},s('marker',{id:'vzar',viewBox:'0 0 8 8',refX:'7',refY:'4',markerWidth:'7',markerHeight:'7',orient:'auto'},s('path',{d:'M0 0L8 4L0 8z',class:'vz-head'}))));
  const by=new Map(nodes.map(n=>[n.id,n]));
  for(const e of arr(d.edges,60)){
    const a=by.get(String(Array.isArray(e)?e[0]:e.from)),b=by.get(String(Array.isArray(e)?e[1]:e.to));if(!a||!b||a===b)continue;
    const p=at(a),q=at(b),down=b.row>a.row,up=b.row<a.row;
    const x1=down||up?p.x+W/2:p.x+(b.col>a.col?W:0),y1=down?p.y+H:up?p.y:p.y+H/2;
    const x2=down||up?q.x+W/2:q.x+(b.col>a.col?0:W),y2=down?q.y:up?q.y+H:q.y+H/2;
    const mid=down||up?'C'+x1+' '+(y1+y2)/2+' '+x2+' '+(y1+y2)/2:'C'+(x1+x2)/2+' '+y1+' '+(x1+x2)/2+' '+y2;
    svg.append(s('path',{d:'M'+x1+' '+y1+' '+mid+' '+x2+' '+y2,class:'vz-edge','marker-end':'url(#vzar)'}));
    const lab=Array.isArray(e)?e[2]:e.label;
    if(lab)svg.append(s('text',{x:(x1+x2)/2,y:(y1+y2)/2+(down||up?3:-6),class:'vz-lab','text-anchor':'middle'},txt(lab,down||up?22:9)));
  }
  for(const n of nodes){
    const p=at(n),lines=wrapWords(n.title,17);
    svg.append(s('rect',{x:p.x,y:p.y,width:W,height:H,rx:16,class:'vz-box'}));
    lines.forEach((l,i)=>svg.append(s('text',{x:p.x+W/2,y:p.y+H/2+4+(i-(lines.length-1)/2)*15,class:'vz-txt','text-anchor':'middle'},l)));
  }
  return svg;
}
const tree=(n,depth=0)=>h('div',{class:'vz-branch'},node('vz-node'+(depth?'':' root'),n.title,n.text,n.icon),
  depth<5&&arr(n.children,12).length?h('div',{class:'vz-kids'},arr(n.children,12).map(c=>tree(c,depth+1))):null);
const DRAW={
  flow:d=>h('div',{class:'vz-flow'},arr(d.steps).map(x=>node('vz-node',x.title,x.text,x.icon))),
  cycle:d=>h('div',{class:'vz-flow cycle'},arr(d.steps,12).map(x=>node('vz-node',x.title,x.text,x.icon))),
  timeline:d=>h('div',{class:'vz-time'},arr(d.events).map(x=>h('div',{class:'vz-ev'},h('em',null,txt(x.when,40)),node('vz-node',x.title,x.text,x.icon)))),
  tree:d=>tree(d.root||d),
  bars:d=>{const it=arr(d.items,20),max=Math.max(1e-9,...it.map(x=>Math.abs(+x.value||0)));
    return h('div',{class:'vz-bars'},it.map(x=>h('div',{class:'vz-bar'},h('span',null,txt(x.label,60)),h('b',null,txt(x.value,20)+(d.unit?' '+txt(d.unit,10):'')),h('i',null,h('u',{style:{width:Math.max(2,Math.abs(+x.value||0)/max*100)+'%'}})))))},
  compare:d=>h('div',{class:'vz-table'},h('table',null,h('tr',null,arr(d.columns,6).map(c=>h('th',null,txt(c,60)))),arr(d.rows).map(r=>h('tr',null,arr(r,6).map(c=>h('td',null,txt(c,120))))))),
  scheme
};
function vizCard(title,body){
  const card=h('div',{class:'lc-viz'},h('div',{class:'vz-head-bar'},O.icon('sparkles'),h('b',null,title||'Схема'),
    h('button',{class:'ibtn s','aria-label':'Открыть крупно',onclick:e=>{e.stopPropagation();const copy=card.querySelector('.vz-body').cloneNode(true);copy.classList.add('big');O.sheet(title||'Схема',copy,{})}},O.icon('maximize'))),
    h('div',{class:'vz-body'},body));
  return card;
}
O.chatViz=(kind,src)=>{
  if(kind==='svg'){
    const clean=DOMPurify.sanitize(src,{USE_PROFILES:{svg:true},FORBID_TAGS:['style','script','foreignObject','image','use','a','animate','set'],FORBID_ATTR:['href','xlink:href','style']});
    const box=h('div',{class:'vz-raw',html:clean});const svg=box.querySelector('svg');
    if(!svg||!svg.getAttribute('viewBox'))throw Error('svg');
    svg.removeAttribute('width');svg.removeAttribute('height');return vizCard('Рисунок',box);
  }
  const d=JSON.parse(src),draw=Object.prototype.hasOwnProperty.call(DRAW,d.type)?DRAW[d.type]:null;
  if(!draw)throw Error('type');
  return vizCard(txt(d.title,80),draw(d));
};

/* ---------- то, что появляется после вставки разметки ---------- */
O.chatPost=el=>{
  el.querySelectorAll('.lc-ic[data-ic]').forEach(x=>{if(!x.firstChild&&ICONS.includes(x.dataset.ic))x.append(O.icon(x.dataset.ic))});
  el.querySelectorAll('.lc-choices[data-c]').forEach(box=>{
    if(box.firstChild)return;
    for(const c of box.dataset.c.split('|').map(x=>x.trim()).filter(Boolean).slice(0,4))
      box.append(h('button',{class:'lc-choice',onclick:e=>{
        e.stopPropagation();
        const msg=box.closest('.msg');let n=msg&&msg.nextElementSibling;
        while(n&&!n.classList.contains('msg'))n=n.nextElementSibling;
        if(box.classList.contains('used')||(n&&n.classList.contains('user')))return O.toast(tr('Already answered','На этот вопрос уже ответили'));
        if(O.sendQuick&&O.sendQuick(c)!==false){box.classList.add('used');e.currentTarget.classList.add('on')}
      }},c));
  });
  el.querySelectorAll('pre > code.language-viz, pre > code.language-svg').forEach(code=>{
    try{code.parentElement.replaceWith(O.chatViz(code.className.includes('language-svg')?'svg':'viz',code.textContent))}catch(_){}   // не вышло — остаётся обычный блок кода
  });
};

/* ---------- реакции ---------- */
const QUICK=['👍','❤️','😂','😮','😢','🙏'];
const MORE=['🔥','🎉','👏','🤔','😍','😎','💯','✅','❌','👀','🤝','🥲'];
const LIRY=['happy','laughing','in-love','thumbs-up','clapping','thinking','surprised','crying','angry','facepalm','celebration','thank-you'];
const mine=()=>O.store.get('react.'+S.sid,{})||{};
const reactEl=v=>v.startsWith('e:')?h('img',{src:'emoji/'+v.slice(2)+'.webp',alt:O.EMO[v.slice(2)]||''}):document.createTextNode(v);
const REACT_RE=/\[react\s*:\s*([^\]\n]{1,16})\]/i;
function liryReaction(mid){
  const list=O.visibleMsgs(S.sid),i=list.findIndex(m=>m.info.id===mid);
  for(let k=i+1;i>=0&&k<list.length&&list[k].info.role!=='user';k++)
    for(const p of list[k].parts){const m=p.type==='text'&&!p.synthetic&&REACT_RE.exec(p.text||'');
      if(m){const v=m[1].trim();if(v.length<=8||/^e:[a-z-]+$/.test(v))return v}}
  return '';
}
O.reactPaint=(el,m)=>{
  const user=m.info.role==='user';
  const v=mine()[m.info.id]||(user?liryReaction(m.info.id):'');
  let chip=el.querySelector(':scope > .m-react');
  if(v){
    if(!chip){chip=h('div',{class:'m-react'});el.insertBefore(chip,el.lastChild)}
    if(chip.dataset.v!==v){chip.dataset.v=v;chip.textContent='';chip.append(reactEl(v))}
  }else if(chip)chip.remove();
  if(!user){                                        // реакция Лири живёт в её ответе, а показывается на сообщении пользователя
    let prev=el.previousElementSibling;
    while(prev&&!prev.classList.contains('user'))prev=prev.previousElementSibling;
    if(prev){const um=O.visibleMsgs(S.sid).find(x=>x.info.id===prev.dataset.id);if(um)O.reactPaint(prev,um)}
  }
};
let queued=[];
function react(el,m,v,text){
  const all=mine();
  if(all[m.info.id]===v)delete all[m.info.id];
  else{all[m.info.id]=v;if(m.info.role==='assistant')queued.push({sid:S.sid,v:v.startsWith('e:')?(O.EMO[v.slice(2)]||v):v,q:text.replace(/\s+/g,' ').slice(0,80)})}
  O.store.set('react.'+S.sid,all);O.reactPaint(el,m);O.haptic&&O.haptic();
}

/* ---------- режимы и добавка к системной подсказке ---------- */
const modes=()=>({school:!!O.store.get('modeSchool',false),viz:!!O.store.get('modeViz',false)});
O.chatModes=modes;
O.setChatMode=(k,v)=>{O.store.set(k==='school'?'modeSchool':'modeViz',!!v);paintBar()};
O.chatSystem=()=>{
  const out=[],m=modes();
  if(m.school)out.push('School mode is on: teach like a patient tutor. Explain step by step in simple words with one example, show structure with a ```viz block when it helps, and finish with one short check question followed by [choices: …] with 2-4 answers.');
  if(m.viz)out.push('Visualization mode is on: whenever the topic has structure, a process, a comparison or numbers, include a ```viz block (or a ```svg drawing with a viewBox) that shows it, plus a short text.');
  const q=queued.filter(x=>x.sid===S.sid);queued=queued.filter(x=>x.sid!==S.sid);
  if(q.length)out.push('Since your last reply the user reacted to your messages: '+q.map(x=>x.v+' to "'+x.q+'"').join('; ')+'. Take it into account; mention it only if it feels natural.');
  return out.join(' ');
};

/* ---------- панель над полем ввода: цитата и включённые режимы ---------- */
let quote='',bar=null;
function paintBar(){
  const comp=document.getElementById('composer');if(!comp)return;
  if(!bar||!bar.isConnected){bar=h('div',{class:'x-bar'});comp.prepend(bar)}
  bar.textContent='';
  const chip=(icon,label,off,cls)=>h('div',{class:'x-chip '+(cls||'')},O.icon(icon),h('span',null,label),h('button',{'aria-label':'Убрать',onclick:off},O.icon('x')));
  if(quote)bar.append(chip('undo',quote,()=>{quote='';paintBar()},'quote'));
  const m=modes();
  if(m.school)bar.append(chip('bulb',tr('School','Школа'),()=>O.setChatMode('school',false)));
  if(m.viz)bar.append(chip('sparkles',tr('Visuals','Визуализация'),()=>O.setChatMode('viz',false)));
  bar.classList.toggle('hide',!bar.firstChild);
}
O.chatBar=paintBar;
O.setQuote=t=>{quote=String(t||'').replace(/\s+/g,' ').trim().slice(0,140);paintBar();const ta=document.querySelector('#composer textarea');if(ta&&quote)ta.focus()};
O.takeQuote=text=>{if(!quote)return text;const q=quote;quote='';paintBar();return'> '+q+'\n\n'+text};

// цитата в своём сообщении показывается отдельным блоком
const userText=O.renderUserText;
O.renderUserText=(el,text)=>{
  const m=/^> ([^\n]*)\n\n([\s\S]*)$/.exec(text||'');
  if(!m)return userText(el,text);
  const body=h('div');userText(body,m[2]);
  el.textContent='';el.append(h('div',{class:'reply-quote'},m[1]),body);
};

/* ---------- озвучить сообщение ---------- */
let reading=null;
function stopRead(){reading=null;try{window.OC&&OC.ttsStop&&OC.ttsStop()}catch(_){}try{window.speechSynthesis&&speechSynthesis.cancel()}catch(_){}}
function readAloud(text){
  stopRead();
  const clean=O.voiceText?O.voiceText.speechText(text):text;
  const parts=(clean.match(/[^.!?…\n]+[.!?…]*/g)||[]).map(x=>x.trim()).filter(Boolean);
  if(!parts.length)return O.toast(tr('Nothing to read','Здесь нечего читать вслух'));
  const job=reading={},speed=Number(O.store.get('voiceSpeed',1))||1;
  O.toast(tr('Reading aloud… tap the message to stop','Читаю вслух. Остановить — в меню сообщения'),2500);
  if(window.OC&&OC.ttsSpeak){
    try{OC.ttsPrepare&&OC.ttsPrepare()}catch(_){}
    let tries=0;
    const push=i=>{
      if(reading!==job||i>=parts.length)return;
      if(OC.ttsSpeak(parts[i],speed)===-1){if(++tries<40)setTimeout(()=>push(i),500);else O.toast(tr('Voice is not ready','Голос ещё не загрузился'));return}
      push(i+1);
    };
    push(0);
  }else if(window.speechSynthesis)parts.forEach(p=>{const u=new SpeechSynthesisUtterance(p);u.lang='ru-RU';speechSynthesis.speak(u)});
}

/* ---------- избранное ---------- */
const favs=()=>O.store.get('fav',[])||[];
const isFav=mid=>favs().some(f=>f.mid===mid);
function toggleFav(m,text){
  let list=favs();
  if(isFav(m.info.id)){list=list.filter(f=>f.mid!==m.info.id);O.toast(tr('Removed','Убрано из избранного'))}
  else{const ses=S.sessions.find(x=>x.id===S.sid);list.unshift({sid:S.sid,mid:m.info.id,title:(ses&&ses.title)||'',role:m.info.role,text:text.slice(0,4000),at:Date.now()});O.toast(tr('Saved','Добавлено в избранное'))}
  O.store.set('fav',list.slice(0,200));
}
O.openFavorites=()=>{
  const box=h('div',{class:'fav-list'});
  const sh=O.sheet(tr('Favorites','Избранное'),box,{});
  const draw=()=>{
    box.textContent='';const list=favs();
    if(!list.length)return box.append(h('p',{class:'mut fav-empty'},tr('Tap a message and choose “Save”.','Нажмите на сообщение и выберите «В избранное».')));
    for(const f of list)box.append(h('div',{class:'fav-card'},
      h('div',{class:'fav-head'},h('b',null,f.role==='user'?tr('You','Вы'):'Лири'),h('span',null,(f.title?f.title+' · ':'')+new Date(f.at).toLocaleDateString('ru-RU',{day:'numeric',month:'short'}))),
      h('div',{class:'fav-text'},f.text),
      h('div',{class:'fav-acts'},
        h('button',{class:'btn sm',onclick:()=>O.native.copy(f.text)},O.icon('copy'),tr('Copy','Копировать')),
        S.sessions.some(x=>x.id===f.sid)?h('button',{class:'btn sm',onclick:()=>{sh.close();O.openSession(f.sid)}},O.icon('chat'),tr('Open chat','К чату')):null,
        h('button',{class:'btn sm',onclick:()=>{O.store.set('fav',favs().filter(x=>x.mid!==f.mid));draw()}},O.icon('trash')))));
  };
  draw();
};

/* ---------- меню сообщения: реакции сверху, действия снизу ---------- */
let menu=null;
function closeMenu(){if(!menu)return false;menu.remove();menu=null;return true}
const back=O.back;O.back=()=>closeMenu()||(back?back():false);
O.on&&O.on('open',closeMenu);
// текст без служебных тегов и разметки — для копирования, цитаты и озвучки
const plain=t=>String(t||'')
  .replace(/```(viz|svg)[\s\S]*?(```|$)/g,'[схема]')
  .replace(/\[(?:react|icon|choices|sticker|стикер|e|эмодзи)\s*:[^\]\n]*\]/gi,'')
  .replace(/\*\*|__/g,'').replace(/^#{1,6}\s+/gm,'')
  .replace(/\n{3,}/g,'\n\n').trim();
O.msgMenu=(el,m,a)=>{
  closeMenu();
  const user=m.info.role==='user',text=plain(a.text);
  const rect=(el.querySelector('.m-body')||el).getBoundingClientRect();
  const item=(icon,label,fn,danger)=>h('button',{class:'mm-it'+(danger?' danger':''),onclick:e=>{e.stopPropagation();closeMenu();fn()}},h('span',null,label),O.icon(icon));
  const rbtn=v=>h('button',{class:'mm-r'+(mine()[m.info.id]===v?' on':''),onclick:e=>{e.stopPropagation();closeMenu();react(el,m,v,text)}},reactEl(v));
  const more=h('div',{class:'mm-more hide'},MORE.map(rbtn),LIRY.map(k=>rbtn('e:'+k)));
  const bar=h('div',{class:'mm-react'},QUICK.map(rbtn),h('button',{class:'mm-r plus','aria-label':'Ещё реакции',onclick:e=>{e.stopPropagation();more.classList.toggle('hide');place()}},O.icon('plus')));
  const extra=h('div',{class:'mm-extra hide'},
    a.retry?item(user?'edit':'refresh',user?tr('Edit and resend','Изменить и отправить'):tr('Ask again','Повторить запрос'),a.retry):null,
    a.revert?item('undo',tr('Undo from here','Отменить отсюда'),a.revert,true):null,
    a.fork?item('branch',tr('Branch from here','Новая ветка отсюда'),a.fork):null,
    a.exportMd?item('doc',tr('Export chat','Экспорт чата'),a.exportMd):null);
  const card=h('div',{class:'mm-card'},
    item('undo',tr('Reply','Ответить'),()=>O.setQuote(text)),
    item('copy',tr('Copy','Копировать'),()=>O.native.copy(text)),
    item('edit',tr('Select text','Выделить'),()=>O.sheet(tr('Select text','Выделить текст'),h('div',{class:'mm-select'},text),{})),
    item('share',tr('Share','Поделиться'),()=>O.native.share(text)),
    reading?item('stop',tr('Stop reading','Остановить озвучку'),stopRead):item('wave',tr('Read aloud','Озвучить'),()=>readAloud(text)),
    item('check',isFav(m.info.id)?tr('Remove from saved','Убрать из избранного'):tr('Save','В избранное'),()=>toggleFav(m,text)),
    h('button',{class:'mm-it',onclick:e=>{e.stopPropagation();extra.classList.toggle('hide');place()}},h('span',null,tr('More','Ещё')),O.icon('chevD')),
    extra,
    a.info?h('div',{class:'mm-info'},a.info):null);
  const peek=h('div',{class:'mm-msg'+(user?' user':'')},text.slice(0,400)||tr('Attachment','Вложение'));
  const col=h('div',{class:'mm-col'+(user?' right':'')},bar,more,peek,card);
  menu=h('div',{class:'mm',onclick:e=>{if(e.target===menu||e.target===col)closeMenu()}},col);
  document.body.append(menu);
  function place(){
    const vh=window.innerHeight,h0=col.offsetHeight,top=Math.max(12,Math.min(rect.top-bar.offsetHeight-10,vh-h0-12));
    col.style.top=top+'px';
  }
  place();
};
})();

/* ---------- черновик: у каждого чата свой недописанный текст ---------- */
(()=>{
const O=window.OCM,S=O.S,key=()=>'draft.'+(S.sid||'new');
const box=()=>document.querySelector('#composer textarea');
let last=key();
document.addEventListener('input',e=>{if(e.target.matches&&e.target.matches('#composer textarea')){last=key();O.store.set(last,e.target.value.slice(0,4000))}});
O.bus.on('send',()=>{O.store.set(key(),'');O.store.set(last,'')});
O.bus.on('open',()=>{
  const ta=box(),k=key();if(!ta||k===last){last=k;return}
  const mine=O.store.get(k,'')||'',other=ta.value&&ta.value===O.store.get(last,'');
  last=k;
  if(other||(!ta.value&&mine)){ta.value=mine;ta.dispatchEvent(new Event('input',{bubbles:true}))}
});
})();
