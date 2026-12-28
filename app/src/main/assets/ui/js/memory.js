(function(){
const O=window.OCM,h=O.h,DIR='/root/memory',INLINE_LIMIT=24000,MAP_LIMIT=12000;
const escName=s=>String(s||'').toLowerCase().replace(/[^a-z0-9а-яё._-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,80)||'notes';
const read=path=>{const r=O.native.readText(path);return r&&r.ok?String(r.text||''):''};
const write=(path,text)=>{const r=O.native.writeText(path,text);if(!r||!r.ok)throw new Error(r&&r.err||'Не удалось сохранить память')};
function shelves(){const r=O.native.ls(DIR);return r&&r.ok?(r.items||[]).filter(x=>!x.dir&&/\.md$/i.test(x.name)&&x.name!=='MEMORY.md').map(x=>x.name).sort() : []}
function ensure(){O.native.fs('mkdir',DIR);if(!read(DIR+'/MEMORY.md'))write(DIR+'/MEMORY.md','# Memory index\n\nNothing saved yet.\n')}
function syncIndex(){ensure();const old=read(DIR+'/MEMORY.md'),lines=shelves().map(n=>{const t=read(DIR+'/'+n),d=t.split('\n').find(x=>x.trim()&&!x.trim().startsWith('#')&&!x.trim().startsWith('-'))||'';return'- ['+n.replace(/\.md$/,'').replace(/[-_]/g,' ')+']('+n+') — '+d.trim().slice(0,120)});const next='# Memory index\n\n'+(lines.join('\n')||'Nothing saved yet.')+'\n';if(old!==next)write(DIR+'/MEMORY.md',next)}
function snapshot(){const fs=shelves(),idx=read(DIR+'/MEMORY.md');let total=0;for(const n of fs)total+=read(DIR+'/'+n).length;let out='## What you remember\n\n### MEMORY.md\n'+(idx.trim()||'(empty)')+'\n';if(total<=INLINE_LIMIT){for(const n of fs){const t=read(DIR+'/'+n).trim();if(t)out+='\n### '+n+'\n'+t+'\n'}}else{out+='\nMemory is large. Open only relevant shelves from '+DIR+'.\n';for(const n of fs){const t=read(DIR+'/'+n).trim(),lines=t.split('\n'),desc=lines.find(x=>x.trim()&&!x.trim().startsWith('#')&&!x.trim().startsWith('-'))||'notes',facts=lines.filter(x=>x.trim().startsWith('- ')).length;out+='\n- '+n+': '+desc.slice(0,120)+' ('+facts+' facts)'}}return out}
function prompt(){const fs=shelves(),size=fs.reduce((n,f)=>n+read(DIR+'/'+f).length,0),mode=O.store.get('memoryMode','ask'),saving=mode==='auto'?'Notice lasting non-sensitive facts about the user and save them automatically.':mode==='off'?'Save nothing unless the user explicitly asks you to remember it.':'When a lasting non-sensitive fact is mentioned without an explicit save request, ask the user before saving; if they explicitly ask, save it immediately.',guide='Persistent memory: markdown shelves in /root/memory. Read the supplied “What you remember” first; open a shelf only when needed. '+saving+' Never save one-off or sensitive details. Keep each fact as a concise bullet, avoid duplicates, and maintain MEMORY.md.';if(size<=MAP_LIMIT)return guide+'\n\n'+snapshot();return guide+'\n\n'+snapshot()+'\n\nMemory map: for other topics inspect the relevant shelf(s).'}
O.memoryPrompt=()=>{try{ensure();return O.store.get('memoryEnabled',true)?prompt():'Persistent memory is disabled. Do not read or save memory.'}catch(e){console.warn('memory',e);return ''}};
O.openMemory=()=>{
  try{ensure()}catch(e){return O.toast(e.message)}
  const shelfTitle=n=>n.replace(/\.md$/i,'').replace(/[-_]/g,' ');
  const factsOf=n=>read(DIR+'/'+n).split('\n').map(x=>x.trim()).filter(x=>/^[-*]\s+/.test(x)).map(x=>x.replace(/^[-*]\s+/,''));
  const search=h('input',{type:'search',class:'field',placeholder:'Поиск по полкам и фактам','aria-label':'Поиск по памяти'});
  const list=h('div',{class:'memory-list'});
  const body=h('div',{class:'mem-screen'}),map=h('div',{class:'mem-map'}),graph=h('div',{class:'mem-graph'}),count=h('div',{class:'mem-count'});
  const hiddenImport=h('input',{type:'file',accept:'.md,.json,text/*',style:{display:'none'}});
  const openEditor=(n)=>{
    const old=n?read(DIR+'/'+n):'',name=h('input',{class:'field mem-name',placeholder:'Тема (например about-me)'}),text=h('textarea',{class:'field mem-text',rows:12,placeholder:'Одна мысль на строку'});
    name.value=n?n.replace(/\.md$/i,''):'';text.value=old;
    const sh=O.sheet(n?'Полка памяти':'Новая полка',h('div',null,
      h('label',null,'Тема'),name,h('label',null,'Мысли'),text,
      h('div',{style:{display:'flex',gap:'8px',marginTop:'12px'}},n?h('button',{class:'btn dng',onclick:()=>{const r=O.native.fs('delete',DIR+'/'+n);if(r&&r.ok===false)return O.toast(r.err||'Не удалось удалить');syncIndex();try{sh.close()}catch(e){};O.openMemory();O.toast('Полка удалена')}},'Удалить'):null,
        h('button',{class:'btn pri grow',onclick:()=>{try{if(!name.value.trim())return O.toast('Укажи тему полки');const target=escName(name.value)+'.md',lines=text.value.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>/^[-*]\s+/.test(x)?x.replace(/^[-*]\s+/,'- '):'- '+x);if(!lines.length)return O.toast('Добавь хотя бы одну мысль');write(DIR+'/'+target,'# '+name.value.trim()+'\n\n'+lines.join('\n')+'\n');if(n&&n!==target){try{O.native.fs('delete',DIR+'/'+n)}catch(e){}}syncIndex();sh.close();O.openMemory();O.toast('Память сохранена')}catch(e){O.toast(e.message)}}},'Сохранить полку'))),{full:true});
  };
  hiddenImport.onchange=()=>{
    const f=hiddenImport.files&&hiddenImport.files[0];hiddenImport.value='';if(!f)return;
    const r=new FileReader();r.onload=()=>{try{let imported=0,raw=String(r.result||'').trim();if(/\.json$/i.test(f.name)||raw.startsWith('{')||raw.startsWith('[')){let data=JSON.parse(raw);const list=Array.isArray(data)?data:(data.shelves&&Array.isArray(data.shelves)?data.shelves:Object.keys(data).map(k=>({name:k,content:typeof data[k]==='string'?data[k]:''})));list.forEach(x=>{const n=escName(String(x.name||f.name).replace(/\.md$/i,''))+'.md';let text=Array.isArray(x.facts)?x.facts.map(v=>'- '+v).join('\n'):String(x.content||x.text||'');if(!/^#/m.test(text))text='# '+String(x.name||n)+'\n\n'+text;write(DIR+'/'+n,text.trimEnd()+'\n');imported++})}else{const sections={};let key='Импорт';raw.split(/\r?\n/).forEach(line=>{const mm=/^#{1,2}\s+(.+)$/.exec(line);if(mm){key=mm[1].trim();sections[key]=sections[key]||[]}else if(line.trim()&&!/^#\s+Memory index/i.test(line)){sections[key]=sections[key]||[];sections[key].push(line.trim().startsWith('-')?line.trim():'- '+line.trim())}});Object.keys(sections).forEach(k=>{if(!sections[k].length)return;const n=escName(k)+'.md';write(DIR+'/'+n,'# '+k+'\n\n'+sections[k].join('\n')+'\n');imported++})}syncIndex();O.openMemory();O.toast(imported?'Импортировано полок: '+imported:'В файле не найдено заметок')}catch(e){O.toast('Не удалось импортировать: '+e.message,3500)}};r.readAsText(f);
  };
  const exportMem=()=>{try{const data=JSON.stringify({shelves:shelves().map(n=>({name:n.replace(/\.md$/i,''),content:read(DIR+'/'+n)}))},null,2);if(O.native&&O.native.share)O.native.share(data);else O.native.copy(data)}catch(e){O.toast(e.message)}};
  const more=()=>{
    const on=O.store.get('memoryEnabled',true),modes=['ask','auto','off'],labels={ask:'Спрашивать',auto:'Автоматически',off:'Только по просьбе'};
    const modeBox=h('div',{class:'mem-modes'}),drawModes=()=>{modeBox.textContent='';modes.forEach(m=>modeBox.append(h('button',{class:'btn '+(O.store.get('memoryMode','ask')===m?'pri':''),onclick:()=>{O.store.set('memoryMode',m);drawModes()}},labels[m])))};drawModes();
    const sh=O.sheet('Память и настройки',h('div',null,
      O.toggleRow('memory','Помнить между чатами','Добавлять сохранённые полки в контекст',on,v=>O.store.set('memoryEnabled',v)),
      h('div',{class:'settings-section-title'},'Когда сохранять'),modeBox,
      h('div',{class:'note'},'Память хранится локально в /root/memory. Полки и факты можно импортировать и экспортировать сверху экрана.')) ,{hud:true});
    body._settings=sh;
  };
  const actions=h('span',{style:{display:'flex'}},
    h('button',{class:'ibtn',title:'Импорт',onclick:()=>hiddenImport.click()},O.icon('download')),
    h('button',{class:'ibtn',title:'Экспорт',onclick:exportMem},O.icon('share')),
    h('button',{class:'ibtn',title:'Новая полка',onclick:()=>openEditor(null)},O.icon('plus')));
  const draw=()=>{
    const fs=shelves(),cache=new Map(fs.map(n=>[n,factsOf(n)]));
    const total=fs.reduce((sum,n)=>sum+cache.get(n).length,0);
    const visible=fs.slice(0,6);
    graph.replaceChildren();
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','mem-edges');svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('aria-hidden','true');
    const card=(n,i)=>{
      const facts=cache.get(n),a=i/visible.length*Math.PI*2-Math.PI/2,x=50+Math.cos(a)*34,y=50+Math.sin(a)*34;
      const line=document.createElementNS('http://www.w3.org/2000/svg','line');line.setAttribute('x1','50');line.setAttribute('y1','50');line.setAttribute('x2',String(x));line.setAttribute('y2',String(y));svg.append(line);
      const node=h('button',{class:'mem-node',title:shelfTitle(n),style:{left:x+'%',top:y+'%'},onclick:()=>openEditor(n)},
        h('span',{class:'mem-ring'},h('b',null,String(facts.length))),h('em',{class:'mem-node-name'},shelfTitle(n)));
      return node;
    };
    const pluralFacts=n=>n%10===1&&n%100!==11?'факт':(n%10>=2&&n%10<=4&&!(n%100>=10&&n%100<=20)?'факта':'фактов');
    visible.forEach((n,i)=>graph.append(card(n,i)));
    graph.prepend(svg,h('div',{class:'mem-you'},h('span',null,'Я'),h('small',null,total+' '+pluralFacts(total))));
    count.textContent='Полки · '+fs.length;
    search.hidden=!fs.length;
    const filter=()=>{
      const q=search.value.trim().toLowerCase();list.replaceChildren();
      map.hidden=!!q||!fs.length;
      for(const n of fs){
        const facts=cache.get(n),title=shelfTitle(n),hit=q&&facts.find(f=>f.toLowerCase().includes(q));
        if(q&&!hit&&!title.toLowerCase().includes(q))continue;
        list.append(h('button',{class:'memory-item',onclick:()=>openEditor(n)},
          h('strong',null,String(facts.length)),h('span',null,h('b',null,title),h('small',null,hit||facts[0]||'Нет фактов')),O.icon('chevR')));
      }
      count.textContent=q?'Найдено полок: '+list.childElementCount:'Полки · '+fs.length;
      if(!fs.length)list.append(h('div',{class:'note'},'Собери факты по темам, например «Обо мне» или «Проекты». Здесь появится карта памяти.'),h('button',{class:'btn pri',onclick:()=>openEditor(null)},'Создать первую полку'));
      else if(!list.childElementCount)list.append(h('div',{class:'note'},'Ничего не найдено. Измени запрос.'));
    };
    search.oninput=filter;filter();
  };
  map.append(graph);body.append(search,map,h('div',{class:'mem-bottom'},count,h('button',{class:'btn sm',onclick:more},'Настройки')),list);
  draw();
  const s=O.sheet('Память',h('div',{class:'mem-wrap'},body,hiddenImport),{full:true,actions});
};
})();
