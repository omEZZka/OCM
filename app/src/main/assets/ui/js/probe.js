(function(){
const O=window.OCM,h=O.h,S=O.S,api=O.api;

// ---- ~2k-token context: neutral filler + a buried fact + a strict marker instruction ----
const SECRET=7;
const CTX_PARAS=[
  'Этот прозвон проверяет одно: умеет ли модель удержать в голове длинный запрос и ответить строго по инструкции в самом конце. Ниже идёт нейтральный текст-наполнитель. Он не содержит задания, его не нужно пересказывать и не нужно цитировать в ответе.',
  'Горные реки меняют русло каждую весну: талая вода подмывает берег, уносит камни и откладывает их ниже по течению. Жители деревень знают это и строят дома подальше от воды. Мосты ставят выше линии паводка, а лодки на зиму вытаскивают на сушу.',
  'Старые библиотеки пахнут бумагой и пылью. Каталоги в них ведут вручную: карточка за карточкой, ящик за ящиком. Пока читатель ищет одну книгу, он проходит мимо сотни других и часто уносит домой совсем не ту, за которой пришёл.',
  'Кофе лучше наливать в нагретую чашку: так напиток дольше остаётся тёплым. Зёрна мелят перед самой варкой, потому что молотый кофе быстро теряет запах. Вода не должна кипеть бурно: тихое кипение мягче раскрывает вкус.',
  'Ночное небо над пустыней кажется глубже, чем над городом. Здесь нет уличных огней, и видно больше звёзд. Путники ориентируются по ним, но в песчаную бурю прячут компас в нагрудный карман и идут по ветру.',
  'Пчёлы возвращаются в улей по запаху и по солнцу. Танцем они показывают друг другу, где растут цветы. Чем ближе поле, тем короче танец. Одна пчела может облететь за день тысячи цветов и вернуться почти без сил.',
  'Мастера часов работали при свече и в тишине. Каждая пружина проходила проверку на слух: щелчок должен быть ровным, без хрипа. Одна неточная деталь останавливала весь механизм, и часы вновь несли обратно в мастерскую.'
];
function buildPrompt(){
  let filler='',k=0;
  while(filler.length<4800){filler+=CTX_PARAS[k%CTX_PARAS.length]+'\n\n';k++}
  filler+='В одном из абзацев выше спрятана подсказка: секретное число этого прозвона равно '+SECRET+'. Оно понадобится тебе в самом конце.\n\n';
  const instr='---\nИНСТРУКЦИЯ. Прочитай весь текст выше и ответь РОВНО в таком формате, без пояснений и без кода:\n'
    +'[start] одно короткое предложение о том, что это был за текст\n'
    +'[middle] одно короткое предложение, в котором назови секретное число\n'
    +'[end ok]\n';
  return filler+instr;
}

// ---- smart classification: real answer vs markers vs system chatter ----
function classify(text,info){
  if(info&&info.error)return{kind:'error',label:O.tr('error','ошибка'),color:'err'};
  const t=String(text||'').trim();
  const a=t.indexOf('[start]'),b=t.indexOf('[middle]'),c=t.indexOf('[end ok]');
  const have=[a,b,c].filter(i=>i>=0).length;
  if(a>=0&&b>=0&&c>=0&&a<b&&c>b){
    const mid=t.slice(b+8,c).trim();
    if(mid.length>=2&&/\b7\b|семь|seven/i.test(mid))return{kind:'ok',label:O.tr('responds','отвечает'),color:'ok'};
    return{kind:'weak',label:O.tr('ignores context','не читает контекст'),color:'warn'};
  }
  if(have)return{kind:'partial',label:O.tr('partial','частично'),color:'warn'};
  if(!t)return{kind:'empty',label:O.tr('empty','пусто'),color:'err'};
  if(/^\s*(\[?system\]?|error|i (can|cannot|am)|unable|no access|assistant:|as an ai|я не могу|не могу)/i.test(t))
    return{kind:'system',label:O.tr('system message','системное сообщение'),color:'err'};
  return{kind:'nomark',label:O.tr('no markers','без маркеров'),color:'err'};
}

// ---- one probe: throwaway session, ~2k ctx prompt, poll, measure ----
async function probeOne(pid,mid,onTick){
  const t0=performance.now();
  let ses;
  try{ses=await api('POST','/session',{title:'Probe · '+mid},{dir:false,timeout:15000})}
  catch(e){return{err:e.message||String(e)}}
  try{if(window.OC&&OC.silentSession)OC.silentSession(ses.id)}catch(_){}
  try{
    await api('POST','/session/'+ses.id+'/prompt_async',
      {messageID:O.mid(),model:{providerID:pid,modelID:mid},parts:[{type:'text',text:buildPrompt()}]},
      {timeout:30000,dir:false});
    let firstAt=null,lastText='';
    const deadline=Date.now()+120000;
    while(Date.now()<deadline){
      await new Promise(r=>setTimeout(r,250));
      let arr=null;
      try{arr=await api('GET','/session/'+ses.id+'/message',null,{timeout:8000,dir:false,cache:false})}catch(_){}
      if(arr){
        let txt='';
        for(const m of arr)if(m.info&&m.info.role==='assistant'){
          const s=(m.parts||[]).filter(p=>p.type==='text'&&!p.synthetic).map(p=>p.text||'').join('');
          if(s)txt=s;
        }
        if(txt&&firstAt==null)firstAt=performance.now();
        if(txt!==lastText){lastText=txt;onTick&&onTick({text:txt})}
      }
      const st=await api('GET','/session/status',null,{timeout:5000,dir:false}).catch(()=>null);
      const x=st&&st[ses.id],type=typeof x==='string'?x:(x&&x.type);
      if(!type||type==='idle'||type==='error')break;
    }
    let arr=null;
    try{arr=await api('GET','/session/'+ses.id+'/message',null,{timeout:15000,dir:false,cache:false})}catch(_){}
    let txt='',info=null;
    for(const m of arr||[])if(m.info&&m.info.role==='assistant'){
      info=m.info;
      const s=(m.parts||[]).filter(p=>p.type==='text'&&!p.synthetic).map(p=>p.text||'').join('');
      if(s)txt=s;
    }
    const end=performance.now();
    const outTok=(info&&info.tokens&&info.tokens.output)||Math.max(1,Math.round(txt.length/4));
    const ttft=firstAt!=null?firstAt-t0:(end-t0);
    const genMs=firstAt!=null?(end-firstAt):(end-t0);
    const tps=genMs>50?outTok/(genMs/1000):null;
    return Object.assign({ttft,tps,outTok,text:txt},classify(txt,info));
  }catch(e){return{err:e.message||String(e)}}
  finally{try{await api('DELETE','/session/'+ses.id,null,{dir:false})}catch(_){}}
}

// ---- tiny concurrency pool driven by the "step" value ----
async function runPool(items,step,worker,isStopped){
  let i=0;
  const n=Math.max(1,Math.min(step|0||1,items.length));
  const runners=Array.from({length:n},async()=>{
    while(i<items.length){
      if(isStopped&&isStopped())return;
      const it=items[i++];
      await worker(it);
    }
  });
  await Promise.all(runners);
}

// ---- UI ----
O.openApiProbe=()=>{
  const body=h('div');
  O.sheet(O.tr('API probe','Прозвон по API'),body,{full:true});
  const all=O.allModels();
  const byProv=new Map();
  for(const m of all){
    let g=byProv.get(m.pid);
    if(!g){g={pid:m.pid,pname:m.pname,models:[]};byProv.set(m.pid,g)}
    g.models.push(m);
  }
  const provs=[...byProv.values()].sort((a,b)=>String(a.pname).localeCompare(String(b.pname)));

  const showProviders=()=>{
    body.textContent='';
    body.append(h('div',{class:'note'},O.tr('Pick a provider, then the models to probe.','Выбери провайдера, затем модели для прозвона.')));
    if(!provs.length){body.append(h('div',{class:'note'},O.tr('No providers connected.','Провайдеры не подключены.')));return}
    provs.forEach(p=>body.append(O.listRow('cloud',p.pname,p.models.length+' '+O.tr('models','моделей'),O.icon('chevR'),()=>showModels(p))));
  };

  const showModels=p=>{
    body.textContent='';
    const models=p.models.slice().sort((a,b)=>String(a.name||a.mid).localeCompare(String(b.name||b.mid)));
    const sel=new Set(models.map(m=>m.mid));
    const stepInp=h('input',{type:'number',min:'1',max:'8',value:String(O.store.get('probe.step',3)||3),style:{width:'72px'}});
    const listBox=h('div',{class:'settings-card'});
    const results=h('div',{class:'probe-results hide'});
    const status=h('div',{class:'mut s',style:{margin:'6px 0'}});
    const rows=new Map();
    let stop=false,running=false;

    const allChk=h('input',{type:'checkbox',checked:true});
    allChk.onchange=()=>{
      listBox.querySelectorAll('input[data-mid]').forEach(c=>{c.checked=allChk.checked;if(c.checked)sel.add(c.dataset.mid);else sel.delete(c.dataset.mid)});
    };
    const mkRow=m=>{
      const chk=h('input',{type:'checkbox',checked:true,'data-mid':m.mid});
      chk.onchange=()=>{if(chk.checked)sel.add(m.mid);else sel.delete(m.mid)};
      return h('label',{class:'probe-model-check'},chk,h('span',{class:'p-name grow'},m.name||m.mid),h('span',{class:'mut s mono'},m.mid));
    };
    models.forEach(m=>listBox.append(mkRow(m)));

    const mkResultRow=m=>{
      const name=h('span',{class:'p-name',title:m.name||m.mid},m.name||m.mid);
      const tps=h('span',{class:'p-num'},'…');
      const ttft=h('span',{class:'p-num'},'…');
      const verdict=h('span',{class:'p-verdict'},'');
      const row=h('div',{class:'probe-row'},name,tps,ttft,verdict);
      results.append(row);
      rows.set(m.mid,{row,tps,ttft,verdict});
      return rows.get(m.mid);
    };

    const startBtn=h('button',{class:'btn pri wide',style:{marginTop:'10px'},onclick:async()=>{
      if(running)return;
      const chosen=models.filter(m=>sel.has(m.mid));
      if(!chosen.length)return O.toast(O.tr('Pick at least one model','Выбери хотя бы одну модель'),1800);
      const step=Math.max(1,parseInt(stepInp.value,10)||1);
      O.store.set('probe.step',step);
      stop=false;running=true;startBtn.disabled=true;stopBtn.classList.remove('hide');
      results.textContent='';results.classList.remove('hide');rows.clear();
      results.append(h('div',{class:'probe-row probe-head'},
        h('span',null,O.tr('Model','Модель')),h('span',{class:'p-num'},O.tr('tok/s','ток/с')),
        h('span',{class:'p-num'},O.tr('first token','1-й токен')),h('span',{class:'p-verdict'},O.tr('verdict','вердикт'))));
      chosen.forEach(mkResultRow);
      let done=0,ok=0;
      status.textContent=O.tr('Probing…','Прозваниваю…')+' 0/'+chosen.length;
      await runPool(chosen,step,async m=>{
        const r=rows.get(m.mid);
        const res=await probeOne(p.pid,m.mid);
        done++;
        if(res.err){
          r.verdict.textContent=O.tr('error','ошибка');
          r.verdict.className='p-verdict err';
          r.tps.textContent='—';r.ttft.textContent='—';
          r.row.title=String(res.err);
        }else{
          r.tps.textContent=res.tps!=null?res.tps.toFixed(1):'—';
          r.ttft.textContent=res.ttft!=null?Math.round(res.ttft)+' ms':'—';
          r.verdict.textContent=res.label;
          r.verdict.className='p-verdict '+res.color;
          if(res.kind==='ok')ok++;
          r.row.title=(res.text||'').slice(0,300);
        }
        status.textContent=O.tr('Probing…','Прозваниваю…')+' '+done+'/'+chosen.length;
      },()=>stop);
      running=false;startBtn.disabled=false;stopBtn.classList.add('hide');
      status.textContent=(stop?O.tr('Stopped','Остановлено'):O.tr('Done','Готово'))+' · '+ok+'/'+chosen.length+' '+O.tr('respond','отвечают');
    }},O.icon('wave'),O.tr('Start probe','Начать прозвон'));
    const stopBtn=h('button',{class:'btn wide hide',style:{marginTop:'8px'},onclick:()=>{stop=true;stopBtn.classList.add('hide')}},O.icon('stop'),O.tr('Stop','Стоп'));

    body.append(
      h('div',{class:'row',style:{display:'flex',alignItems:'center',gap:'10px',margin:'4px 0'}},
        h('button',{class:'ibtn s',onclick:showProviders},O.icon('chevL')),
        h('b',{class:'grow'},p.pname)),
      h('div',{class:'settings-row'},
        h('div',{class:'settings-row-text'},h('b',null,O.tr('Step (models at once)','Шаг (моделей за раз)')),h('span',null,O.tr('How many probes run in parallel','Сколько прозвонов идёт параллельно'))),
        stepInp),
      h('div',{class:'settings-row'},
        h('div',{class:'settings-row-text'},h('b',null,O.tr('Context per request','Контекст запроса')),h('span',null,'~2k '+O.tr('tokens, markers [start] [middle] [end ok]','токенов, маркеры [start] [middle] [end ok]'))),
        h('span',{class:'mut s'},'2k')),
      h('div',{class:'settings-row'},h('label',{class:'probe-model-check grow'},allChk,h('span',null,O.tr('Select all','Выбрать все')))),
      listBox,startBtn,stopBtn,status,results);
  };

  showProviders();
};
})();
