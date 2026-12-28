(function(){
const O=window.OCM,h=O.h,S=O.S,api=O.api,bus=O.bus;
let treeEl,titleEl,exp=new Set(),cache=new Map(),gst={},filterQuery='';
const sortN=a=>a.sort((x,y)=>(x.type===y.type?0:x.type==='directory'?-1:1)||x.name.localeCompare(y.name));
const absOf=n=>n.absolute||(S.dir+'/'+n.path);
const PRESET_DIRS=[
  {label:'Загрузки',icon:'download',path:'/storage/emulated/0/Download'},
  {label:'Документы',icon:'document',path:'/storage/emulated/0/Documents'},
  {label:'Галерея',icon:'image',path:'/storage/emulated/0/DCIM'},
  {label:'Liry Code',icon:'bot',path:'/storage/emulated/0/OpenCode'},
  {label:'Дом (/root)',icon:'folder',path:'/root'},
  {label:'SD-карта',icon:'folder',path:'/storage/emulated/0'}
];
O.filesInit=root=>{
  titleEl=h('b',{class:'grow',style:{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},'Файлы');
  treeEl=h('div',{id:'tree',class:'modern-tree'});
  const searchInp=h('input',{class:'files-search-inp',placeholder:'Поиск в проекте...',oninput:e=>{filterQuery=e.target.value.toLowerCase().trim();draw()}});
  const searchWrap=h('div',{class:'files-search-wrap hide'},O.icon('search'),searchInp,
    h('button',{class:'ibtn s',style:{marginLeft:'auto'},onclick:()=>{searchInp.value='';filterQuery='';draw()}},O.icon('x')));
  const toggleSearch=()=>{searchWrap.classList.toggle('hide');if(!searchWrap.classList.contains('hide'))setTimeout(()=>searchInp.focus(),50);else{searchInp.value='';filterQuery='';draw()}};

  const pathInp=h('input',{
    class:'files-path-inp mono',
    placeholder:'Введите путь (напр. /sdcard/Download)...',
    value:S.dir||'/root',
    onkeydown:e=>{if(e.key==='Enter')applyPath(pathInp.value)}
  });
  const pathApplyBtn=h('button',{
    class:'btn sm pri',
    style:{padding:'3px 10px',fontSize:'12px',borderRadius:'8px',marginLeft:'auto',flexShrink:0},
    onclick:()=>applyPath(pathInp.value)
  },'Перейти');

  const pathBar=h('div',{class:'files-path-bar'},
    O.icon('folder'),
    pathInp,
    pathApplyBtn
  );

  const syncPathUi=()=>{
    const d=S.dir||'/root';
    pathInp.value=d;
    titleEl.textContent=O.basename(d)||'/';
  };

  const applyPath=async p=>{
    let target=String(p||'').trim();
    if(!target)target='/root';
    if(target.startsWith('~/'))target='/root/'+target.slice(2);
    target=target.replace(/\/+$/,'');
    if(!target.startsWith('/'))target='/'+target;
    try{
      await O.setDir(target);
      syncPathUi();
      O.toast('Рабочая папка: '+target,1500);
    }catch(e){
      O.toast('Ошибка смены папки: '+e.message,3000);
    }
  };

  root.append(
    h('div',{class:'pane-h'},
      h('button',{class:'ibtn s',title:'Быстрые папки',onclick:()=>O.actions('Быстрые папки',PRESET_DIRS.map(pd=>({icon:pd.icon,label:pd.label,sub:pd.path,fn:()=>applyPath(pd.path)})))},O.icon('folder')),
      titleEl,
      h('button',{class:'ibtn s',title:'Поиск',onclick:toggleSearch},O.icon('search')),
      h('button',{class:'ibtn s',title:'Веб-предпросмотр',onclick:()=>O.openPreview&&O.openPreview(S.dir)},O.icon('globe')),
      h('button',{class:'ibtn s',title:'Новый файл',onclick:()=>newEntry('',false)},O.icon('plus')),
      h('button',{class:'ibtn s',title:'Обновить',onclick:()=>O.refreshFiles(true)},O.icon('refresh'))
    ),
    pathBar,
    searchWrap,
    treeEl
  );
  bus.on('files',O.debounce(()=>O.refreshFiles(false),600));
  bus.on('dir',()=>{exp.clear();cache.clear();treeEl.textContent='';syncPathUi()});
  bus.on('idle',()=>O.refreshFiles(false))};
async function list(p){
  const tries=p==='.'?['.','']:[p];
  for(const t of tries){try{const n=await api('GET','/file?path='+encodeURIComponent(t));cache.set(p,sortN(n));O.kv.set('files:'+S.dir+':'+p,n);return}catch(e){}}
  const c=await O.kv.get('files:'+S.dir+':'+p);if(c)cache.set(p,sortN(c))}
O.refreshFiles=async force=>{titleEl.textContent=O.basename(S.dir)||'/';
  if(force)cache.clear();
  await list('.');for(const p of exp)if(!cache.has(p)||force)await list(p);
  try{const st=await api('GET','/file/status');gst={};(st||[]).forEach(f=>gst[f.path]=f.status);S.gstatus=gst}catch{}
  draw()};
function draw(){
  const fr=document.createDocumentFragment();
  if(filterQuery){
    const matches=[];
    const searchWalk=p=>{(cache.get(p)||[]).forEach(n=>{
      if(n.name.toLowerCase().includes(filterQuery))matches.push(n);
      if(n.type==='directory')searchWalk(n.path);
    })};
    searchWalk('.');
    if(!matches.length){
      fr.append(h('div',{class:'mut',style:{padding:'24px',textAlign:'center'}},'Ничего не найдено по запросу "'+filterQuery+'"'));
    }else{
      matches.forEach(n=>{
        const isDir=n.type==='directory',st=gst[n.path],isHtml=!isDir&&(n.name.endsWith('.html')||n.name.endsWith('.htm'));
        const row=h('div',{class:'tn file-row-modern'+(n.ignored?' ign':'')+(st==='modified'?' m':st==='added'?' a':''),style:{paddingLeft:'12px'}},
          O.fileIcon(n.name,isDir,false),
          h('div',{class:'grow',style:{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',marginLeft:'6px'}},
            h('span',{class:'nm'},n.name),
            h('span',{class:'mut s',style:{display:'block',fontSize:'11px'}},n.path)
          ),
          isHtml?h('button',{class:'ibtn s file-preview-quick-btn',title:'Веб-предпросмотр',onclick:e=>{e.stopPropagation();O.openPreview(absOf(n))}},O.icon('globe')):null,
          st?h('span',{class:'s'},st==='added'?'A':st==='deleted'?'D':'M'):null
        );
        let lp=null,fired=false;
        row.addEventListener('pointerdown',()=>{fired=false;lp=setTimeout(()=>{fired=true;nodeActions(n)},480)});
        ['pointerup','pointerleave','pointermove','pointercancel'].forEach(ev=>row.addEventListener(ev,()=>clearTimeout(lp)));
        row.addEventListener('click',async()=>{if(fired)return;if(isDir){filterQuery='';draw()}else O.openFile(n)});
        fr.append(row);
      });
    }
    treeEl.textContent='';treeEl.append(fr);
    return;
  }
  const walk=(p,depth)=>{(cache.get(p)||[]).forEach(n=>{
    const isDir=n.type==='directory',isOpen=isDir&&exp.has(n.path),st=gst[n.path];
    const isHtml=!isDir&&(n.name.endsWith('.html')||n.name.endsWith('.htm'));
    const row=h('div',{class:'tn file-row-modern'+(n.ignored?' ign':'')+(st==='modified'?' m':st==='added'?' a':''),style:{paddingLeft:(10+depth*14)+'px'}},
      isDir?O.icon(isOpen?'chevD':'chevR'):h('span',{style:{width:'20px',flex:'none'}}),
      O.fileIcon(n.name,isDir,isOpen),
      h('span',{class:'nm grow'},n.name),
      isHtml?h('button',{class:'ibtn s file-preview-quick-btn',title:'Веб-предпросмотр',onclick:e=>{e.stopPropagation();O.openPreview(absOf(n))}},O.icon('globe')):null,
      st?h('span',{class:'s'},st==='added'?'A':st==='deleted'?'D':'M'):null);
    let lp=null,fired=false;
    row.addEventListener('pointerdown',()=>{fired=false;lp=setTimeout(()=>{fired=true;nodeActions(n)},480)});
    ['pointerup','pointerleave','pointermove','pointercancel'].forEach(ev=>row.addEventListener(ev,()=>clearTimeout(lp)));
    row.addEventListener('click',async()=>{if(fired)return;
      if(isDir){if(exp.has(n.path))exp.delete(n.path);else{exp.add(n.path);if(!cache.has(n.path))await list(n.path)}draw()}else O.openFile(n)});
    fr.append(row);if(isOpen)walk(n.path,depth+1)})};
  walk('.',0);treeEl.textContent='';treeEl.append(fr);
  if(!treeEl.firstChild)treeEl.append(h('div',{class:'mut',style:{padding:'24px',textAlign:'center'}},'Файлов пока нет'))}
function nodeActions(n){const isDir=n.type==='directory',abs=absOf(n);
  const isHtml=!isDir&&(n.name.endsWith('.html')||n.name.endsWith('.htm'));
  O.actions(n.name,[
    {label:'Спросить агента об этом',icon:'at',fn:()=>O.addMention(abs,isDir)},
    (isDir||isHtml)?{label:'Веб-предпросмотр (внутри)',icon:'globe',fn:()=>O.openPreview(abs)}:null,
    isDir?{label:'Новый файл здесь',icon:'plus',fn:()=>newEntry(n.path,false)}:null,
    isDir?{label:'Новая папка здесь',icon:'folder',fn:()=>newEntry(n.path,true)}:null,
    {label:'Переименовать',icon:'edit',fn:async()=>{const v=await O.ask('Переименование',null,n.name);if(!v||v===n.name)return;const r=O.native.fs('rename',abs,v);r.ok?O.refreshFiles(true):O.toast(r.err||'Не удалось')}},
    {label:'Копировать путь',icon:'copy',fn:()=>O.native.copy(abs)},
    {label:'Удалить',icon:'trash',danger:true,fn:async()=>{if(await O.confirm('Удалить '+n.name+'?','Это действие нельзя отменить.','Удалить',true)){const r=O.native.fs('delete',abs);r.ok?O.refreshFiles(true):O.toast(r.err||'Не удалось')}}}].filter(Boolean))}
async function newEntry(dirRel,isDir){const name=await O.ask(isDir?'Новая папка':'Новый файл','Название');if(!name)return;
  const base=dirRel&&dirRel!=='.'?S.dir+'/'+dirRel:S.dir;const r=O.native.fs(isDir?'mkdir':'create',base+'/'+name);
  if(!r.ok)return O.toast(r.err||'Не удалось');if(dirRel)exp.add(dirRel);O.refreshFiles(true)}

// ---- viewer / editor ----
O.openFile=async n=>{const rel=typeof n==='string'?n:n.path,abs=typeof n==='string'?(n.startsWith('/')?n:S.dir+'/'+n):absOf(n);
  const nm=O.basename(abs),body=h('div',{class:'file-preview'},'Загрузка...');
  const s=O.sheet(nm,body,{full:true});
  s.box.classList.add('file-sheet');
  let text=null,editing=false,img=null,error='';
  const paint=()=>{
    const bar=h('div',{class:'file-bottom-bar',role:'group','aria-label':'Действия с файлом'});
    const action=(icon,label,onclick)=>bar.append(h('button',{class:'btn sm',onclick},O.icon(icon),label));
    let view;
    if(editing){
      const ta=h('textarea',{class:'editor',spellcheck:'false'});ta.value=text;view=ta;
      action('check','Сохранить',()=>{
        const r=O.native.writeText(abs,ta.value);
        if(!r.ok)return O.toast(r.err||'Не удалось сохранить');
        text=ta.value;editing=false;paint();O.toast('Сохранено',1200);O.refreshFiles(false)});
      action('x','Отмена',()=>{editing=false;paint()});
      action('copy','Копировать',()=>O.native.copy(ta.value));
    }else if(img){
      view=h('div',{class:'file-preview-stage'},h('img',{src:img,alt:nm,style:{maxWidth:'100%',borderRadius:'12px'}}));
      action('maximize','Открыть',()=>O.openImageLightbox(img,nm,nm));
      action('download','Скачать',()=>O.native.saveImage(img,nm));
      action('share','Поделиться',()=>O.native.shareImage(img,nm));
    }else if(text!=null){
      view=O.codeView(text,abs);
      action('edit','Редактировать',()=>{editing=true;paint()});
      if(/\.html?$/i.test(abs))action('globe','Веб-предпросмотр',()=>O.openPreview(abs));
      action('copy','Копировать',()=>O.native.copy(text));
    }else view=h('div',{class:'file-preview-stage mut'},error||'Бинарный файл — не отображается');
    if(!editing)action('at','Спросить агента',()=>O.addMention(abs,false)||s.close());
    action('copy','Копировать путь',()=>O.native.copy(abs));
    body.replaceChildren(view,bar)};
  try{const r=await api('GET','/file/content?path='+encodeURIComponent(rel));
    if(r.encoding==='base64'){if((r.mimeType||'').startsWith('image/'))img='data:'+r.mimeType+';base64,'+r.content}
    else if(r.type!=='binary'&&typeof r.content==='string')text=r.content}
  catch(e){const r=O.native.readText(abs);if(r.ok)text=r.text;else error='Не удаётся открыть файл: '+(e.message||'')}
  paint()};

// ---- changes ----
let chEl,chMode='session',chList;
O.changesInit=root=>{
  chList=h('div',{style:{flex:1,overflow:'auto',padding:'6px 8px'}});
  const seg=h('div',{class:'seg',style:{margin:'8px 10px'}},h('button',{class:'on',onclick:e=>{chMode='session';mark(e.target);O.refreshChanges()}},'Эта сессия'),h('button',{onclick:e=>{chMode='git';mark(e.target);O.refreshChanges()}},'Статус Git'));
  const mark=b=>{seg.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b))};
  root.append(seg,chList);
  bus.on('diff',sid=>{if(sid===S.sid)O.refreshChanges(true)});bus.on('open',()=>O.refreshChanges(true));bus.on('files',O.debounce(()=>O.refreshChanges(false),800))};
O.changesCount=()=>(S.diffs[S.sid]||[]).length;
O.refreshChanges=async local=>{chList.textContent='';
  if(chMode==='session'){const d=S.diffs[S.sid]||[];
    if(!d.length)chList.append(h('div',{class:'mut',style:{padding:'24px',textAlign:'center'}},'В этой сессии пока нет изменений'));
    d.forEach(f=>chList.append(h('button',{class:'li',onclick:()=>showDiff(f)},O.fileIcon(O.basename(f.file)),h('div',{class:'t'},h('b',null,O.basename(f.file)),h('span',null,O.dirname(f.file)==='.'?'':O.dirname(f.file))),
      h('span',{class:'s ok'},'+'+(f.additions||0)),h('span',{class:'s err'},'-'+(f.deletions||0)))))}
  else{let st=[];try{st=await api('GET','/file/status')}catch{}
    if(!st.length)chList.append(h('div',{class:'mut',style:{padding:'24px',textAlign:'center'}},'Рабочее дерево чистое'));
    st.forEach(f=>chList.append(h('button',{class:'li',onclick:()=>showGit(f)},O.fileIcon(O.basename(f.path)),h('div',{class:'t'},h('b',null,O.basename(f.path)),h('span',null,f.status+'  '+O.dirname(f.path))),
      h('span',{class:'s ok'},'+'+(f.added||0)),h('span',{class:'s err'},'-'+(f.removed||0)))))}
  O.updateBadges&&O.updateBadges()};
function showDiff(f){const b=h('div');
  if(typeof f.before==='string'||typeof f.after==='string')b.append(O.diffEl(O.diffOps(f.before||'',f.after||''),3));
  else if(typeof f.diff==='string'||typeof f.patch==='string')b.append(O.unifiedEl(f.diff||f.patch));
  else b.append(h('div',{class:'mut'},'Diff недоступен'));
  O.sheet(f.file,b,{full:true})}
async function showGit(f){const b=h('div',null,h('div',{class:'mut'},'Загрузка...'));O.sheet(f.path,b,{full:true});
  try{const r=await api('GET','/file/content?path='+encodeURIComponent(f.path));b.textContent='';
    if(typeof r.diff==='string'&&r.diff)b.append(O.unifiedEl(r.diff));
    else if(r.patch&&r.patch.hunks)b.append(O.unifiedEl(r.patch.hunks.map(x=>'@@ -'+x.oldStart+','+x.oldLines+' +'+x.newStart+','+x.newLines+' @@\n'+x.lines.join('\n')).join('\n')));
    else b.append(O.codeView(r.content||'',f.path))}catch(e){b.textContent=e.message}}
})();
