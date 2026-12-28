// Liry Arcade: small local mini-games in the mascot's room.
(function(){
const O=window.OCM,h=O.h;
const cards=[['chess','Шахматы','Сыграй партию с Лири'],['pong','Пинг-понг','Перетягивай ракетку пальцем и продержись против Лири'],['checkers','Шашки','Прыгай через шашки соперника и дойди до края'],['tictactoe','Крестики-нолики','Собери три знака в ряд против Лири'],['billiards','Бильярд','Выбери направление и силу удара']];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let roomSheet=null;
let stageObserver;
// Один и тот же полноэкранный лист: каталог ↔ игра. Полный лист не перетаскивается пальцем,
// а кнопка «назад» из игры возвращает в каталог, а не закрывает комнату целиком.
const shell=(title,content,isGame)=>{
  stageObserver?.disconnect();
  if(!roomSheet||roomSheet._closed||!roomSheet.root.isConnected){
    const sh=roomSheet=O.sheet(title,null,{full:true,onClose:()=>{roomSheet=null}});
    sh.box.classList.add('arcade-room');
    const close=sh.close;
    sh.close=()=>sh===roomSheet&&sh._game?O.openArcade():close();
    sh.box.querySelector('.sh-h button').setAttribute('aria-label','Назад');
  }
  if(isGame){
    const cv=content.querySelector('canvas');
    content.classList.add('arcade-play');
    if(cv){
      const stage=h('div',{class:'arcade-stage'});cv.replaceWith(stage);stage.append(cv);
      if(!window.CSS?.supports('width','1cqh')){
        stageObserver=new ResizeObserver(([entry])=>{
          const {width,height}=entry.contentRect;
          stage.style.setProperty('--side',Math.floor(Math.min(width,height))+'px');
        });
        stageObserver.observe(stage);
      }
    }
  }
  roomSheet.box.querySelector('.sh-h b').textContent=title;
  roomSheet.body.replaceChildren(h('div',{class:'arcade'},content));
  roomSheet._game=!!isGame;roomSheet.body.scrollTop=0;
  return roomSheet;
};
function board(rows,onCell,draw){const cv=h('canvas',{class:'arcade-board'}),ctx=cv.getContext('2d');let size=0,last=0;const paint=()=>{const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;if(!r.width)return;const s=Math.min(r.width,420);if(!last||Math.abs(s-last)>.5){last=s;cv.width=Math.round(s*d);cv.height=Math.round(s*d)}ctx.setTransform(d,0,0,d,0,0);draw(ctx,s)};new ResizeObserver(paint).observe(cv);cv.onclick=e=>{const r=cv.getBoundingClientRect(),col=Math.floor((e.clientX-r.left)/r.width*rows),row=Math.floor((e.clientY-r.top)/r.height*rows);if(row>=0&&row<rows&&col>=0&&col<rows)onCell(row*rows+col)};requestAnimationFrame(paint);return cv}
function ttt(){let a=Array(9).fill(''),turn='X',done=false,info=h('div',{class:'arcade-note'},'Твой ход · X');const win=b=>[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]].some(l=>b[l[0]]&&l.every(i=>b[i]===b[l[0]]));const draw=(c,s)=>{c.clearRect(0,0,s,s);c.strokeStyle='currentColor';c.lineWidth=3;for(let i=1;i<3;i++){c.beginPath();c.moveTo(i*s/3,0);c.lineTo(i*s/3,s);c.moveTo(0,i*s/3);c.lineTo(s,i*s/3);c.stroke()}a.forEach((v,i)=>{if(!v)return;const x=(i%3+.5)*s/3,y=(Math.floor(i/3)+.5)*s/3;c.font=`bold ${s*.17}px system-ui`;c.textAlign='center';c.textBaseline='middle';c.fillStyle=v==='X'?'#8e7cf0':'#4aa7aa';c.fillText(v,x,y)})};const cv=board(3,i=>{if(done||a[i])return;a[i]='X';if(win(a)){done=true;info.textContent='Ты выиграла!'}else if(a.every(Boolean)){done=true;info.textContent='Ничья'}else{let free=a.map((v,i)=>v?null:i).filter(v=>v!==null),pick=free[Math.floor(Math.random()*free.length)];a[pick]='O';if(win(a)){done=true;info.textContent='Лири выиграла'}else if(a.every(Boolean)){done=true;info.textContent='Ничья'}}cv&&cv.dispatchEvent(new Event('redraw'));paint()} ,draw);function paint(){const c=cv.getContext('2d'),d=devicePixelRatio||1,s=cv.width/d;c.setTransform(d,0,0,d,0,0);draw(c,s)}cv.addEventListener('redraw',paint);return h('div',null,info,cv,h('button',{class:'btn wide',onclick:()=>{a=Array(9).fill('');done=false;info.textContent='Твой ход · X';paint()}},'Новая партия'))}
function checkers(){let b=Array.from({length:8},(_,r)=>Array.from({length:8},(_,c)=>((r+c)%2&&r<3)?'b':((r+c)%2&&r>4)?'r':'')),sel=null,info=h('div',{class:'arcade-note'},'Выбери свою шашку, затем клетку для хода');const draw=(x,s)=>{let q=s/8;for(let r=0;r<8;r++)for(let c=0;c<8;c++){x.fillStyle=(r+c)%2?'#817d91':'#ece9e2';x.fillRect(c*q,r*q,q,q);if(b[r][c]){x.beginPath();x.arc((c+.5)*q,(r+.5)*q,q*.34,0,7);x.fillStyle=b[r][c]==='r'?'#8e7cf0':'#444957';x.fill();if(sel&&sel[0]===r&&sel[1]===c){x.strokeStyle='#ffcf5c';x.lineWidth=4;x.stroke()}}}};const cv=board(8,i=>{const r=Math.floor(i/8),c=i%8;if(sel){let [sr,sc]=sel;if(!b[r][c]&&b[sr][sc]==='r'&&Math.abs(r-sr)===1&&Math.abs(c-sc)===1){b[r][c]=b[sr][sc];b[sr][sc]='';if(r===0)b[r][c]='R';let opts=[];for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(b[y][x]==='b')opts.push([y,x]);const op=opts[Math.floor(Math.random()*opts.length)];if(op){const moves=[[1,1],[1,-1]].filter(([dy,dx])=>op[0]+dy<8&&op[1]+dx>=0&&op[1]+dx<8&&!b[op[0]+dy][op[1]+dx]);const pick=moves[Math.floor(Math.random()*moves.length)];if(pick){b[op[0]+pick[0]][op[1]+pick[1]]='b';b[op[0]][op[1]]=''}}info.textContent='Твой ход'}sel=null}else if(b[r][c]==='r')sel=[r,c];paint()},draw);function paint(){const d=devicePixelRatio||1,s=cv.width/d;draw(cv.getContext('2d'),s)}return h('div',null,info,cv,h('p',{class:'mut'},'Упрощённые шашки: диагональный ход на одну клетку, дамка отмечается золотым цветом.'))}
function hangman(){const words=['облако','лира','звезда','ракета','пиксель','улыбка'],word=words[Math.floor(Math.random()*words.length)],used=new Set(),out=h('div',{class:'arcade-note'}),letters=h('div',{class:'arcade-letters'});let bad=0,over=false;const paint=()=>{out.textContent=word.split('').map(x=>used.has(x)?x:'＿').join(' ')+'  ·  ошибки '+bad+'/6';letters.textContent='';'абвгдежзийклмнопрстуфхцчшщъыьэюя'.split('').forEach(ch=>letters.append(h('button',{class:'btn sm',disabled:used.has(ch)||over,onclick:()=>{used.add(ch);if(!word.includes(ch))bad++;if(bad>=6||word.split('').every(x=>used.has(x))){over=true;out.textContent=bad>=6?'Облачко спасено не было: '+word:'Ура, ты спасла облачко! Слово: '+word}paint()}},ch)))};paint();return h('div',null,out,h('div',{class:'arcade-cloud'},'☁️'),letters,h('button',{class:'btn wide',onclick:()=>O.openArcadeGame('hangman')},'Ещё слово'))}
function pong(){const info=h('div',{class:'arcade-note'},'Веди пальцем по полю, чтобы двигать ракетку'),cv=h('canvas',{class:'arcade-board'});let x=.5,ball=[.5,.5],v=[.007,.009],score=0,raf=0,last=0,live=true;const ctx=cv.getContext('2d');const draw=now=>{raf=0;if(!live||!cv.isConnected)return;if(document.hidden){raf=requestAnimationFrame(draw);return}if(now-last<24){raf=requestAnimationFrame(draw);return}last=now;const s=cv.width/(devicePixelRatio||1);ctx.clearRect(0,0,cv.width,cv.height);ctx.fillStyle='#8e7cf0';ctx.beginPath();ctx.arc(ball[0]*s,ball[1]*s,s*.025,0,7);ctx.fill();ctx.fillStyle='currentColor';ctx.fillRect((x-.13)*s,s*.91,s*.26,s*.025);ctx.fillRect((ball[0]-.12)*s,s*.06,s*.24,s*.022);ball[0]+=v[0];ball[1]+=v[1];if(ball[0]<.03||ball[0]>.97)v[0]*=-1;if(ball[1]<.07){v[1]=Math.abs(v[1]);score++;info.textContent='Отбито: '+score}if(ball[1]>.89&&Math.abs(ball[0]-x)<.16)v[1]=-Math.abs(v[1]);if(ball[1]>1){info.textContent='Раунд окончен · отбито: '+score;ball=[.5,.5];v=[.007,.009]}raf=requestAnimationFrame(draw)};new ResizeObserver(()=>{const r=cv.getBoundingClientRect(),d=devicePixelRatio||1,w=Math.round(r.width*d);if(w&&cv.width!==w){cv.width=w;cv.height=w}}).observe(cv);cv.onpointermove=e=>{const r=cv.getBoundingClientRect();x=Math.max(.13,Math.min(.87,(e.clientX-r.left)/r.width))};cv.onpointerdown=cv.onpointermove;raf=requestAnimationFrame(draw);new MutationObserver(()=>{if(!cv.isConnected){live=false;if(raf)cancelAnimationFrame(raf)}}).observe(document.documentElement,{childList:true,subtree:true});return h('div',null,info,cv)}
function billiards(){let power=.55,angle=-.55;const cv=h('canvas',{class:'arcade-board'}),ctx=cv.getContext('2d'),label=h('div',{class:'arcade-note'},'Потяни от белого шара, чтобы выбрать силу и направление; отпусти для удара');let balls=[[.32,.55,'#f5f2e9'],[.62,.42,'#e1a83b'],[.68,.57,'#567fd2']],start=null;const paint=()=>{const r=cv.getBoundingClientRect(),d=devicePixelRatio||1,s=r.width;cv.width=s*d;cv.height=s*d;ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#275f50';ctx.fillRect(s*.12,s*.12,s*.76,s*.76);ctx.strokeStyle='#95663e';ctx.lineWidth=s*.035;ctx.strokeRect(s*.1,s*.1,s*.8,s*.8);for(const [x,y,col] of balls){ctx.beginPath();ctx.arc(x*s,y*s,s*.035,0,7);ctx.fillStyle=col;ctx.fill()}if(start){ctx.strokeStyle='#e9d7b7';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(.32*s,.55*s);ctx.lineTo((.32-Math.cos(angle)*power*.3)*s,(.55-Math.sin(angle)*power*.3)*s);ctx.stroke()}};new ResizeObserver(paint).observe(cv);cv.onpointerdown=e=>{const r=cv.getBoundingClientRect();start=[e.clientX-r.left,e.clientY-r.top]};cv.onpointerup=e=>{if(!start)return;const r=cv.getBoundingClientRect(),dx=start[0]-(e.clientX-r.left),dy=start[1]-(e.clientY-r.top);power=Math.max(.1,Math.min(1,Math.hypot(dx,dy)/r.width*2));angle=Math.atan2(dy,dx);balls=balls.map((b,i)=>i?[(b[0]+Math.cos(angle)*power*.12)% .76+.12,(b[1]+Math.sin(angle)*power*.12)% .76+.12,b[2]]:b);start=null;label.textContent='Удар! Сила '+Math.round(power*100)+'%';paint()};return h('div',null,label,cv)}
O.openArcade=()=>{const list=h('div',{class:'arcade-list'});cards.forEach(([id,title,desc])=>list.append(O.listRow('play',title,desc,O.icon('chevR'),()=>O.openArcadeGame(id))));return shell('Игровая комната Лири',h('div',null,h('div',{class:'arcade-mascot'},'☁️'),h('p',{class:'arcade-note'},'Привет! Выбери игру и сыграй со мной.'),list))};
O.openArcadeGame=id=>{
  const card=cards.find(x=>x[0]===id);
  const game={chess:O.chessGame,pong,checkers,billiards,tictactoe:ttt}[id];
  if(!card||!game)return O.toast('Игра не найдена');
  return shell(card[1],game(),true);
};
})();
