// Родные логотипы моделей. Неопознанная модель остаётся без значка.
(()=>{
const O=window.OCM,h=O.h;
const S='(^|[\\/\\-_.:@ ])';
// порядок важен: более узкие названия раньше общих
const RULES=[
  ['gemma','gemma'],['gemini','gemini'],['nemotron','nvidia'],['claude','claude'],
  ['gpt|chatgpt|o[1345](?=$|[\\-.:])','openai'],['llama','meta'],['(codestral|ministral|mixtral|magistral|devstral|pixtral|mistral)','mistral'],
  ['deepseek','deepseek'],['(qwen|qwq)','qwen'],['grok','grok'],['(command|c4ai|aya)','cohere'],['phi(?=[\\-.]?\\d)','microsoft'],
  ['(kimi|moonshot)','kimi'],['(glm|chatglm|zhipu)','zhipu'],['minimax','minimax'],['(hermes|nousresearch)','nousresearch'],
  ['granite','ibm'],['nova(?=[\\-.])','nova'],['solar(?=[\\-.])','upstage'],['nvidia','nvidia'],['cohere','cohere']
].map(([re,b])=>[new RegExp(S+'(?:'+re+')','i'),b]);
const MONO=new Set(['openai','grok','ibm','nousresearch']);   // одноцветные: в тёмной теме инвертируются
O.brandOf=id=>{
  const s=String(id||''),tail=s.split('/').pop();
  for(const part of [tail,s])for(const [re,b] of RULES)if(re.test(part))return b;
  return '';
};
O.brandIcon=id=>{const b=O.brandOf(id);return b?h('img',{class:'brand'+(MONO.has(b)?' mono':''),alt:'',loading:'lazy',src:'brands/'+b+'.svg'}):null};
})();
