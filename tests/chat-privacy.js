// NODE_PATH=/tmp/opencode/node_modules node --test tests/chat-privacy.js
// Synthetic markers only: never use real private content as test fixtures.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
const source=fs.readFileSync(require.resolve('../app/src/main/assets/ui/js/chat.js'),'utf8');
function fixture(){
  const {window}=parseHTML('<html><body><main></main></body></html>'),{document}=window;
  const events={},messages=[],jobs=[];
  function h(tag,attrs,...kids){const el=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(v==null||v===false)continue;if(k.startsWith('on'))el[k]=v;else el.setAttribute(k,v===true?'':v)}el.append(...kids.flat().filter(v=>v!=null));return el}
  const S={sid:'test',sessions:[],status:{test:{type:'busy'}},opts:{thinking:true,reveal:false,anim:false}};
  const saved=new Map();
  const O=window.OCM={S,h,child:()=>null,visibleMsgs:()=>messages,bus:{on:(k,f)=>events[k]=f},
    tr:(en,ru)=>ru,icon:()=>h('i'),fmtK:String,basename:String,mdInto:(el,s)=>el.textContent=s,
    store:{get:(k,d)=>saved.has(k)?saved.get(k):d,set:(k,v)=>saved.set(k,v)}};
  const setup=`msgsEl=document.querySelector('main');statusEl=h('div');jumpEl=h('button');bindMessages();O.testExport=exportSessionMd;renderDock=renderRevert=renderTodos=updateSend=updateChips=()=>{};`;
  assert(source.includes('O.chat={'),'chat harness injection point changed');
  vm.runInNewContext(source.replace('O.chat={',setup+'O.chat={'),{window,document,performance,
    requestAnimationFrame:f=>jobs.push(f),setTimeout:f=>{jobs.push(f);return f},clearTimeout(){}});
  function add(parts){const m={info:{id:String(messages.length),role:'assistant',time:{created:1}},parts};messages.push(m);events.msg(S.sid,m);flush();return m}
  function flush(){for(let n=0;jobs.length&&n<100;n++)jobs.splice(0).forEach(f=>f())}
  return {O,S,document,events,add,flush};
}
for(const field of ['text','reasoning','thinking'])test('private reasoning '+field+' never enters DOM, including expansion and stream',()=>{
  const f=fixture(),marker='PRIVATE_FIXTURE_'+field;
  const p={id:'private',type:'reasoning',[field]:marker,time:{start:1}};
  const m=f.add([p,{id:'public',type:'text',text:'PUBLIC_FIXTURE'}]);
  const safe=()=>{assert(!f.document.body.innerHTML.includes(marker),'private marker reached DOM');assert(f.document.body.textContent.includes('PUBLIC_FIXTURE'))};
  safe();for(const toggle of f.document.querySelectorAll('summary, .think button'))toggle.click();f.flush();safe();
  p[field]+='_DELTA';f.events.part('test',m,p);f.flush();safe();
  p.time.end=2;f.events.part('test',m,p);f.flush();f.O.chat.renderAll();safe();
});
test('copy and share Markdown omit private reasoning and analysis',()=>{
  const f=fixture();
  f.add([{id:'r',type:'reasoning',text:'PRIVATE_EXPORT_FIXTURE'},{id:'a',type:'analysis',text:'PRIVATE_EXPORT_FIXTURE'},{id:'t',type:'text',text:'PUBLIC_EXPORT_FIXTURE'}]);
  let actions;const output=[];f.O.actions=(_,items)=>actions=items;
  f.O.native={copy:s=>output.push(s),share:s=>output.push(s)};
  f.O.testExport();assert.equal(actions.length,2);actions.forEach(a=>a.fn());
  for(const s of output){assert(s.includes('PUBLIC_EXPORT_FIXTURE'));assert(!s.includes('PRIVATE_EXPORT_FIXTURE'),'private marker reached export')}
});
test('thinking indicator is separate and can collapse without hiding the answer',()=>{
  const f=fixture();f.add([{id:'r',type:'reasoning',text:'PRIVATE_COLLAPSE_FIXTURE',time:{start:1}},{id:'t',type:'text',text:'PUBLIC_ANSWER_FIXTURE'}]);
  const label=[...f.document.querySelectorAll('summary,button,[role=button]')].find(el=>/Думает|Thinking/.test(el.textContent));
  assert(label,'missing independently operable thinking control');
  const details=label.closest('details'),expanded=label.getAttribute('aria-expanded');
  const before=details?details.hasAttribute('open'):expanded;
  label.click();f.flush();
  assert.notEqual(details?details.hasAttribute('open'):label.getAttribute('aria-expanded'),before,'thinking control does not toggle');
  assert(f.document.body.textContent.includes('PUBLIC_ANSWER_FIXTURE'));
  assert(!f.document.body.innerHTML.includes('PRIVATE_COLLAPSE_FIXTURE'));
  assert.equal(f.O.store.get('thinkingExpanded'),!before,'the user choice is remembered');
});
test('thinking indicator starts closed and remains user-controlled while streaming',()=>{
  const f=fixture(),p={id:'r',type:'reasoning',text:'PRIVATE_DEFAULT_FIXTURE',time:{start:1}};
  f.add([p,{id:'t',type:'text',text:'PUBLIC_STREAM_FIXTURE'}]);
  const label=[...f.document.querySelectorAll('.thinking-summary')][0],details=label.closest('details');
  assert(!details.hasAttribute('open'),'thinking panel starts collapsed');
  label.click();assert(details.hasAttribute('open'),'tap opens panel');
  p.text+=' delta';f.events.part('test',f.O.visibleMsgs('test')[0],p);f.flush();
  assert(details.hasAttribute('open'),'stream update preserves an intentional open state');
  label.click();assert(!details.hasAttribute('open'),'tap closes panel while stream is active');
});
