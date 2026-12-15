(function(){
'use strict';
const O=window.OCM, h=O.h;
function expectations(name,nodes,edges){
  return {name,steps:nodes.map(({id,text,expected,parent})=>({id,text,expected,parent})),connections:edges.map(({from,to,label})=>({from,to,label}))};
}
const id=()=>O.mid().slice(4), copy=x=>JSON.parse(JSON.stringify(x));
const row=(...items)=>h('div',{class:'graph-tools'},...items);
const btn=(label,action)=>h('button',{class:'btn',onclick:async e=>{
  const b=e.currentTarget;b.disabled=true;
  try{await action()}catch(err){O.toast(err.message||String(err),4000,'error')}finally{b.disabled=false}
}},label);
const field=(value,placeholder)=>h('input',{class:'graph-field',value,placeholder,'aria-label':placeholder});
const select=items=>h('select',{class:'graph-field'},items.map(x=>h('option',{value:x},x)));
function dialog(title,body){return O.sheet(title,body)}
function subset(data,starts,branch){
  const ids=new Set(starts),queue=[...ids];
  while(queue.length){const from=queue.pop();for(const n of data.nodes){
    if(ids.has(n.id))continue;
    if(n.parent===from||(branch&&data.edges.some(e=>e.from===from&&e.to===n.id))){ids.add(n.id);queue.push(n.id)}
  }}return ids;
}
function layout(nodes){nodes.forEach((n,i)=>{n.x=20+(i%3)*220;n.y=20+Math.floor(i/3)*320})}
const draftGuide='Чтобы показать готовый редактируемый граф, вызови question с одним вопросом: header="OCM Graph", question=название схемы, options=[{label:"Готовая схема",description:JSON-строка объекта {nodes:[{id,text,expected}],edges:[{from,to,label}]}}]. id — уникальные строки; from и to ссылаются на них. Дождись исправленной схемы и обработай её в контексте запроса.';
O.graphDraftGuide=draftGuide;
function draftData(raw){
  const draft=JSON.parse(raw), ids=new Map();
  if(!Array.isArray(draft.nodes)||!draft.nodes.length||!Array.isArray(draft.edges))throw Error('В схеме нужны блоки и список связей');
  const nodes=draft.nodes.map(n=>{
    if(!n||typeof n.id!=='string'||!n.id||ids.has(n.id)||typeof n.text!=='string'||!n.text.trim())throw Error('Некорректный блок');
    const key=id();ids.set(n.id,key);
    return {id:key,text:n.text,expected:typeof n.expected==='string'?n.expected:''};
  });
  const edges=draft.edges.map(e=>{
    if(!e||!ids.has(e.from)||!ids.has(e.to))throw Error('Связь с неизвестным блоком');
    return {from:ids.get(e.from),to:ids.get(e.to),label:typeof e.label==='string'?e.label:''};
  });
  layout(nodes);return {nodes,edges};
}
O.generateProjectGraph=async()=>{
  const sid=O.S.sid||(await O.newSession()).id,dir=O.sessionDir(sid);
  await O.api('POST','/session/'+sid+'/prompt_async',{
    messageID:O.mid(),agent:'build',model:O.S.model||undefined,
    parts:[{type:'text',synthetic:true,text:'Создай граф текущего проекта. Изучи структуру и релевантные исходники доступными инструментами чтения. Учитывай текущий разговор. Покажи главные сценарии и связи, которые подтверждаются кодом. На этапе создания схемы не изменяй проект. '+draftGuide}]
  },{dir,timeout:60000});
  O.startLiveSync(sid);O.toast('Агент готовит граф проекта');
};
function svg(tag,props){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(props))el.setAttribute(k,v);return el}
function report(messages,mid){
  const text=messages.filter(x=>x.info?.parentID===mid).flatMap(x=>x.parts||[]).filter(p=>p.type==='text').map(p=>p.text).join('\n');
  const match=text.match(/```graph-report\s*([\s\S]*?)```/);if(!match)return null;
  try{return JSON.parse(match[1])}catch{return null}
}
O.openGraphs=request=>{
  const dir=O.S.dir,key='ocm.graphs.1:'+dir;
  let graphs;try{graphs=JSON.parse(localStorage.getItem(key)||'[]')}catch{O.toast('Не удалось прочитать графы');return}
  const list=h('div');const library=O.sheet('Графы',list,{full:true});
  const saveDeb=O.debounce(()=>{try{localStorage.setItem(key,JSON.stringify(graphs))}catch{O.toast('Не удалось сохранить граф. Проверьте свободное место.')}},400);
  const save=()=>saveDeb();
  function newGraph(name,data){return {id:id(),name,data,snapshots:[],runs:[]}}
  function refresh(){list.replaceChildren(row(btn('Создать новый',create)),...graphs.map(g=>row(btn(g.name,()=>edit(g)))))}
  function create(){
    const name=field('','Название графа'),idea=h('textarea',{class:'graph-field',placeholder:'Что должно происходить?'}),mode=select(['Пустой холст','Один вариант по описанию','Два варианта по описанию']);
    const body=h('div',null,name,mode,idea);const d=dialog('Новый граф',body);
    body.append(btn('Создать',async()=>{
      if(!name.value.trim())throw Error('Введите название графа');
      const count=mode.selectedIndex;if(count&&!idea.value.trim())throw Error('Опишите задумку');
      let variants=[{nodes:[],edges:[]}];
      if(count){
        const session=await O.api('POST','/session',{title:'Эскиз · '+name.value},{dir});
        const prompt=`Предложи ${count} вариантов сценария словами пользователя. Только JSON-массив вариантов, каждый {nodes:[{id,text,expected}],edges:[{from,to,label}]}. Не меняй файлы.`;
        const reply=await O.api('POST','/session/'+session.id+'/message',{agent:'plan',model:O.S.model||undefined,system:prompt,parts:[{type:'text',text:idea.value}]},{dir,timeout:240000});
        const raw=reply.parts.filter(p=>p.type==='text').map(p=>p.text).join('').trim().replace(/^```(?:json)?\s*|\s*```$/g,'');
        variants=JSON.parse(raw);if(!Array.isArray(variants)||variants.length!==count)throw Error('Агент вернул неверное число вариантов');
        variants=variants.map(v=>{const seen=new Set();const nodes=v.nodes.map(n=>{
          if(typeof n.id!=='string'||!n.id||seen.has(n.id))throw Error('Некорректные идентификаторы нод');seen.add(n.id);
          return {id:n.id,text:String(n.text||''),expected:String(n.expected||'')};});
          const edges=v.edges.map(e=>{if(!seen.has(e.from)||!seen.has(e.to))throw Error('Неизвестная нода в связи');return {from:e.from,to:e.to,label:String(e.label||'')}});layout(nodes);return {nodes,edges}});
      }
      if(d._closed)return;
      const added=variants.map((v,i)=>newGraph(name.value.trim()+(count===2?' · '+(i+1):''),v));graphs.push(...added);save();d.close();refresh();if(added.length===1)edit(added[0]);
    }));
  }
  function edit(g){
    // Old graphs and restored snapshots may still carry manual classifications.
    function neutralize(){for(const n of g.data.nodes)delete n.type;for(const e of g.data.edges)delete e.type}
    const undo=[],selected=new Set();let parent=null,focus=null,scope='Весь граф';
    const body=h('div'),toolbar=row(),view=h('div',{class:'graph-view'}),board=h('div',{class:'graph-board'}),feed=h('div');
    const stage=h('div',{class:'graph-stage'},board), percent=h('output',{'aria-label':'Масштаб'});
    let zoom=1,pinch=null;
    function resizeStage(){
      board.style.transform=`scale(${zoom})`;
      stage.style.width=Math.ceil(board.offsetWidth*zoom)+'px';
      stage.style.height=Math.ceil(board.offsetHeight*zoom)+'px';
      percent.textContent=Math.round(zoom*100)+'%';
    }
    function center(){return {x:view.clientWidth/2,y:view.clientHeight/2}}
    function world(p){return {x:(view.scrollLeft+p.x)/zoom,y:(view.scrollTop+p.y)/zoom}}
    function scaleAt(next,p=center(),anchor=world(p)){
      zoom=Math.max(0.001,Math.min(4,next));resizeStage();
      view.scrollTo(anchor.x*zoom-p.x,anchor.y*zoom-p.y);
    }
    function fit(){
      const cards=[...board.querySelectorAll('.graph-card')];
      if(!cards.length){scaleAt(1);return}
      const left=Math.min(...cards.map(c=>c.offsetLeft)),top=Math.min(...cards.map(c=>c.offsetTop));
      const right=Math.max(...cards.map(c=>c.offsetLeft+c.offsetWidth)),bottom=Math.max(...cards.map(c=>c.offsetTop+c.offsetHeight));
      scaleAt(Math.min(1,view.clientWidth/(right-left+32),view.clientHeight/(bottom-top+32)),center(),{x:(left+right)/2,y:(top+bottom)/2});
    }
    function gesture(touches){const [a,b]=touches,r=view.getBoundingClientRect();return {p:{x:(a.clientX+b.clientX)/2-r.left,y:(a.clientY+b.clientY)/2-r.top},span:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))}}
    view.addEventListener('touchstart',e=>{if(e.touches.length===2){e.preventDefault();const {p,span}=gesture(e.touches);pinch={anchor:world(p),span,zoom}}},{passive:false});
    view.addEventListener('touchmove',e=>{if(pinch&&e.touches.length===2){e.preventDefault();const {p,span}=gesture(e.touches);scaleAt(pinch.zoom*span/pinch.span,p,pinch.anchor)}},{passive:false});
    for(const event of ['touchend','touchcancel'])view.addEventListener(event,e=>{if(!e.touches.length)pinch=null});
    const zoomBar=row(btn('−',()=>scaleAt(zoom/1.25)),percent,btn('+',()=>scaleAt(zoom*1.25)),btn('Вся схема',fit));
    zoomBar.classList.add('graph-zoom');view.append(stage);body.append(toolbar,zoomBar,view,feed);
    const editor=O.sheet(g.name,body,{full:true});
    view.tabIndex=0;
    view.setAttribute('aria-label','Холст графа. Стрелки — перемещение, плюс и минус — масштаб, 0 — вся схема.');
    zoomBar.title='Ctrl + колесо — масштаб. Средняя кнопка мыши — перетаскивание.';
    view.addEventListener('keydown',event=>{
      if(event.target!==view||event.ctrlKey||event.altKey||event.metaKey)return;
      const step=event.shiftKey?200:50;
      const directions={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};
      if(directions[event.key])view.scrollBy(...directions[event.key]);
      else if(event.key==='+'||event.key==='=')scaleAt(zoom*1.25);
      else if(event.key==='-')scaleAt(zoom/1.25);
      else if(event.key==='0')fit();
      else return;
      event.preventDefault();event.stopPropagation();
    });
    view.addEventListener('wheel',event=>{
      if(!event.ctrlKey||!event.deltaY)return;
      event.preventDefault();const rect=view.getBoundingClientRect();
      scaleAt(zoom*(event.deltaY<0?1.12:1/1.12),{x:event.clientX-rect.left,y:event.clientY-rect.top});
    },{passive:false});
    let drag=null;
    view.addEventListener('pointerdown',event=>{
      if(event.pointerType!=='mouse')return;
      const blank=event.target===board||event.target===stage||event.target===view;
      if(event.button!==1&&!(event.button===0&&blank))return;
      event.preventDefault();event.stopPropagation();view.focus({preventScroll:true});
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:view.scrollLeft,top:view.scrollTop};
      view.setPointerCapture(event.pointerId);
    },true);
    view.addEventListener('pointermove',event=>{
      if(drag?.id===event.pointerId)view.scrollTo(drag.left+drag.x-event.clientX,drag.top+drag.y-event.clientY);
    });
    view.addEventListener('lostpointercapture',event=>{if(drag?.id===event.pointerId)drag=null});
    const current=()=>g.data.nodes.filter(n=>(n.parent||null)===parent);
    function remember(){undo.push(copy(g.data));if(undo.length>40)undo.shift()}
    function mutate(fn){remember();fn();save();draw()}
    function node(text=''){return {id:id(),text,expected:'',parent,x:view.scrollLeft/zoom+20,y:view.scrollTop/zoom+20}}
    function choose(title,items,fn){const el=h('div');const d=dialog(title,el);for(const item of items)el.append(row(btn(item,()=>{d.close();return fn(item)})))}
    function history(){const el=h('div'),d=dialog('История графа',el),name=field('','Имя снимка');
      el.append(name,btn('Сохранить снимок',()=>{if(!name.value.trim())throw Error('Введите имя');g.snapshots.push({name:name.value,data:copy(g.data)});save();d.close()}));
      for(const s of [...g.snapshots,...g.runs].reverse())el.append(row(btn(s.name,()=>{d.close();mutate(()=>{g.data=copy(s.data);parent=null;focus=null;selected.clear()})})));
    }
    function draw(){
      neutralize();
      const nodes=current().filter(n=>!focus||focus.has(n.id));
      const add=()=>{
        const next=node();
        while(current().some(n=>Math.abs(n.x-next.x)<190&&Math.abs(n.y-next.y)<290))next.x+=210;
        mutate(()=>g.data.nodes.push(next));scaleAt(1,{x:12,y:12},next);
        board.querySelector(`[data-graph-id="${next.id}"] textarea`)?.focus();
      };
      toolbar.replaceChildren(btn('+ Блок',add),btn('Упорядочить',()=>{mutate(()=>layout(current()));fit()}),btn('Найти',()=>{
        const q=field('','Поиск блока'),res=h('div'),d=dialog('Поиск по графу',h('div',null,q,res));q.oninput=()=>{res.replaceChildren(...g.data.nodes.filter(n=>(n.text+' '+n.expected).toLowerCase().includes(q.value.toLowerCase())).map(n=>btn(n.text||'Без описания',()=>{parent=n.parent||null;focus=null;draw();scaleAt(1,{x:12,y:12},n);d.close()})))};q.oninput();
      }),btn('История',history),btn('Отменить',()=>{if(!undo.length)return;g.data=undo.pop();save();parent=null;focus=null;draw()}),btn('Передать агенту',prepare));
      if(g.sid)toolbar.append(btn('Чат графа',openChat));
      toolbar.append(btn('Карта',()=>{
        const map=svg('svg',{viewBox:`0 0 ${board.offsetWidth} ${board.offsetHeight}`,width:'100%',height:240});
        const d=dialog('Мини-карта',map);
        for(const n of nodes){const block=svg('rect',{x:n.x,y:n.y,width:170,height:200,rx:12,fill:'currentColor'});block.onclick=()=>{scaleAt(1,{x:12,y:12},n);d.close()};map.append(block)}
        map.append(svg('rect',{x:view.scrollLeft/zoom,y:view.scrollTop/zoom,width:view.clientWidth/zoom,height:view.clientHeight/zoom,fill:'none',stroke:'orange','stroke-width':8,'pointer-events':'none'}));
      }));
      if(selected.size)toolbar.append(btn('Сгруппировать',()=>{const members=current().filter(n=>selected.has(n.id));if(!members.length)return;mutate(()=>{const group=node('Группа','Группа');g.data.nodes.push(group);for(const n of members)n.parent=group.id;selected.clear()})}));
      if(parent)toolbar.append(btn('На уровень выше',()=>{parent=g.data.nodes.find(n=>n.id===parent)?.parent||null;focus=null;draw()}));
      if(focus)toolbar.append(btn('Выйти из ветки',()=>{focus=null;draw();fit()}));
      const extra=h('details',{class:'graph-more'},h('summary',null,'Инструменты'));
      const secondary=row();
      for(const b of [...toolbar.children])if(!['+ Блок','Передать агенту','На уровень выше','Выйти из ветки'].includes(b.textContent))secondary.append(b);
      extra.append(secondary);toolbar.append(extra);
      board.replaceChildren();board.style.width=Math.max(view.clientWidth,400,...nodes.map(n=>n.x+210))+'px';board.style.height=Math.max(view.clientHeight,420,...nodes.map(n=>n.y+310))+'px';
      const lines=svg('svg',{width:'100%',height:'100%'});board.append(lines);
      const byId=new Map(nodes.map(n=>[n.id,n])),incident=new Map(nodes.map(n=>[n,[]]));
      for(const e of g.data.edges){
        const a=byId.get(e.from),b=byId.get(e.to);if(!a||!b)continue;
        const path=svg('path',{stroke:'currentColor',fill:'none'});
        const text=svg('text',{fill:'currentColor','font-size':12});text.textContent=e.label||'';
        const update=()=>{
          const x=a.x+170,y=a.y+25,X=b.x,Y=b.y+25;
          path.setAttribute('d',`M ${x} ${y} C ${x+44} ${y}, ${X-44} ${Y}, ${X} ${Y} m -7 -4 l 7 4 -7 4`);
          text.setAttribute('x',(x+X)/2);text.setAttribute('y',(y+Y)/2-4);
        };
        incident.get(a).push(update);incident.get(b).push(update);update();lines.append(path,text);
      }
      const latest=new Map();
      for(const run of g.runs)for(const id of run.ids)latest.set(id,run);
      for(const n of nodes){
        const paint=()=>incident.get(n).forEach(update=>update());
        const card=h('div',{class:'graph-card'+(selected.has(n.id)?' selected':''),'data-graph-id':n.id,style:{left:n.x+'px',top:n.y+'px'}}),grip=h('button',{class:'graph-grip btn','aria-label':'Переместить блок'},'⠿'),port=h('button',{class:'graph-port btn','aria-label':'Протянуть связь'},'Связать ↗');
        const editText=(prop,placeholder)=>{const t=h('textarea',{class:'graph-field',placeholder,'aria-label':placeholder},n[prop]||'');t.onfocus=remember;t.oninput=()=>{n[prop]=t.value;try{save()}catch(e){O.toast(e.message)}};return t};
        grip.onpointerdown=e=>{if(!e.isPrimary||pinch)return;grip.setPointerCapture(e.pointerId);const start=[e.clientX,e.clientY,n.x,n.y];remember();grip.onpointermove=p=>{if(pinch||p.pointerId!==e.pointerId)return;n.x=Math.max(0,start[2]+(p.clientX-start[0])/zoom);n.y=Math.max(0,start[3]+(p.clientY-start[1])/zoom);card.style.left=n.x+'px';card.style.top=n.y+'px';paint()};grip.onlostpointercapture=()=>{grip.onpointermove=null;save();draw()}};
        port.onpointerdown=e=>{if(!e.isPrimary||pinch)return;port.setPointerCapture(e.pointerId);const line=svg('line',{x1:n.x+150,y1:n.y+150,stroke:'currentColor','stroke-dasharray':'4 4'});lines.append(line);port.onpointermove=p=>{if(pinch)return;const r=board.getBoundingClientRect();line.setAttribute('x2',(p.clientX-r.left)/zoom);line.setAttribute('y2',(p.clientY-r.top)/zoom)};port.onpointercancel=()=>line.remove();port.onpointerup=p=>{line.remove();if(pinch)return;const target=document.elementFromPoint(p.clientX,p.clientY)?.closest('.graph-card')?.dataset.graphId;if(target&&target!==n.id)edgeForm(n.id,target);else choose('С каким блоком связать?',nodes.filter(x=>x!==n).map(x=>`${nodes.indexOf(x)+1}. ${x.text||'Блок без описания'}`),s=>edgeForm(n.id,nodes[parseInt(s)-1].id))}};
        card.append(grip,editText('text','Описание'),editText('expected','Ожидаемая реакция'),row(btn(selected.has(n.id)?'✓':'Выбрать',()=>{selected.has(n.id)?selected.delete(n.id):selected.add(n.id);draw()}),btn('⋯',()=>details(n))),port);
        const last=latest.get(n.id);if(last)card.append(h('small',null,last.results?.[n.id]||'Отправлено агенту'));
        board.append(card);
      }
      feed.replaceChildren(...g.runs.slice(-4).reverse().map(r=>row(btn(r.name,()=>readResults(r)))));
      if(!nodes.length)board.append(h('div',{class:'graph-empty'},h('b',null,request?.questions?.[0]?.question||'Что должно произойти?'),h('p',null,'Опишите один момент своими словами. Стрелкой покажите, что происходит дальше.'),btn('Добавить первый блок',add)));
      resizeStage();
    }
    function edgeForm(from,to,edge){const label=field(edge?.label||'','Когда это происходит? (необязательно)');const el=h('div',null,label),d=dialog('Связь',el);el.append(btn('Сохранить',()=>{d.close();mutate(()=>{const e=edge||{};Object.assign(e,{from,to,label:label.value});if(!edge)g.data.edges.push(e)})}));if(edge)el.append(btn('Удалить связь',()=>{d.close();mutate(()=>g.data.edges.splice(g.data.edges.indexOf(edge),1))}))}
    function details(n){const el=h('div'),d=dialog(n.text||'Блок',el);el.append(row(btn('Вложенный граф',()=>{parent=n.id;focus=null;d.close();draw();view.scrollTo(0,0)}),btn('Фокус на ветке',()=>{focus=subset(g.data,[n.id],true);d.close();draw()}),btn('Удалить ноду',()=>{d.close();mutate(()=>{const ids=subset(g.data,[n.id],false);g.data.nodes=g.data.nodes.filter(x=>!ids.has(x.id));g.data.edges=g.data.edges.filter(e=>!ids.has(e.from)&&!ids.has(e.to));ids.forEach(x=>selected.delete(x))})})));
      const picker=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp','aria-label':'Скриншот'});el.append(h('label',null,'Скриншот ',picker));
      picker.onchange=async()=>{try{const file=picker.files[0];if(!file)return;const key='graph-image:'+id();if(!await O.kv.set(key,file))throw Error('Не удалось сохранить скриншот');mutate(()=>{n.image=key});d.close()}catch(e){O.toast(e.message)}};
      if(n.image)O.kv.get(n.image).then(file=>{if(!file||d._closed)return;const reader=new FileReader();reader.onload=()=>el.append(h('img',{src:reader.result,style:{maxWidth:'100%'}}));reader.readAsDataURL(file)});
      for(const e of g.data.edges.filter(e=>e.from===n.id))el.append(row(btn('→ '+(e.label||g.data.nodes.find(x=>x.id===e.to)?.text||'Следующий блок'),()=>{d.close();edgeForm(e.from,e.to,e)})));
      const run=[...g.runs].reverse().find(r=>r.ids.includes(n.id));if(run)el.append(btn('Результаты проверки',()=>readResults(run)));
    }
    async function openChat(){if(O.S.dir!==dir)throw Error('Откройте исходный проект');await O.openSession(g.sid);editor.close();library.close();O.setTab('chat')}
    async function readResults(r){const messages=await O.api('GET','/session/'+g.sid+'/message',null,{dir});const result=report(messages,r.mid);if(!result){O.toast('Отчёт пока недоступен. Подробности в чате графа.');return}r.results={};for(const id of r.ids)if(typeof result[id]==='string')r.results[id]=result[id];save();draw();const el=h('div',null,...Object.entries(r.results).map(([k,v])=>h('p',null,(r.data.nodes.find(n=>n.id===k)?.text||k)+' — '+v)));dialog('Результаты проверки',el);
      if(Array.isArray(result.proposals))for(const [i,p] of result.proposals.entries()){if(!p||typeof p.text!=='string'||r.accepted?.includes(i))continue;el.append(row(p.text,btn('Добавить блок',()=>{if(r.accepted?.includes(i))return;mutate(()=>{const item=node(p.text);const source=g.data.nodes.find(n=>n.id===p.from);if(source){item.parent=source.parent;g.data.edges.push({from:source.id,to:item.id,label:''})}g.data.nodes.push(item);(r.accepted||=[]).push(i)})})))}}
    function prepare(){const mode=select(['Весь граф','Выделенные ноды','Ветка']),summary=h('div'),el=h('div',null,mode,summary);const d=dialog('Задание агенту',el);mode.value=scope;
      const ids=()=>mode.selectedIndex===0?new Set(g.data.nodes.map(n=>n.id)):subset(g.data,[...selected].filter(id=>g.data.nodes.some(n=>n.id===id)),mode.selectedIndex===2);
      function update(){scope=mode.value;const set=ids(),nodes=g.data.nodes.filter(n=>set.has(n.id));summary.replaceChildren(h('p',null,`Нод: ${nodes.length} · Связей: ${g.data.edges.filter(e=>set.has(e.from)&&set.has(e.to)).length}`),...nodes.map(n=>h('div',null,(n.text||'⚠ Нет описания')+(!g.data.edges.some(e=>e.from===n.id||e.to===n.id)?' · без связи':''))))}mode.onchange=update;update();
      el.append(btn('Отправить агенту',async()=>{
        if(!ids().size)throw Error('Выберите хотя бы одну ноду');if(O.S.dir!==dir)throw Error('Проект сменился');
        const data=copy(g.data),chosen=ids(),nodes=data.nodes.filter(n=>chosen.has(n.id)),edges=data.edges.filter(e=>chosen.has(e.from)||chosen.has(e.to)),neighbors=data.nodes.filter(n=>!chosen.has(n.id)&&edges.some(e=>e.from===n.id||e.to===n.id));
        const spec=expectations(g.name,[...nodes,...neighbors],edges);
        spec.selected=[...chosen];
        const pending=O.S.questions.find(q=>q.id===g.requestId&&q.sessionID===g.sid);
        if(pending){
          await O.api('POST','/question/'+pending.id+'/reply',{answers:[[JSON.stringify(spec)]]},{dir});
          O.S.questions=O.S.questions.filter(q=>q.id!==pending.id);
          O.bus.emit('perm');d.close();await openChat();return;
        }
        if(!g.sid){const s=await O.api('POST','/session',{title:'Граф · '+g.name},{dir});g.sid=s.id;save();await O.loadSessions()}
        const mid=O.mid(),text=`Реализуй выбранные блоки в текущем проекте, проверь соседей. При неясности задай вопрос. Проверь ожидаемое поведение и дай блок \`\`\`graph-report с JSON-объектом {"id блока":"результат проверки или не проверено"}.`;
        const parts=[{type:'text',synthetic:true,text:JSON.stringify(spec)}];
        for(const n of nodes.filter(n=>n.image)){const file=await O.kv.get(n.image);if(!file)throw Error('Не найден скриншот блока '+n.text);const url=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Ошибка чтения скриншота'));reader.readAsDataURL(file)});parts.push({type:'text',synthetic:true,text:'Скриншот блока '+n.id},{type:'file',mime:file.type,filename:file.name,url})}
        await O.api('POST','/session/'+g.sid+'/prompt_async',{messageID:mid,agent:'build',system:text+'\nСам определи назначение блоков при реализации. В graph-report предложения можно поместить в proposals: [{text,from}].',model:O.S.model||undefined,parts},{dir,timeout:60000});
        g.runs.push({name:'Отправлено '+new Date().toLocaleString(),mid,ids:[...chosen],data});save();d.close();draw();await openChat();
      }));
    }
    draw();requestAnimationFrame(()=>{if(!editor._closed&&current().length)fit()});
  }
  refresh();
  if(request?.id){
    let g=graphs.find(x=>x.requestId===request.id);
    if(!g){
      const question=request.questions[0],seed=question.options?.find(o=>o.label==='Готовая схема');
      let data={nodes:[],edges:[]};
      if(seed){try{data=draftData(seed.description)}catch(error){library.close();O.toast('Не удалось открыть схему: '+error.message);return}}
      g=newGraph(question.question,data);g.requestId=request.id;g.sid=request.sessionID;graphs.push(g);save();
    }
    edit(g);
  }
};
})();
