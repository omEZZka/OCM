(function(){
const O=window.OCM,h=O.h,S=O.S;
// In-app text browser: tabs, address bar, history, bookmarks, downloads, action log and a
// manual/agent takeover switch. The AGENT drives its own browser through the `browse` CLI
// (tools/browse/browse); this UI is the human side, and both meet at ~/.browse/mode.json:
// in "manual" mode the CLI refuses to act, in "agent" mode this UI locks itself.
const KEY_TABS='browser.tabs', KEY_BM='browser.bookmarks', KEY_LOG='browser.log', KEY_MODE='browser.mode';
const MODE_FILE='/root/.browse/mode.json';
let pane=null, rootEl=null, toolbar=null, addr=null, content=null, tabsEl=null, logEl=null, modeEl=null, metaEl=null, logPanel=null, bmBtn=null;
let tabs=[], active=0, logRows=[], logOpen=false;
const pages=new Map();

const tr=(en,ru)=>O.tr(en,ru);
const load=()=>{
  tabs=O.store.get(KEY_TABS,[]);
  if(!Array.isArray(tabs)||!tabs.length)tabs=[{id:'t1',title:tr('New tab','Новая вкладка'),url:'',hist:[],idx:-1}];
  active=Math.max(0,Math.min(O.store.get('browser.active',0)|0,tabs.length-1));
  for(const t of tabs)t.idx=Math.min(t.idx,t.hist.length-1);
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
  if(logOpen)paintLog();persist();
};

const cur=()=>tabs[active]||tabs[0];
const normUrl=u=>{
  u=String(u||'').trim();
  if(!u)return'';
  if(/^localhost(:\d+)?(\/|$)/i.test(u))return 'http://'+u;
  if(!/^[a-z][a-z0-9+.-]*:/i.test(u)){
    if(/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u)||u.startsWith('localhost'))u='https://'+u;
    else return 'https://www.bing.com/search?q='+encodeURIComponent(u);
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
  container.addEventListener('click',e=>{
    const a=e.target.closest('a[href]');if(!a)return;
    e.preventDefault();
    try{loadUrl(new URL(a.getAttribute('href'),pageUrl).href)}catch(_){}
  });
  container.querySelectorAll('img[src]').forEach(im=>{
    try{im.loading='lazy';im.decoding='async';im.src=new URL(im.getAttribute('src'),pageUrl).href}catch(_){im.remove()}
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

function display(t,res){
  renderPage(res);content.scrollTop=t.scroll||0;
  addr.value=t.url;
  setMeta((res.status||'ERR')+' · '+prettyUrl(t.url),res.ok?'ok':'err');
}
function showTab(){
  const t=cur();paintBm();
  rootEl.classList.toggle('loading',!!t.request);
  if(t.request){content.textContent='';addr.value=t.request.url;setMeta(tr('Loading…','Загрузка…'));return}
  if(!t.url)return startPage();
  if(pages.has(t))return display(t,pages.get(t));
  content.textContent='';loadUrl(t.url,{push:false});
}
const loadUrl=async(url,opt)=>{
  opt=opt||{};
  if(!/^https?:\/\//i.test(url))return O.toast(tr('Use HTTP or HTTPS','Нужен адрес HTTP или HTTPS'));
  const t=cur();
  const request=t.request={url};addr.value=url;rootEl.classList.add('loading');
  setMeta(tr('Loading…','Загрузка…')+' '+prettyUrl(url));
  try{
    let res;
    if(opt.method&&opt.method!=='GET'){
      const r=await O.extFetch(url,{method:opt.method,body:opt.body,headers:opt.headers||{},timeout:30000});
      res={url,status:r.status,ct:r.ct,text:r.text,ok:r.ok};
    }else{
      res=await fetchPage(url);
    }
    if(t.request!==request||!tabs.includes(t))return;
    if(opt.push!==false){
      if(t.idx<t.hist.length-1)t.hist=t.hist.slice(0,t.idx+1);
      t.hist.push(url);if(t.hist.length>60)t.hist.shift();t.idx=t.hist.length-1;
    }else if(opt.idx!=null)t.idx=opt.idx;
    t.url=url;
    const titleMatch=/^\s*</.test(res.text||'')?(res.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]:'';
    t.title=(titleMatch?decodeEnt(titleMatch).trim().slice(0,60):'')||prettyUrl(url)||url;
    t.scroll=0;pages.delete(t);pages.set(t,res);
    while(pages.size>3){const oldest=[...pages.keys()].find(x=>x!==cur()&&x!==t);pages.delete(oldest)}
    if(t===cur()){display(t,res);paintBm()}
    paintTabs();logAdd(res.ok?'open':'error',url);
  }catch(e){
    if(t.request!==request||!tabs.includes(t))return;
    logAdd('error',url+' · '+(e.message||e));
    if(t!==cur())return;
    content.textContent='';
    content.append(h('div',{class:'brw-error'},h('div',{class:'brw-error-ico'},O.icon('alert')),h('b',null,tr('Request failed','Запрос не удался')),h('div',{class:'mut s'},String(e.message||e))));
    setMeta(tr('Error','Ошибка'),'err');
  }finally{if(t.request===request){delete t.request;if(cur()===t)rootEl.classList.remove('loading')}}
};
const decodeEnt=s=>{try{return new DOMParser().parseFromString(String(s),'text/html').documentElement.textContent}catch(_){return String(s)}};

const navBack=()=>{const t=cur();if(t.idx<=0)return O.toast(tr('No history','История пуста'),1200);loadUrl(t.hist[t.idx-1],{push:false,idx:t.idx-1})};
const navFwd=()=>{const t=cur();if(t.idx>=t.hist.length-1)return;loadUrl(t.hist[t.idx+1],{push:false,idx:t.idx+1})};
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
      if(i===active)return;
      cur().scroll=content.scrollTop;active=i;persist();paintTabs();showTab();
    }},
      h('span',{class:'brw-tab-t'},t.title||tr('New tab','Новая вкладка')),
      h('button',{class:'brw-tab-x',onclick:e=>{
        e.stopPropagation();const wasActive=t===cur();pages.delete(t);tabs.splice(i,1);
        if(i<active)active--;
        if(!tabs.length)tabs.push({id:'t'+Date.now().toString(36),title:tr('New tab','Новая вкладка'),url:'',hist:[],idx:-1});
        if(active>=tabs.length)active=tabs.length-1;
        persist();paintTabs();
        if(wasActive)showTab();
      }},O.icon('x'))));
  });
  tabsEl.querySelector('.on')?.scrollIntoView({block:'nearest',inline:'nearest'});
};
const newTab=()=>{
    cur().scroll=content.scrollTop;
    tabs.push({id:'t'+Date.now().toString(36),title:tr('New tab','Новая вкладка'),url:'',hist:[],idx:-1});
    active=tabs.length-1;persist();paintTabs();showTab();
    try{addr.focus()}catch(_){}
};

