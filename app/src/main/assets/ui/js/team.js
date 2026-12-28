// Liry Team: configure OpenCode subagents from the app and attach compact delegation guidance.
(function(){
const O=window.OCM,h=O.h,S=O.S;
const KEY='liry.team.v1';
const defaults=()=>({mode:'off',max:3,members:[],pool:[],promptDepth:3});
const read=()=>{const x=O.store.get(KEY,null);return x&&typeof x==='object'?Object.assign(defaults(),x):defaults()};
let team=read();
const slug=s=>'team-'+String(s||'helper').toLowerCase().replace(/[^a-z0-9а-яё]+/g,'-').replace(/^-|-$/g,'').slice(0,48);
const modelName=ref=>{const [p,m]=String(ref||'').split('/',2);const x=(S.providers||[]).find(v=>v.id===p);const mm=x&&x.models&&x.models[m];return (mm&&mm.name)||m||ref||'текущая модель'};
function persist(){O.store.set(KEY,team);O.team=team}
function enabledAgents(){
 if(team.mode==='manual')return team.members.filter(m=>m.on!==false&&m.name.trim()).map(m=>({name:slug(m.name),description:(m.name+': '+(m.role||'Помощник по отдельной части задачи')).slice(0,300),model:m.model||undefined,prompt:`Ты — ${m.name}, помощник команды Лири. Роль: ${m.role||'выполнить порученную часть задачи'}. Работай только над своей частью, не меняй постороннее и верни короткий отчёт о результате и найденных проблемах.`}));
 if(team.mode==='auto')return (team.pool.length?team.pool:[S.model&&`${S.model.providerID}/${S.model.modelID}`].filter(Boolean)).map(ref=>({name:slug(modelName(ref)),description:`Помощник Лири на модели ${modelName(ref)}. Выполни самостоятельную часть задачи.`,model:ref,prompt:'Ты — помощник команды Лири. Выполни только выделенную часть задачи и закончи кратким отчётом.'}));
 return [];
}
async function sync(){
 persist();if(!O.native||!O.native.cfgRead||!O.native.cfgWrite)return false;
 let raw=O.native.cfgRead()||'{}',cfg={};try{cfg=O.parseJsonc(raw)}catch(e){throw Error('Не удалось прочитать opencode.json: '+e.message)}
 if(!cfg||typeof cfg!=='object'||Array.isArray(cfg))cfg={};cfg.agent=cfg.agent||{};
 const old=Object.keys(cfg.agent).filter(k=>k.startsWith('liry-team-'));
 const agents=enabledAgents();agents.forEach(a=>{cfg.agent[a.name]={mode:'subagent',description:a.description,prompt:a.prompt,...(a.model?{model:a.model}:{})}});
 const live=new Set(agents.map(a=>a.name));old.filter(n=>!live.has(n)).forEach(n=>{cfg.agent[n]={disable:true}});
 const result=O.native.cfgWrite(JSON.stringify(cfg,null,2));if(!result||result.ok===false)throw Error(result&&result.err||'Не удалось сохранить конфигурацию');
 await O.loadMeta();return true;
}
O.team=team;
O.teamSync=sync;
O.teamInstruction=()=>{
 const agents=enabledAgents();
 const manage='Управление командой Liry: изменяй её через Настройки → Команда субагентов. Не создавай и не отключай liry-team-* вручную.';
  const depth=Math.max(1,Math.min(5,Number(team.promptDepth)||3));
  const detail=['очень кратко: цель и критерий','кратко: цель, нужные файлы, критерий','средне: добавь контекст, ограничения и формат отчёта','подробно: контекст, пути, шаги, ограничения и проверки','максимально подробно: границы работы, риски, проверки и формат результата'];
  const brief='Каждому помощнику дай отдельное задание ('+detail[depth-1]+'). Не передавай весь архив переписки или приватные данные.';
 if(!agents.length)return manage;
 const list=agents.map(a=>`- ${a.name}: ${a.description}${a.model?' (модель '+a.model+')':''}`).join('\n');
 return `${team.mode==='manual'?'Ты руководишь командой Liry.':'При необходимости можешь привлечь команду Liry; простые задачи выполняй сама.'} Для независимых частей запускай помощников task параллельно, затем проверь и объедини результат. Не запускай больше ${team.max} одновременно.\n${list}\n${brief}\n${manage}`;
};
O.openTeam=()=>{
  const body=h('div'),modes=h('div',{class:'seg'}),content=h('div');
 const draw=()=>{
   body.textContent='';modes.textContent='';content.textContent='';
  [['off','Выключена'],['manual','Вручную'],['auto','Авто']].forEach(([id,label])=>modes.append(h('button',{class:team.mode===id?'on':'',onclick:()=>{team.mode=id;persist();draw()}},label)));
    team.max=Math.max(1,Math.min(20,Number(team.max)||3));
    const maxOut=h('b',null,String(team.max)),max=h('input',{type:'range',min:'1',max:'20',value:String(team.max),oninput:e=>{team.max=+e.target.value;maxOut.textContent=e.target.value;persist()}});
   const depthOut=h('b',null,String(team.promptDepth||3)),depthSlider=h('input',{type:'range',min:'1',max:'5',step:'1',value:String(team.promptDepth||3),oninput:e=>{team.promptDepth=+e.target.value;depthOut.textContent=e.target.value;persist()}});
   content.append(h('div',{class:'note'},'Лири может поручать независимые части задачи OpenCode-субагентам. Помощники создаются в общей конфигурации и видны проектам.'),h('div',{class:'settings-card'},O.listRow('users','Параллельно',null,maxOut,()=>{}),max,O.listRow('doc','Глубина промпта помощнику','1 — кратко, 5 — подробно',depthOut,()=>{}),depthSlider));
  if(team.mode==='manual'){
   const rows=team.members.map((m,i)=>h('div',{class:'settings-card'},O.toggleRow('bot',m.name||'Новый помощник',m.role||'Роль не указана',m.on!==false,v=>{team.members[i].on=v;persist()}),
    O.listRow('edit','Изменить имя, роль и модель',m.model||'Использовать модель чата',O.icon('chevR'),()=>editMember(i)),
    O.listRow('trash','Убрать из команды','',O.icon('chevR'),()=>{team.members.splice(i,1);persist();draw()})));
   content.append(h('div',{class:'settings-section-title'},'Команда'),...rows,h('button',{class:'btn wide',onclick:()=>editMember(-1)},O.icon('plus'),'Добавить помощника'));
   }else if(team.mode==='auto')content.append(h('div',{class:'settings-section-title'},'Модели команды'),h('div',{class:'note'},'Выбери модели, которые можно брать в помощники.'),h('button',{class:'btn wide',onclick:addModel},O.icon('plus'),'Модели, которые можно брать в помощники'),...team.pool.map((m,i)=>O.listRow('cpu',modelName(m),m,O.icon('trash'),()=>{team.pool.splice(i,1);persist();draw()})));
  body.append(modes,content,h('button',{class:'btn pri wide',style:{marginTop:'12px'},onclick:async e=>{e.currentTarget.disabled=true;try{await sync();O.toast('Команда Liry сохранена',1600);s.close()}catch(err){O.toast(err.message,3500)}finally{e.currentTarget.disabled=false}}},'Сохранить команду'));
 };
 const editMember=i=>{const old=i<0?{name:'',role:'',model:'',on:true}:team.members[i],name=h('input',{class:'field',placeholder:'Например: Проверяющий'}),role=h('textarea',{class:'field',rows:3,placeholder:'За что отвечает помощник'}),model=h('input',{class:'field',placeholder:'provider/model (необязательно)'});name.value=old.name;role.value=old.role;model.value=old.model||'';
  const sh=O.sheet(i<0?'Новый помощник':'Помощник Liry',h('div',null,h('label',null,'Имя'),name,h('label',null,'Роль'),role,h('label',null,'Модель'),model,h('button',{class:'btn pri wide',onclick:()=>{if(!name.value.trim())return O.toast('Укажи имя помощника');const entry={name:name.value.trim(),role:role.value.trim(),model:model.value.trim(),on:old.on!==false};if(i<0)team.members.push(entry);else team.members[i]=entry;persist();sh.close();draw()}},'Сохранить')),{full:true})};
 const addModel=()=>{const refs=(S.providers||[]).flatMap(p=>Object.keys(p.models||{}).map(m=>p.id+'/'+m));O.actions('Модель помощника',refs.slice(0,80).map(ref=>({icon:'cpu',label:modelName(ref),sub:ref,fn:()=>{if(!team.pool.includes(ref))team.pool.push(ref);persist();draw()}})))};
 const s=O.sheet('Команда субагентов',body,{full:true});draw();
};
})();
