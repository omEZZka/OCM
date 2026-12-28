// NODE_PATH=/tmp/opencode/node_modules node tests/chat-dom.js
const assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');
const {window}=parseHTML('<html><body><main></main></body></html>');
const {document}=window;
function h(tag,attrs,...kids){
  const e=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs||{})){
    if(k.startsWith('on'))e[k]=v;else e.setAttribute(k,v);
  }
  e.append(...kids.flat().filter(x=>x!=null));return e;
}
const events={},msgs=[],frames=[],jobs=new Map();let renders=0;
const S={sid:'a',sessions:[],status:{a:{type:'busy'}},opts:{thinking:true,reveal:false,anim:false},model:{modelID:'WRONG'}};
const calls=[],errors=[],saved=new Map();let abort;
const O=window.OCM={S,h,child:()=>null,visibleMsgs:()=>msgs,bus:{on:(k,f)=>events[k]=f},
  api:(method,path,body)=>{calls.push([method,path,JSON.stringify(body)]);return abort()},toast:t=>errors.push(t),
  store:{get:(k,d)=>saved.get(k)??d,set:(k,v)=>saved.set(k,[...v])},
  tr:x=>x,icon:()=>h('i'),fmtK:String,basename:String,mdInto:(el,s)=>{renders++;el.textContent=s}};
const src=require('node:fs').readFileSync(require.resolve('../app/src/main/assets/ui/js/chat.js'),'utf8');
const setup=`msgsEl=document.querySelector('main');statusEl=h('div');jumpEl=h('button');
  bindMessages();O.refresh=refreshStatusLine;O.pause=()=>stick=false;
  renderDock=renderRevert=renderTodos=updateSend=updateChips=()=>{};`;
require('node:vm').runInNewContext(src.replace('O.chat={',setup+'O.chat={').replace('  renderChildSessions();\n  bus.on(\'open\'', '  renderChildSessions();return;\n  bus.on(\'open\''),{
  window,document,performance,requestAnimationFrame:f=>frames.push(f),
  setTimeout:f=>{jobs.set(f,f);return f},clearTimeout:f=>jobs.delete(f)
});
const flush=()=>{for(const f of [...jobs.values()]){jobs.delete(f);f()}frames.splice(0).forEach(f=>f())};
const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
function add(id,parts,role='assistant'){
  const m={info:{role,id,time:{created:1000},providerID:'vendor',modelID:'original'},parts};
  msgs.push(m);events.msg(S.sid,m);return m;
}
const tool=(id,status)=>({type:'tool',id,tool:'read',state:{input:{filePath:'a'},status}});
const a=add('1',[tool('one','running')]);
const stack=q('.tool-stack');assert(stack.classList.contains('is-running'));
stack.firstChild.click();assert(stack.classList.contains('expanded'));
const text={type:'text',id:'t',text:'hello'};
const b=add('2',[text,tool('two','completed')]);flush();
assert.equal(q('.response-metrics'),null);
const before=renders;O.pause();
for(let i=0;i<100;i++){text.text+='!';events.part('a',b,text)}
flush();assert.equal(renders,before+1);assert.equal(q('.p-text').textContent,text.text);
assert.equal(frames.length,0);
a.parts[0]=tool('one','error');events.part('a',a,a.parts[0]);
assert.equal(q('.tool-stack'),stack);assert(stack.matches('.expanded.has-error'));
assert.deepEqual(all('.tool-stack-action').map(n=>n.dataset.pid),['one','two']);
b.info.time.completed=3000;b.info.tokens={output:12};S.status.a.type='idle';events.msg('a',b);O.refresh();
const row=q('.response-metrics');assert.equal(row.parentNode.lastChild,row);
assert(row.previousElementSibling.matches('.st-line'));
assert.match(row.firstChild.textContent,/\d\d:\d\d:\d\d \| 6\.0 Ток\.\/с \| 2\.0 С \| 12 ток\./);
assert.equal(q('.response-model').textContent,'vendor · original');
S.status.a.type='busy';events.msg('a',b);
assert.equal(row.previousElementSibling.querySelector('.typing'),q('.typing'));assert(q('.typing'));
S.status.a.type='idle';events.msg('a',b);
O.stripAnsi=String;a.parts[0].state.error='failed';events.part('a',a,a.parts[0]);flush();
stack.querySelector('.tool-h').click();events.msg('a',a);
assert.equal(stack.querySelector('.errbox').textContent,'failed');
a.info.error={name:'Oops'};events.msg('a',a);delete a.info.error;events.msg('a',a);
assert.equal(all('.errbox').length,1);assert(stack.querySelector('.errbox'));
add('3',[],'user');add('4',[tool('three','completed')]);
assert.equal(all('.tool-stack').length,2);
O.chat.renderAll();assert(q('.tool-stack.expanded'));
S.sid='b';O.chat.renderAll();assert.equal(q('.tool-stack.expanded'),null);
events['part-removed']('a',b,'two');assert.equal(all('.tool-stack-action').length,3);
console.log('OK chat DOM: streaming, actions, metrics, turns, sessions');

async function testChildClose(){
  S.status.b={type:'busy'};
  const child={id:'c',parentID:'b',title:'Child'};
  S.childSessions={c:child,d:{id:'d',parentID:'b',title:'Done'}};
  S.status.c={type:'busy'};S.status.d={type:'idle'};
  O.chatInit(document.body);
  const close=()=>q('.child-open[title="Child"] + .child-close');
  let finish;
  abort=()=>new Promise(resolve=>{finish=resolve});
  const pending=close().onclick();
  events.status('c');await close().onclick();
  assert.deepEqual(calls,[['POST','/session/c/abort','{}']]);
  assert(close());assert.equal(saved.size,0);
  finish(false);await pending;
  assert(close());assert.equal(errors.length,1);assert.equal(saved.size,0);
  S.status.c.type='retry';abort=async()=>{throw new Error('offline')};
  await close().onclick();assert.match(errors[1],/offline/);
  assert(close());assert.equal(saved.size,0);
  abort=async()=>true;await close().onclick();events.sessions();
  assert.equal(close(),null);assert.deepEqual(saved.get('closedChildTabs'),['c']);
  await q('.child-close').onclick();
  assert.deepEqual(saved.get('closedChildTabs'),['c','d']);
  assert.deepEqual(calls,Array(3).fill(['POST','/session/c/abort','{}']));
  assert.equal(S.childSessions.c,child);assert.equal(S.sid,'b');assert.equal(S.status.b.type,'busy');
  console.log('OK child tabs: abort, failure, retry, idle, history, parent');
}
testChildClose().catch(e=>{console.error(e);process.exitCode=1});
