(function(){
const O=window.OCM,h=O.h,S=O.S,bus=O.bus,api=O.api;

// ---- model ----
// A project IS a session folder promoted to a first-class entity: the storage keys stay the same
// (sessionFolders / sessionFolderOf / sessionFolderDirs / sessionFolderRules), so nothing has to be
// converted and old data keeps working. On top of that a project owns shared memory: one file-tree
// snapshot, PROJECT_MAP.md, rules and notes — shared by every session inside it.
O.projects=()=>O.sessionFolders();
O.project=pid=>O.projects().find(x=>x.id===pid)||null;
O.projectOf=sid=>O.sessionFolderOf(sid||S.sid);
O.projectName=pid=>{const p=O.project(pid);return p?p.name:O.tr('No project','Без проекта')};
O.setProject=(sid,pid)=>O.setSessionFolder(sid,pid||'');
O.projectSessions=(pid,folders=O.sessionFolderMap())=>(S.sessions||[]).filter(x=>(folders[x.id]||'')===pid);
O.projectDir=pid=>O.sessionFolderDir(pid);
O.setProjectDir=(pid,dir)=>O.setSessionFolderDir(pid,dir);
O.projectRules=pid=>O.sessionFolderRules(pid);
O.setProjectRules=(pid,text)=>O.setSessionFolderRules(pid,text);
O.renameProject=(pid,name)=>O.renameSessionFolder(pid,name);
O.createProject=(name,dir)=>{
  const p=O.createSessionFolder(name);
  if(dir&&dir!==S.dir){
    const m=O.store.get('sessionFolderDirs',{});
    m[p.id]=dir;O.store.set('sessionFolderDirs',m);
  }
  return p;
};

// ---- notes: the part of project memory a human writes ----
O.projectNotesMap=()=>{const v=O.store.get('projectNotes',{});return v&&typeof v==='object'?v:{}};
O.projectNotes=pid=>String(O.projectNotesMap()[pid]||'');
O.setProjectNotes=(pid,text)=>{
  const m=O.projectNotesMap();text=String(text||'').trim();
  if(text)m[pid]=text;else delete m[pid];
  O.store.set('projectNotes',m);
  O.writeProjectMemoryFiles(pid);
  bus.emit('sessions');
};

// ---- pinning + accordion state ----
O.pinnedProjects=()=>{const v=O.store.get('pinnedProjects',[]);return Array.isArray(v)?v:[]};
O.isProjectPinned=pid=>O.pinnedProjects().includes(pid);
O.toggleProjectPin=pid=>{
  const l=O.pinnedProjects();const i=l.indexOf(pid);
  if(i>=0)l.splice(i,1);else l.unshift(pid);
  O.store.set('pinnedProjects',l);bus.emit('sessions');
};
// Only explicit choices are stored: the project of the open chat is expanded by default, the rest
// start collapsed so a long project list stays readable.
O.isProjectExpanded=pid=>{
  const m=O.store.get('projectExpanded',{});
  if(m&&pid in m)return !!m[pid];
  return pid===O.projectOf(S.sid);
};
O.toggleProjectExpanded=pid=>{
  const m=O.store.get('projectExpanded',{});
  m[pid]=!O.isProjectExpanded(pid);
  O.store.set('projectExpanded',m);bus.emit('sessions');
};

// ---- shared memory ----
// Everything lives next to the code: <dir>/.ocm/memory.md + tree.txt, plus PROJECT_MAP.md in the
// project root. The agent can read those files, and every prompt of every session gets the block
// below when it changes.
O.projectMemoryDir=pid=>(O.projectDir(pid)||S.dir||'/root')+'/.ocm';
O.projectTree=pid=>O.fileTreeFor('p:'+pid);
O.writeProjectMemoryFiles=pid=>{
  const p=O.project(pid);if(!p)return false;
  const dir=O.projectMemoryDir(pid);
  try{O.native.fs('mkdir',dir)}catch(_){}
  const notes=O.projectNotes(pid);
  const head='# Память проекта «'+p.name+'»\n\nОбщие заметки и решения проекта. Файл читает агент.\n';
  try{O.native.writeText(dir+'/memory.md',notes?(head+'\n'+notes+'\n'):head)}catch(_){}
  const tree=O.projectTree(pid);
  if(tree&&tree.text){
    try{O.native.writeText(dir+'/tree.txt','# Дерево файлов проекта '+tree.dir+' ('+tree.count+' записей)\n'+tree.text)}catch(_){}
  }
  return true;
};
O.refreshProjectMemory=async(pid,quiet)=>{
  pid=pid||O.projectOf(S.sid);
  if(!pid)return null;
  const dir=O.projectDir(pid);
  if(!dir)return null;
  let tree=null;
  try{tree=await O.buildFileTree(dir,'p:'+pid)}catch(_){}
  try{if(O.writeProjectMap)await O.writeProjectMap(dir,true)}catch(_){}
  O.writeProjectMemoryFiles(pid);
  if(!quiet&&tree)O.toast(O.tr('Project memory updated: ','Память проекта обновлена: ')+tree.count+' '+O.tr('entries','записей'),1800);
  bus.emit('sessions');
  return tree;
};
let memTimer=null;
O.scheduleProjectMemory=()=>{
  clearTimeout(memTimer);
  memTimer=setTimeout(()=>{O.refreshProjectMemory(null,true)},4000);
};
bus.on('files',()=>O.scheduleProjectMemory());
bus.on('idle',()=>O.scheduleProjectMemory());
bus.on('dir',()=>O.scheduleProjectMemory());

O.projectMemoryTextFor=pid=>{
  const p=O.project(pid);if(!p)return '';
  const dir=O.projectDir(pid);
  const out=['[Проект: '+p.name+(dir?(' · папка '+dir):'')+']'];
  const rules=O.projectRules(pid);
  if(rules)out.push('Правила проекта:\n'+rules);
  const notes=O.projectNotes(pid);
  if(notes)out.push('Заметки проекта (общая память):\n'+notes);
  if(dir)out.push('Карта проекта: '+dir+'/PROJECT_MAP.md — прочитай её вместо обхода папок.');
  return out.join('\n');
};
O.projectMemoryText=sid=>{const pid=O.projectOf(sid);return pid?O.projectMemoryTextFor(pid):''};
O.projectMemoryHash=sid=>{
  const t=O.projectMemoryText(sid);
  return t?('pm:'+t.length+':'+t.slice(0,80)+':'+t.slice(-80)):'';
};
O.projectMemoryState=pid=>{
  const dir=O.projectDir(pid);
  const tree=O.projectTree(pid);
  let map=false;
  try{const r=O.native.readText((dir||'')+'/PROJECT_MAP.md');map=!!(r&&r.ok&&r.text)}catch(_){}
  return {dir,tree,map,rules:O.projectRules(pid),notes:O.projectNotes(pid),
    fresh:!!(tree&&Date.now()-tree.at<10*60*1000)};
};

// ---- sessions of projects that live in another directory ----
// GET /session is directory-scoped, so a project whose folder differs from the current one has to be
// listed separately. The cache is short-lived and refreshed while the drawer is open.
const projCache=new Map(),projectLoads=new Map();
// The snapshot map is parsed ONCE per `sessions` event (and lazily otherwise), mutated in memory
// and written back once: the old code did a localStorage parse + stringify per session.
let snapCache=null,snapDirty=false;
const snapGet=()=>snapCache||(snapCache=O.store.get('sessSnap',{}));
const snapFlush=()=>{if(snapDirty&&snapCache){O.store.set('sessSnap',snapCache);snapDirty=false}};
// GET /session is directory-scoped, so a chat that was created in one folder and then moved into a
// project of another folder is not listed for the project directory. A small snapshot per session
// keeps it visible (and tells us which directory the server really stores it in).
O.rememberSession=(s,dir)=>{
  if(!s||!s.id)return;
  const m=snapGet();
  const cur=m[s.id];
  const upd=(s.time&&s.time.updated)||0;
  const d=dir||S.dir;
  if(cur&&cur.dir===d&&(cur.time&&cur.time.updated||0)>=upd&&cur.title===s.title)return;
  m[s.id]={id:s.id,title:s.title,time:s.time,local:!!s.local,parentID:s.parentID,dir:d,at:Date.now()};
  snapDirty=true;
};
O.forgetSession=id=>{
  const m=snapGet();
  if(m[id]){delete m[id];snapDirty=true;snapFlush()}
};
O.pruneSessionSnap=()=>{
  const m=snapGet();
  const have=new Set((S.sessions||[]).map(x=>x.id));
  let ch=false;
  for(const id in m){const e=m[id];if(e&&e.dir===S.dir&&!have.has(id)){delete m[id];ch=true}}
  const keys=Object.keys(m);
  if(keys.length>500){
    keys.sort((a,b)=>(m[a].at||0)-(m[b].at||0));
    keys.slice(0,keys.length-500).forEach(k=>{delete m[k];ch=true});
  }
  if(ch)snapDirty=true;
};
// The directory the server keeps the session in (not necessarily the project folder).
O.sessionServerDir=sid=>{
  const e=snapGet()[sid];
  return (e&&e.dir)||O.sessionDir(sid);
};
bus.on('sessions',()=>{
  snapFlush(); // never drop pending mutations before re-reading
  snapCache=O.store.get('sessSnap',{});snapDirty=false;
  (S.sessions||[]).forEach(s=>O.rememberSession(s,S.dir));
  O.pruneSessionSnap();
  snapFlush();
});
O.projectSessionList=(pid,folders=O.sessionFolderMap())=>{
  const dir=O.projectDir(pid);
  let base;
  if(!dir||dir===S.dir)base=O.projectSessions(pid,folders);
  else{const c=projCache.get(pid);base=c?.dir===dir?c.list.filter(x=>folders[x.id]===pid):[]}
  const snap=snapGet();
  const seen=new Set(base.map(x=>x.id));
  const extra=[];
  for(const id in snap){if(seen.has(id))continue;if((folders[id]||'')!==pid)continue;extra.push(snap[id])}
  return base.concat(extra);
};
O.loadProjectSessions=async(pid,force)=>{
  const dir=O.projectDir(pid);
  if(!dir||dir===S.dir)return O.projectSessions(pid);
  const c=projCache.get(pid);
  if(!force&&c?.dir===dir&&Date.now()-c.at<20000)return O.projectSessionList(pid);
  const pending=projectLoads.get(pid);
  if(!force&&pending?.dir===dir)return pending.promise;
  const load={dir};
  projectLoads.set(pid,load);
  load.promise=fetchProjectSessions(pid,dir,load);
  return load.promise;
};
async function fetchProjectSessions(pid,dir,load){
  try{
    const l=await api('GET','/session',null,{dir});
    if(projectLoads.get(pid)!==load||O.projectDir(pid)!==dir)return O.projectSessionList(pid);
    const list=(l||[]).filter(s=>!s.parentID)
      .sort((a,b)=>(b.time&&b.time.updated||0)-(a.time&&a.time.updated||0));
    list.forEach(s=>O.rememberSession(s,dir));
    snapFlush();
    projCache.set(pid,{at:Date.now(),dir,list});
    bus.emit('sessions');
  }catch(_){}finally{if(projectLoads.get(pid)===load)projectLoads.delete(pid)}
  return O.projectSessionList(pid);
}
O.dropProjectSessionCache=pid=>{projectLoads.delete(pid);return projCache.delete(pid)};

// ---- navigation ----
// Sessions of another project live in another directory: switching to them means reloading the
// directory-scoped session list, otherwise the drawer would show the previous project's chats.
O.openSessionSmart=async sid=>{
  if(!sid)return O.openSession(null);
  const d=O.sessionDir(sid);
  if(d&&d!==S.dir){O.store.set('sid.'+d,sid);await O.setDir(d);return}
  await O.openSession(sid);
};
O.newSessionInProject=async pid=>{
  const dir=pid?O.projectDir(pid):null;
  if(dir&&dir!==S.dir){O.store.set('sid.'+dir,null);await O.setDir(dir)}
  const s=await api('POST','/session',{},dir?{dir}:undefined);
  if(!S.sessions.some(x=>x.id===s.id))S.sessions.unshift(s);
  O.rememberSession(s,dir||S.dir);
  snapFlush();
  if(pid)O.setSessionFolder(s.id,pid);
  bus.emit('sessions');
  await O.openSession(s.id,true);
  return s;
};
O.moveSessionToProject=async(sid,pid)=>{
  const cur=(S.sessions||[]).find(x=>x.id===sid);
  if(cur)O.rememberSession(cur,O.sessionServerDir(sid));
  snapFlush();
  O.setProject(sid,pid||'');
  if(pid)O.dropProjectSessionCache(pid);
  if(sid===S.sid){
    const d=O.sessionDir(sid);
    if(d&&d!==S.dir){O.store.set('sid.'+d,sid);await O.setDir(d);return}
  }
  bus.emit('sessions');
};
O.pickProjectForSession=sid=>{
  const cur=O.projectOf(sid);
  const items=[{label:O.tr('No project','Без проекта'),icon:'x',fn:()=>O.moveSessionToProject(sid,'')}];
  O.projects().filter(p=>p.id!==cur).forEach(p=>items.push({label:p.name,icon:p.icon||'folder',fn:()=>O.moveSessionToProject(sid,p.id)}));
  items.push({label:O.tr('New project…','Новый проект…'),icon:'plus',fn:()=>O.openCreateProject(p=>{if(p)O.moveSessionToProject(sid,p.id)})});
  O.actions(O.tr('Move to project','Переместить в проект'),items);
};
// Resolves with a project id ('' = no project) or null when the sheet was dismissed.
O.pickProject=(title,cur)=>new Promise(res=>{
  let done=false;
  const fin=v=>{if(done)return;done=true;try{s.close()}catch(_){};res(v)};
  const body=h('div');
  const row=(label,icon,pid)=>h('button',{class:'settings-row',onclick:()=>fin(pid)},
    O.icon(icon),
    h('div',{class:'settings-row-text'},h('b',null,label),pid===cur?h('span',null,O.tr('current','текущий')):null));
  body.append(row(O.tr('No project','Без проекта'),'x',''));
  O.projects().forEach(p=>body.append(row(p.name,p.icon||'folder',p.id)));
  body.append(h('button',{class:'btn wide',style:{marginTop:'10px'},onclick:()=>{
    O.openCreateProject(p=>{if(!p)return;done=true;try{s.close()}catch(_){};res(p.id)});
  }},O.icon('plus'),O.tr('New project…','Новый проект…')));
  const s=O.sheet(title,body,{hud:true,onClose:()=>{if(!done){done=true;res(null)}}});
});
O.forkSession=async(sid,body,opts)=>{
  opts=opts||{};
  const r=await api('POST','/session/'+sid+'/fork',body||{});
  if(O.noteFork)O.noteFork(r.id,sid);
  O.rememberSession(r,O.sessionServerDir(sid));
  snapFlush();
  await O.loadSessions();
  let pid=O.projectOf(sid);
  if(opts.ask!==false){
    const pick=await O.pickProject(O.tr('Project for the fork','Проект для форка'),pid);
    if(pick!=null)pid=pick;
  }
  if(pid!==O.projectOf(r.id))O.setProject(r.id,pid);
  await O.openSessionSmart(r.id);
  return r;
};
// Deleting a project deletes its sessions: the folder, the memory and every chat inside go away.
O.deleteProject=async pid=>{
  const p=O.project(pid);if(!p)return false;
  // sessions of a project in another folder may not be cached yet: load them before deleting
  try{if(O.loadProjectSessions)await O.loadProjectSessions(pid,true)}catch(_){}
  const list=O.projectSessionList(pid).slice();
  const ok=await O.confirm(O.tr('Delete project?','Удалить проект?'),
    O.tr('The project and its ','Проект и его ')+list.length+O.tr(' sessions will be deleted.',' сессий будут удалены.'),
    O.tr('Delete','Удалить'),true);
  if(!ok)return false;
  const dir=O.projectDir(pid)||S.dir;
  for(const s of list){
    O.forgetSession(s.id);
    if(s.local){O.removeLocalSession(s.id);continue}
    try{await api('DELETE','/session/'+s.id,null,{dir})}catch(_){}
    S.sessions=S.sessions.filter(y=>y.id!==s.id);
  }
  O.dropFileTreeFor('p:'+pid);
  O.dropProjectSessionCache(pid);
  const clean=k=>{const m=O.store.get(k,{});if(m&&typeof m==='object'){delete m[pid];O.store.set(k,m)}};
  clean('sessionFolderDirs');clean('sessionFolderRules');clean('projectNotes');clean('projectExpanded');
  O.store.set('pinnedProjects',O.pinnedProjects().filter(x=>x!==pid));
  O.deleteSessionFolder(pid);
  if(list.some(x=>x.id===S.sid))await O.openSession((S.sessions[0]&&S.sessions[0].id)||null);
  bus.emit('sessions');
  return true;
};

// ---- UI ----
O.openCreateProject=cb=>{
  const name=h('input',{type:'text',placeholder:O.tr('Project name','Название проекта')});
  let dir=S.dir||'/root';
  const dirTxt=h('span',null,dir);
  const dirRow=h('div',{class:'settings-row'},
    h('div',{class:'settings-row-icon'},O.icon('folder')),
    h('div',{class:'settings-row-text'},h('b',null,O.tr('Project folder','Папка проекта')),dirTxt),
    h('button',{class:'btn sm',onclick:()=>O.browseDir(dir,d=>{dir=d;dirTxt.textContent=d})},O.icon('folder'),O.tr('Change','Сменить')));
  const rules=h('textarea',{rows:4,class:'mono',placeholder:O.tr('Rules for every session of the project (optional)','Правила для всех сессий проекта (необязательно)')});
  const create=()=>{
    const nm=name.value.trim();
    if(!nm)return O.toast(O.tr('Enter a project name','Введите название проекта'),1800);
    const p=O.createProject(nm,dir);
    if(rules.value.trim())O.setProjectRules(p.id,rules.value);
    s.close();
    O.toast(O.tr('Project created: ','Проект создан: ')+p.name,1600);
    if(cb)cb(p);
  };
  const s=O.sheet(O.tr('New project','Новый проект'),h('div',null,
    h('div',{class:'field'},h('label',null,O.tr('Name','Название')),name),
    dirRow,
    h('div',{class:'field'},h('label',null,O.tr('Project rules','Правила проекта')),rules),
    h('button',{class:'btn pri wide',style:{marginTop:'10px'},onclick:create},O.icon('check'),O.tr('Create project','Создать проект'))),{full:true});
  setTimeout(()=>{try{name.focus()}catch(_){}},200);
};
O.openProjectMenu=pid=>{
  const p=O.project(pid);if(!p)return;
  const n=O.projectSessionList(pid).length;
  const dir=(O.projectDir(pid)||'').replace(/^\/root/,'~');
  O.actions(p.name,[
    {label:O.tr('New session in project','Новая сессия в проекте'),icon:'plus',fn:()=>O.newSessionInProject(pid)},
    {label:O.tr('Rename project','Переименовать проект'),icon:'edit',fn:async()=>{
      const v=await O.ask(O.tr('Project name','Название проекта'),null,p.name);
      if(v){O.renameProject(pid,v);bus.emit('sessions')}
    }},
    {label:O.tr('Project folder','Папка проекта'),sub:dir,icon:'folder',fn:()=>{
      O.browseDir(O.projectDir(pid),d=>{
        O.setProjectDir(pid,d).then(()=>O.refreshProjectMemory(pid,true));
        O.toast(O.tr('Project folder: ','Папка проекта: ')+d,1800);
      });
    }},
    {label:O.tr('Project rules','Правила проекта'),sub:(O.projectRules(pid)||O.tr('none','нет')).slice(0,60),icon:'doc',fn:async()=>{
      const v=await O.ask(O.tr('Project rules','Правила проекта'),O.tr('Applied to every session of the project','Применяются ко всем сессиям проекта'),O.projectRules(pid),true);
      if(v!=null){O.setProjectRules(pid,v);O.toast(O.tr('Rules saved','Правила сохранены'),1600)}
    }},
    {label:O.tr('Project memory','Память проекта'),sub:O.tr('tree, map, rules, notes','дерево, карта, правила, заметки'),icon:'memory',fn:()=>O.openProjectMemory(pid)},
    {label:O.tr('Refresh memory','Обновить память'),icon:'refresh',fn:()=>O.refreshProjectMemory(pid)},
    {label:O.isProjectPinned(pid)?O.tr('Unpin project','Открепить проект'):O.tr('Pin project','Закрепить проект'),icon:'pin',fn:()=>O.toggleProjectPin(pid)},
    {label:O.tr('Delete project','Удалить проект'),sub:O.tr(n+' sessions will be deleted',n+' сессий будут удалены'),icon:'trash',danger:true,fn:()=>O.deleteProject(pid)}
  ]);
};
O.openProjectMemory=pid=>{
  const p=O.project(pid);
  if(!p)return O.toast(O.tr('Project not found','Проект не найден'),1600);
  const body=h('div');
  const s=O.sheet(O.tr('Project memory','Память проекта'),body,{full:true});
  const draw=()=>{
    if(!s.root.isConnected)return;
    body.textContent='';
    const st=O.projectMemoryState(pid);
    const tree=st.tree;
    const editRules=()=>O.ask(O.tr('Project rules','Правила проекта'),O.tr('Applied to every session of the project','Применяются ко всем сессиям проекта'),st.rules,true).then(v=>{if(v!=null){O.setProjectRules(pid,v);draw()}});
    const editNotes=()=>O.ask(O.tr('Project notes','Заметки проекта'),O.tr('Shared notes and decisions','Общие заметки и решения'),st.notes,true).then(v=>{if(v!=null){O.setProjectNotes(pid,v);draw()}});
    body.append(
      h('div',{class:'note'},O.tr('Shared by every session of the project: file tree, PROJECT_MAP.md, rules and notes.','Общая для всех сессий проекта: дерево файлов, PROJECT_MAP.md, правила и заметки.')),
      h('div',{class:'settings-card'},
        O.listRow('folder',O.tr('Project folder','Папка проекта'),st.dir||'—',O.icon('chevR'),()=>{
          s.close();
          O.browseDir(st.dir,d=>{O.setProjectDir(pid,d).then(()=>{O.refreshProjectMemory(pid,true);O.openProjectMemory(pid)})});
        }),
        O.listRow('branch',O.tr('File tree','Дерево файлов'),
          tree?(tree.count+' '+O.tr('entries','записей')+' · '+O.ago(tree.at)):O.tr('not built yet','ещё не собрано'),
          O.icon('refresh'),()=>{O.refreshProjectMemory(pid).then(()=>draw())}),
        O.listRow('doc','PROJECT_MAP.md',st.map?O.tr('written','записана'):O.tr('missing','нет'),O.icon('refresh'),()=>{O.refreshProjectMemory(pid).then(()=>draw())}),
        O.listRow('doc',O.tr('Project rules','Правила проекта'),st.rules||O.tr('none','нет'),O.icon('chevR'),editRules),
        O.listRow('memory',O.tr('Project notes','Заметки проекта'),(st.notes||O.tr('none','нет')).slice(0,80),O.icon('chevR'),editNotes)),
      tree?h('pre',{class:'code-pre',style:{maxHeight:'38vh'}},tree.text):null,
      h('div',{style:{display:'flex',gap:'8px',marginTop:'10px'}},
        h('button',{class:'btn grow',onclick:()=>O.refreshProjectMemory(pid).then(()=>draw())},O.icon('refresh'),O.tr('Refresh','Обновить')),
        h('button',{class:'btn grow',onclick:()=>O.native.copy(O.projectMemoryTextFor(pid))},O.icon('copy'),O.tr('Copy','Копировать'))));
  };
  draw();
  bus.on('sessions',()=>draw());
};

})();