const paintBm=()=>{
  if(!bmBtn)return;
  const u=cur().url,on=!!u&&O.store.get(KEY_BM,[]).includes(u);
  bmBtn.classList.toggle('on',on);
  bmBtn.title=on?tr('Remove bookmark','Убрать закладку'):tr('Bookmark','В закладки');
};

const paintLog=()=>{
  if(!logEl||!logOpen)return;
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
    enterkeyhint:'go',onkeydown:e=>{if(e.key==='Enter'&&!e.isComposing){const u=normUrl(addr.value);if(u){addr.blur();loadUrl(u)}}}});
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
    const t=cur(),page=pages.get(t),dir=(S.dir||'/root')+'/downloads';
    const items=[
      {label:tr('Bookmarks','Закладки'),icon:'star',fn:()=>{
        O.actions(tr('Bookmarks','Закладки'),bms.length
          ?bms.map(u=>({label:prettyUrl(u).slice(0,80),icon:'globe',fn:()=>loadUrl(u)})).concat([{label:tr('Clear bookmarks','Очистить закладки'),icon:'trash',danger:true,fn:()=>{O.store.set(KEY_BM,[]);paintBm();O.toast(tr('Cleared','Очищено'))}}])
          :[{label:tr('No bookmarks','Закладок нет'),icon:'info',fn:()=>{}}]);
      }},
      {label:tr('Save page','Сохранить страницу'),icon:'down',fn:()=>{
        const name=(t.title||'page').replace(/[^\wа-яё.-]+/gi,'_').slice(0,40)+'-'+Date.now()+'.html';
        O.confirm(tr('Save page?','Сохранить страницу?'),dir+'/'+name,tr('Save','Сохранить')).then(ok=>{
          if(!ok)return;
          const w=O.native.writeText(dir+'/'+name,page.text||'');
          if(w&&w.ok){O.toast(tr('Saved: ','Сохранено: ')+dir+'/'+name,2500);logAdd('download',dir+'/'+name)}
          else O.toast((w&&w.err)||tr('Save failed','Не удалось сохранить'),2500);
        }).catch(e=>O.toast(String(e.message||e),2500));
      }},
      {label:tr('Downloads','Загрузки'),icon:'folder',fn:()=>O.openFileManager(dir)},
      {label:logOpen?tr('Hide log','Скрыть журнал'):tr('Action log','Журнал действий'),icon:'list',fn:()=>{logOpen=!logOpen;paintLog();logPanel.classList.toggle('hide',!logOpen)}},
      {label:tr('Clear log','Очистить журнал'),icon:'trash',danger:true,disabled:!logRows.length,fn:()=>{logRows=[];paintLog();persist()}},
      {label:tr('Close all tabs','Закрыть все вкладки'),icon:'x',danger:true,fn:()=>{
        pages.clear();tabs=[{id:'t1',title:tr('New tab','Новая вкладка'),url:'',hist:[],idx:-1}];active=0;showTab();persist();paintTabs();
      }}
    ];
    items[1].disabled=!page?.ok||!!t.request;
    const action=item=>h('button',{class:'brw-action',disabled:item.disabled,onclick:async()=>{
      sheet.close();
      if(item.danger&&!await O.confirm(item.label+'?','',item.label,true))return;
      item.fn();
    }},O.icon(item.icon),h('span',null,item.label));
    const history=t.hist.slice().reverse();
    const sheet=O.sheet(tr('Browser','Браузер'),h('div',{class:'brw-menu'},
      h('div',{class:'brw-current'},O.icon('globe'),h('div',null,h('b',null,t.title),h('small',null,prettyUrl(t.url)||'Bing'))),
      h('div',{class:'brw-grid'},action({label:tr('New tab','Новая вкладка'),icon:'plus',fn:newTab}),action(items[0]),
        action({label:tr('History','История'),icon:'list',disabled:!history.length,fn:()=>O.actions(tr('History','История'),history.map((u,i)=>({label:prettyUrl(u),icon:'globe',fn:()=>loadUrl(u,{push:false,idx:history.length-1-i})})))}),action(items[2])),
      h('div',{class:'brw-group'},action(items[1]),action(items[3])),
      h('div',{class:'brw-group brw-danger'},action(items[4]),action(items[5]))));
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
  rootEl.append(h('div',{class:'brw-tabsbar'},tabsEl,h('button',{class:'brw-newtab',title:tr('New tab','Новая вкладка'),onclick:newTab},O.icon('plus'))),toolbar,h('div',{class:'brw-progress'},h('i')),content,logPanel,statusbar);
  pane.append(rootEl);
  paintTabs();showTab();paintMode();
};

O.browserApi={load:url=>{O.setTab('browser');loadUrl(normUrl(url))},tabs:()=>tabs.map(t=>t.url),mode};
})();
