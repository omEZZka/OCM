const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const picker=fs.readFileSync('app/src/main/assets/ui/js/pickers.js','utf8');
const store=fs.readFileSync('app/src/main/assets/ui/js/store.js','utf8');

const start=store.indexOf('O.loadMeta=');
const end=store.indexOf('\nO.removeProviderConfig=',start);
assert(start>=0&&end>start);
const calls=[],writes=[];
const O={
  readCfgObj:()=>({provider:{demo:{name:'Demo',options:{baseURL:'https://provider.test/v1',apiKey:'sk-secret'},models:{
    manual:{name:'Hand model',limit:{context:321},variants:{fast:{}}}
  }}}}),
  native:{cfgWrite:text=>{writes.push(JSON.parse(text));return{ok:true}}},
  S:{up:true,providers:[]},
  modelInfo:()=>null,kv:{set(){},get(){}},pickDefaults(){throw Error('selection reset')},
};
const read=O.readCfgObj;
const context={O,S:O.S,bus:{emit(){}},notGo:()=>true,api:async(method,path,body)=>{
  calls.push({method,path,body});
  if(path==='/provider')return {all:[{id:'other',models:{wrong:{}}},{id:'demo',models:{new:{name:'New'}}}]};
  if(path==='/config/providers')return {providers:[{id:'demo',models:{manual:{}}}]};
  return {};
},setTimeout:fn=>fn()};
vm.runInNewContext(store.slice(start,end),context);
O.readCfgObj=read;
const json=x=>JSON.parse(JSON.stringify(x));
async function run(){
const active=O.S.model={providerID:'demo',modelID:'manual'};
O.S.variant='fast';
assert.deepEqual(json(await O.loadMeta({previewProvider:'demo'})),{manual:{},new:{name:'New'}});
assert.deepEqual(O.S.providers,[]);
const external=[];
Object.assign(context,{URL,AbortSignal,window:{},fetch:async(url,opts)=>{
  external.push({url,opts});return {ok:true,json:async()=>({data:['new']})};
}});
O.extFetch=async(url,opts)=>{external.push({url,opts});return {ok:true,data:['manual']}};
vm.runInNewContext(picker.slice(picker.indexOf('const normalizeBaseUrl='),picker.indexOf('O.openCustomProvider='))+
  picker.slice(picker.indexOf('async function probeModels'),picker.indexOf('function refreshProviderModels')),context);
assert.deepEqual(json(await context.probeModels(read().provider.demo)),[['new','new']]);
assert.equal(external[0].url,'https://provider.test/v1/models');
assert.equal(external[0].opts.redirect,'error');
assert.equal(external[0].opts.headers.Authorization,'Bearer sk-secret');
await context.probeModels({options:{baseURL:'https://other.test/v1'}});
assert.deepEqual(json(external[1].opts.headers),{Accept:'application/json'});
await assert.rejects(context.probeModels({options:{baseURL:'https://provider.test@other.test',apiKey:'secret'}}));
assert.equal(external.length,2);

const save=()=>O.saveProviderConfig('demo',{models:{manual:{name:'Changed'},new:{name:'New'},skip:{}}},'',{
  appendOnly:true,selected:['new']
});
await save();
assert.equal(writes.length,0);
assert.equal(O.S.model,active);
assert.equal(O.S.variant,'fast');
O.S.up=false;
await save();
assert.equal(writes.length,1);
assert.equal(writes[0].provider.demo.models.skip,undefined);
assert.deepEqual(writes[0].provider.demo.options,read().provider.demo.options);
assert.deepEqual(writes.at(-1).provider.demo.models.manual,{name:'Hand model',limit:{context:321},variants:{fast:{}}});
assert.deepEqual(writes.at(-1).provider.demo.models.new,{name:'New'});
const patch=calls.find(x=>x.path==='/global/config');
assert.deepEqual(json(patch.body.provider.demo),{models:{new:{name:'New'}}});
assert.equal(calls.some(x=>x.path.startsWith('/auth/')),false);

console.log('ok models: provider API, no auth forwarding, append-only metadata and selected additions');
}
run().catch(e=>{console.error(e);process.exitCode=1});
