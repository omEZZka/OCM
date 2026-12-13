(function(){
const O=window.OCM,h=O.h,S=O.S;
// In-app text browser: tabs, address bar, history, bookmarks, downloads, action log and a
// manual/agent takeover switch. The AGENT drives its own browser through the `browse` CLI
// (tools/browse/browse); this UI is the human side, and both meet at ~/.browse/mode.json:
// in "manual" mode the CLI refuses to act, in "agent" mode this UI locks itself.
const KEY_TABS='browser.tabs', KEY_BM='browser.bookmarks', KEY_LOG='browser.log', KEY_MODE='browser.mode';
const MODE_FILE='/root/.browse/mode.json';
let pane=null, rootEl=null, toolbar=null, addr=null, content=null, tabsEl=null, logEl=null, modeEl=null, metaEl=null, logPanel=null, bmBtn=null;
let tabs=[], active=0, logRows=[], busy=false, logOpen=false;

const tr=(en,ru)=>O.tr(en,ru);
const load=()=>{
  tabs=O.store.get(KEY_TABS,[]);
  if(!Array.isArray(tabs)||!tabs.length)tabs=[{id:'t1',title:tr('New tab','Новая вкладка'),url:'',hist:[],idx:-1}];
  active=Math.min(O.store.get('browser.active',0)||0,tabs.length-1);
  logRows=O.store.get(KEY_LOG,[]);
};
const persist=()=>{
  O.store.set(KEY_TABS,tabs.map(t=>({id:t.id,title:t.title,url:t.url,hist:t.hist.slice(-60),idx:t.idx})));
  O.store.set('browser.active',active);
  O.store.set(KEY_LOG,logRows.slice(-120));
};
const mode=()=>O.store.get(KEY_MODE,'manual');
const setMode=m=>{
  O.store.set(KEY_MODE,m);
  try{O.native.writeText(MODE_FILE,JSON.stringify({mode:m,at:Date.now()}))}catch(_){}
  paintMode();
};
const logAdd=(action,detail)=>{
  logRows.push({at:Date.now(),action,detail:String(detail||'').slice(0,300)});
  if(logRows.length>120)logRows=logRows.slice(-120);
  paintLog();persist();
};

const cur=()=>tabs[active]||tabs[0];
const normUrl=(u,base)=>{
  u=String(u||'').trim();
  if(!u)return'';
  if(base){try{u=new URL(u,base).href}catch(_){}}
  if(!/^[a-z][a-z0-9+.-]*:/i.test(u)){
    if(/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u)||u.startsWith('localhost'))u='https://'+u;
    else return 'https://html.duckduckgo.com/html/?q='+encodeURIComponent(u);
  }
  return u;
};
const prettyUrl=u=>String(u||'').replace(/^https?:\/\//,'').replace(/\/$/,'');

const fetchPage=async url=>{
  if(window.OC&&OC.extHttp){
    const r=await O.extFetch(url,{timeout:30000,headers:{'Accept':'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8'}});
    return {url:url,status:r.status,ct:r.ct||'',text:r.text||'',ok:r.ok};
  }
  const r=await O.api('GET','/fetch?url='+encodeURIComponent(url),null,{timeout:30000}).catch(()=>({error:'no network bridge'}));
  if(r&&r.error)return {url,status:0,ct:'',text:'',ok:false,error:r.error};
  return {url,status:200,ct:'text/html',text:String(r||''),ok:true};
};

const decorate=(container,pageUrl)=>{
  container.querySelectorAll('a[href]').forEach(a=>{
    let abs='';try{abs=new URL(a.getAttribute('href'),pageUrl).href}catch(_){ return }
    a.dataset.abs=abs;
    a.addEventListener('click',e=>{e.preventDefault();loadUrl(abs)});
  });
  container.querySelectorAll('img[src]').forEach(im=>{
    try{im.src=new URL(im.getAttribute('src'),pageUrl).href}catch(_){im.remove()}
  });
  container.querySelectorAll('form').forEach((f,fi)=>{
    f.addEventListener('submit',async e=>{
      e.preventDefault();
      const fd=new FormData(f);
      const action=(()=>{try{return new URL(f.getAttribute('action')||pageUrl,pageUrl).href}catch(_){return pageUrl}})();
      const method=(f.getAttribute('method')||'GET').toUpperCase();
      logAdd('submit','form '+fi+' '+method+' '+action);
      if(method==='GET'){
        const u=new URL(action);fd.forEach((v,k)=>u.searchParams.set(k,v));loadUrl(u.href);
      }else{
        const body=[...fd.entries()].map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&');
        await loadUrl(action,{method:'POST',body,headers:{'Content-Type':'application/x-www-form-urlencoded'}});
      }
    });
  });
};

const setMeta=(text,kind)=>{
  if(!metaEl)return;
  metaEl.textContent=text||'';
  metaEl.className='brw-meta mut s'+(kind?' '+kind:'');
};

const renderPage=(res)=>{
  content.textContent='';
  const ct=(res.ct||'').toLowerCase();
  const isHtml=ct.includes('html')||/^\s*</.test(res.text||'');
  if(!res.ok&&!res.text){
    content.append(h('div',{class:'brw-error'},
      h('div',{class:'brw-error-ico'},O.icon('alert')),
      h('b',null,tr('Could not load the page','Не удалось загрузить страницу')),
      h('div',{class:'mut s'},res.error||('HTTP '+(res.status||'?'))),
      h('div',{class:'mut s mono brw-error-u'},res.url)));
    return;
  }
  const doc=h('div',{class:'brw-doc'});
  if(!isHtml){
    doc.append(h('pre',{class:'brw-pre'},String(res.text||'').slice(0,400000)));
    content.append(doc);
    return;
  }
  const box=h('div',{class:'brw-page'});
  try{
    box.innerHTML=DOMPurify.sanitize(res.text||'',{
      FORBID_TAGS:['script','style','iframe','object','embed','link','meta','base','video','audio'],
      FORBID_ATTR:['onerror','onload','onclick','onfocus','onmouseover','srcdoc'],
      ADD_ATTR:['target']
    });
  }catch(_){
    box.append(h('pre',{class:'brw-pre'},String(res.text||'').slice(0,200000)));
  }
  decorate(box,res.url);
  doc.append(box);
  content.append(doc);
};

const loadUrl=async(url,opt)=>{
  opt=opt||{};
  if(busy)return;
  const t=cur();
  busy=true;rootEl.classList.add('loading');
  setMeta(tr('Loading…','Загрузка…')+' '+prettyUrl(url));
  try{
    let res;
    if(opt.method&&opt.method!=='GET'){
      const r=await O.extFetch(url,{method:opt.method,body:opt.body,headers:opt.headers||{},timeout:30000});
      res={url,status:r.status,ct:r.ct,text:r.text,ok:r.ok};
    }else{
      res=await fetchPage(url);
    }
    if(opt.push!==false){
      if(t.idx<t.hist.length-1)t.hist=t.hist.slice(0,t.idx+1);
      t.hist.push(url);t.idx=t.hist.length-1;
    }
    t.url=url;
    const titleMatch=/^\s*</.test(res.text||'')?(res.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]:'';
    t.title=(titleMatch?decodeEnt(titleMatch).trim().slice(0,60):'')||prettyUrl(url)||url;
    renderPage(res);
    addr.value=url;
    setMeta((res.status||'ERR')+' · '+prettyUrl(res.url),(res.ok?'ok':'err'));
    paintTabs();paintBm();persist();
    content.scrollTop=0;
  }catch(e){
    content.textContent='';
    content.append(h('div',{class:'brw-error'},h('div',{class:'brw-error-ico'},O.icon('alert')),h('b',null,tr('Request failed','Запрос не удался')),h('div',{class:'mut s'},String(e.message||e))));
    setMeta(tr('Error','Ошибка'),'err');
    logAdd('error',url+' · '+(e.message||e));
  }finally{busy=false;rootEl.classList.remove('loading')}
};
const decodeEnt=s=>{try{return new DOMParser().parseFromString(String(s),'text/html').documentElement.textContent}catch(_){return String(s)}};

const navBack=()=>{const t=cur();if(t.idx<=0)return O.toast(tr('No history','История пуста'),1200);t.idx--;loadUrl(t.hist[t.idx],{push:false})};
const navFwd=()=>{const t=cur();if(t.idx>=t.hist.length-1)return;t.idx++;loadUrl(t.hist[t.idx],{push:false})};
const navReload=()=>{const t=cur();if(t.url)loadUrl(t.url,{push:false});else startPage()};

const startPage=()=>{
  content.textContent='';
  const bms=O.store.get(KEY_BM,[]);
  content.append(h('div',{class:'brw-start'},
    h('div',{class:'brw-start-logo'},O.icon('globe')),
    h('b',{class:'brw-start-t'},tr('Browser','Браузер')),
    h('div',{class:'mut s'},tr('Type an address or a search query above','Введите адрес или поисковый запрос выше')),
    bms.length?h('div',{class:'brw-start-bm'},bms.slice(-8).reverse().map(u=>h('button',{class:'chip',onclick:()=>loadUrl(u)},O.icon('star'),prettyUrl(u).slice(0,38)))):null));
  setMeta('');
  addr.value='';
};

const paintTabs=()=>{
  tabsEl.textContent='';
  tabs.forEach((t,i)=>{
    tabsEl.append(h('div',{class:'brw-tab'+(i===active?' on':''),onclick:()=>{
      active=i;persist();paintTabs();
      if(t.url)loadUrl(t.url,{push:false});else startPage();
    }},
      h('span',{class:'brw-tab-t'},t.title||tr('New tab','Новая вкладка')),
      h('button',{class:'brw-tab-x',onclick:e=>{
        e.stopPropagation();tabs.splice(i,1);
        if(!tabs.length)tabs.push({id:'t'+Date.now().toString(36),title:tr('New tab','Новая вкладка'),url:'',hist:[],idx:-1});
        if(active>=tabs.length)active=tabs.length-1;
        persist();paintTabs();
        if(cur().url)loadUrl(cur().url,{push:false});else startPage();
      }},O.icon('x'))));
  });
  tabsEl.append(h('button',{class:'brw-newtab',onclick:()=>{
    tabs.push({id:'t'+Date.now().toString(36),title:tr('New tab','Новая вкладка'),url:'',hist:[],idx:-1});
    active=tabs.length-1;persist();paintTabs();startPage();
    try{addr.focus()}catch(_){}
  }},O.icon('plus')));
};

const paintBm=()=>{
  if(!bmBtn)return;
  const u=cur().url,on=!!u&&O.store.get(KEY_BM,[]).includes(u);
  bmBtn.classList.toggle('on',on);
  bmBtn.title=on?tr('Remove bookmark','Убрать закладку'):tr('Bookmark','В закладки');
};

const paintLog=()=>{
  if(!logEl)return;
  logEl.textContent='';
  logRows.slice(-40).reverse().forEach(r=>{
    logEl.append(h('div',{class:'brw-log-row'},
      h('span',{class:'brw-log-t'},new Date(r.at).toLocaleTimeString()),
      h('span',{class:'brw-log-a'},r.action),
      h('span',{class:'brw-log-d'},r.detail)));
  });
  if(!logRows.length)logEl.append(h('div',{class:'mut s',style:{padding:'6px'}},tr('No actions yet','Действий пока нет')));
};

const paintMode=()=>{
  if(!modeEl)return;
  const m=mode();
  modeEl.textContent='';
  [['manual','user',tr('Manual','Вручную')],['agent','bot',tr('Agent','Агент')]].forEach(([v,ic,lbl])=>{
    modeEl.append(h('button',{class:'brw-seg-btn'+(m===v?' on':''),'data-mode':v,onclick:()=>setMode(v)},O.icon(ic),h('span',null,lbl)));
  });
  if(toolbar){
    const lock=m==='agent';
    addr.disabled=lock;
    toolbar.querySelectorAll('button,input').forEach(b=>{if(!b.dataset.mode)b.disabled=lock;});
    content.classList.toggle('brw-locked',lock);
    if(lock)setMeta(tr('Agent controls the browser','Браузером управляет агент'));
  }
};

O.browserInit=p=>{
  pane=p;rootEl=h('div',{id:'browser-root'});
  load();
  addr=h('input',{class:'brw-addr',type:'text',placeholder:tr('Address or search…','Адрес или поиск…'),spellcheck:'false',
    onkeydown:e=>{if(e.key==='Enter'){const u=normUrl(addr.value,cur().url);if(u)loadUrl(u)}}});
  const iconBtn=(ic,title,fn)=>h('button',{class:'brw-ibtn',title,onclick:fn},O.icon(ic));
  bmBtn=h('button',{class:'brw-addr-act',title:tr('Bookmark','В закладки'),onclick:()=>{
    const u=cur().url;if(!u)return;
    const list=O.store.get(KEY_BM,[]);const i=list.indexOf(u);
    if(i>=0)list.splice(i,1);else list.push(u);
    O.store.set(KEY_BM,list);paintBm();
    O.toast(i>=0?tr('Bookmark removed','Закладка удалена'):tr('Bookmarked','Добавлено в закладки'),1400);
    logAdd('bookmark',u);
  }},O.icon('star'));
  const openMenu=()=>{
    const bms=O.store.get(KEY_BM,[]);
    O.actions(tr('Browser','Браузер'),[
      {label:tr('Bookmarks','Закладки'),icon:'star',fn:()=>{
        O.actions(tr('Bookmarks','Закладки'),bms.length
          ?bms.map(u=>({label:prettyUrl(u).slice(0,80),icon:'globe',fn:()=>loadUrl(u)})).concat([{label:tr('Clear bookmarks','Очистить закладки'),icon:'trash',danger:true,fn:()=>{O.store.set(KEY_BM,[]);paintBm();O.toast(tr('Cleared','Очищено'))}}])
          :[{label:tr('No bookmarks','Закладок нет'),icon:'info',fn:()=>{}}]);
      }},
      {label:tr('Save page','Сохранить страницу'),icon:'down',fn:()=>{
        const t=cur();if(!t.url)return;
        const name=(t.title||'page').replace(/[^\w.-]+/g,'_').slice(0,40)+'.html';
        const dir=(S.dir||'/root')+'/downloads';
        fetchPage(t.url).then(r=>{
          const w=O.native.writeText(dir+'/'+name,r.text||'');
          if(w&&w.ok){O.toast(tr('Saved: ','Сохранено: ')+dir+'/'+name,2500);logAdd('download',dir+'/'+name)}
          else O.toast((w&&w.err)||tr('Save failed','Не удалось сохранить'),2500);
        }).catch(e=>O.toast(String(e.message||e),2500));
      }},
      {label:tr('Downloads folder','Папка загрузок'),icon:'folder',fn:()=>{O.setTab('files');setTimeout(()=>{try{O.openDirRel&&O.openDirRel('downloads')}catch(_){}},300)}},
      {label:tr('Action log','Журнал действий'),icon:'list',fn:()=>{logOpen=!logOpen;logPanel.classList.toggle('hide',!logOpen)}},
      {label:tr('Clear log','Очистить журнал'),icon:'trash',fn:()=>{logRows=[];paintLog();persist()}},
      {label:tr('Close all tabs','Закрыть все вкладки'),icon:'x',danger:true,fn:()=>{
        tabs=[{id:'t1',title:tr('New tab','Новая вкладка'),url:'',hist:[],idx:-1}];active=0;startPage();persist();paintTabs();
      }}
    ]);
  };
  const menuBtn=iconBtn('dots',tr('Menu','Меню'),openMenu);

  toolbar=h('div',{class:'brw-toolbar'},
    h('div',{class:'brw-navgroup'},
      iconBtn('chevL',tr('Back','Назад'),navBack),
      iconBtn('chevR',tr('Forward','Вперёд'),navFwd),
      iconBtn('refresh',tr('Reload','Обновить'),navReload)),
    h('div',{class:'brw-addrwrap'},
      h('span',{class:'brw-addr-ico'},O.icon('globe')),
      addr,
      bmBtn),
    menuBtn);

  tabsEl=h('div',{class:'brw-tabs'});
  content=h('div',{class:'brw-content'});
  logEl=h('div',{class:'brw-log'});
  logPanel=h('div',{class:'brw-logpanel hide'},h('div',{class:'brw-log-head'},h('b',null,tr('Action log','Журнал действий')),h('button',{class:'ibtn s',onclick:()=>{logOpen=false;logPanel.classList.add('hide')}},O.icon('x'))),logEl);
  modeEl=h('div',{class:'brw-seg'});
  metaEl=h('span',{class:'brw-meta mut s'});
  const statusbar=h('div',{class:'brw-statusbar'},modeEl,h('span',{class:'grow'}),metaEl);
  rootEl.append(h('div',{class:'brw-tabsbar'},tabsEl),toolbar,h('div',{class:'brw-progress'},h('i')),content,logPanel,statusbar);
  pane.append(rootEl);
  paintTabs();paintMode();paintLog();paintBm();
  const t=cur();if(t.url){addr.value=t.url;loadUrl(t.url,{push:false})}else startPage();
};

O.browserApi={load:url=>{O.setTab('browser');loadUrl(normUrl(url))},tabs:()=>tabs.map(t=>t.url),mode};
})();