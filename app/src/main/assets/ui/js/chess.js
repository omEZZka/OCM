// Local chess game for Liry Arcade.
(function(){
const O=window.OCM,h=O.h;
const glyph={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const dirs={N:[[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]],K:[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]],B:[[1,1],[1,-1],[-1,1],[-1,-1]],R:[[1,0],[-1,0],[0,1],[0,-1]],Q:[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]};
const inside=(x,y)=>x>=0&&x<8&&y>=0&&y<8,white=p=>!!p&&p===p.toUpperCase(),clone=b=>b.map(r=>r.slice());
function initial(){return ['rnbqkbnr'.split(''),'pppppppp'.split(''),Array(8).fill(''),Array(8).fill(''),Array(8).fill(''),Array(8).fill(''),'PPPPPPPP'.split(''),'RNBQKBNR'.split('')]}
function attacked(b,x,y,byWhite){for(const dx of [-1,1]){const py=y+(byWhite?1:-1);if(inside(x+dx,py)&&b[py][x+dx]===(byWhite?'P':'p'))return true}for(const [dx,dy] of dirs.N)if(inside(x+dx,y+dy)&&b[y+dy][x+dx]===(byWhite?'N':'n'))return true;for(const [dx,dy] of dirs.K)if(inside(x+dx,y+dy)&&b[y+dy][x+dx]===(byWhite?'K':'k'))return true;for(const [dx,dy] of dirs.Q){let xx=x+dx,yy=y+dy;while(inside(xx,yy)){const p=b[yy][xx];if(p){if(white(p)===byWhite&&((dx===0||dy===0)?'RQ':'BQ').includes(p.toUpperCase()))return true;break}xx+=dx;yy+=dy}}return false}
function safe(b,w){for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(b[y][x]===(w?'K':'k'))return !attacked(b,x,y,!w);return false}
function apply(b,m){let p=b[m.y][m.x];b[m.y][m.x]='';if(m.ep)b[m.y][m.tx]='';if(m.castle){b[m.ty][m.tx]=p;const from=m.castle==='K'?7:0,to=m.castle==='K'?5:3;b[m.ty][to]=b[m.ty][from];b[m.ty][from]='';return}if(m.promo)p=white(p)?(m.piece||'Q'):(m.piece||'Q').toLowerCase();b[m.ty][m.tx]=p}
function pseudo(b,x,y,r,ep){const p=b[y][x],w=white(p),k=p.toUpperCase(),out=[];const add=(tx,ty,extra={})=>{if(inside(tx,ty)&&(!b[ty][tx]||white(b[ty][tx])!==w))out.push({x,y,tx,ty,...extra})};if(k==='P'){const d=w?-1:1,start=w?6:1,ny=y+d;if(inside(x,ny)&&!b[ny][x]){add(x,ny,{promo:ny===0||ny===7});if(y===start&&!b[y+2*d][x])add(x,y+2*d)}for(const dx of [-1,1]){const tx=x+dx;if(inside(tx,ny)&&b[ny][tx]&&white(b[ny][tx])!==w)add(tx,ny,{promo:ny===0||ny===7});if(ep&&ep[0]===tx&&ep[1]===ny)add(tx,ny,{ep:true})}}else if(k==='N'||k==='K'){for(const [dx,dy] of dirs[k])add(x+dx,y+dy);if(k==='K'&&x===4&&y===(w?7:0)&&!attacked(b,x,y,!w)){for(const side of ['K','Q']){const key=(w?'w':'b')+side,short=side==='K',tx=short?6:2,rook=b[y][short?7:0],clear=short?[5,6]:[1,2,3];if(r[key]&&rook===(w?'R':'r')&&clear.every(cx=>!b[y][cx])&&!attacked(b,short?5:3,y,!w)&&!attacked(b,tx,y,!w))out.push({x,y,tx,ty:y,castle:side})}}}else for(const [dx,dy] of dirs[k]){let xx=x+dx,yy=y+dy;while(inside(xx,yy)){if(!b[yy][xx])out.push({x,y,tx:xx,ty:yy});else{if(white(b[yy][xx])!==w)out.push({x,y,tx:xx,ty:yy});break}xx+=dx;yy+=dy} }return out}
function legal(b,w,r,ep){const out=[];for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(b[y][x]&&white(b[y][x])===w)for(const m of pseudo(b,x,y,r,ep)){if(b[m.ty][m.tx]&&b[m.ty][m.tx].toUpperCase()==='K')continue;for(const piece of (m.promo?['Q','R','B','N']:['Q'])){const move=m.promo?{...m,piece}:m,n=clone(b);apply(n,move);if(safe(n,w))out.push(move)}}return out}
 const pieceValue={P:100,N:320,B:330,R:500,Q:900,K:0};
 function evaluate(pos){let score=0;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const p=pos.b[y][x];if(!p)continue;const k=p.toUpperCase(),w=white(p),advance=w?6-y:y-1,center=3.5-(Math.abs(x-3.5)+Math.abs(y-3.5))/2;let v=pieceValue[k];if(k==='P')v+=advance*9+center*2;else if(k==='N'||k==='B')v+=center*12;else if(k==='Q')v+=center*3;score+=w?v:-v}return pos.turn?score:-score}
 function after(pos,m){const next={b:clone(pos.b),turn:!pos.turn,r:{...pos.r},ep:null,half:pos.half+1};const moved=next.b[m.y][m.x],taken=next.b[m.ty][m.tx];if(moved.toUpperCase()==='K'){if(white(moved))next.r.wK=next.r.wQ=false;else next.r.bK=next.r.bQ=false}if(moved==='R'&&m.y===7&&m.x===0||taken==='R'&&m.ty===7&&m.tx===0)next.r.wQ=false;if(moved==='R'&&m.y===7&&m.x===7||taken==='R'&&m.ty===7&&m.tx===7)next.r.wK=false;if(moved==='r'&&m.y===0&&m.x===0||taken==='r'&&m.ty===0&&m.tx===0)next.r.bQ=false;if(moved==='r'&&m.y===0&&m.x===7||taken==='r'&&m.ty===0&&m.tx===7)next.r.bK=false;if(moved.toUpperCase()==='P'&&Math.abs(m.ty-m.y)===2)next.ep=[m.x,(m.y+m.ty)/2];if(moved.toUpperCase()==='P'||taken||m.ep)next.half=0;apply(next.b,m);return next}
const start=()=>({b:initial(),r:{wK:true,wQ:true,bK:true,bQ:true},turn:true,half:0,ep:null});
const moves=p=>legal(p.b,p.turn,p.r,p.ep);
function key(p,list){
  const rights=['wK','wQ','bK','bQ'].filter(k=>p.r[k]).join('');
  const ep=p.ep&&(list||moves(p)).some(m=>m.ep)?p.ep.join(''):'-';
  return p.b.flat().map(v=>v||'.').join('')+p.turn+rights+ep;
}
function result(p,list=moves(p),count=1){
  if(!list.length)return safe(p.b,p.turn)?'stalemate':'mate';
  if(count>=3)return 'repeat';
  if(p.half>=100)return 'fifty';
  let minors=0,knights=0,colors=0;
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    const v=p.b[y][x].toUpperCase();
    if(!v||v==='K')continue;
    if(v==='B')colors|=1<<((x+y)%2);
    else if(v==='N')knights++;
    else return '';
    minors++;
  }
  return minors<2||(!knights&&colors!==3)?'material':'';
}
function best(p,level,history=[]){
  const root=moves(p),trail=history.slice(),deadline=Date.now()+(level===2?240:95);
  if(!level||!root.length)return root[Math.floor(Math.random()*root.length)];
  const timeout=Symbol();
  function search(s,depth,a,b,ply){
    if(Date.now()>deadline)throw timeout;
    const list=moves(s),id=key(s,list),end=result(s,list,1+trail.filter(t=>t===id).length);
    if(end)return end==='mate'?-100000+ply:0;
    if(!depth)return evaluate(s);
    const gain=m=>(pieceValue[s.b[m.ty][m.tx].toUpperCase()]||0)+(m.promo?800:0);
    list.sort((l,r)=>gain(r)-gain(l));
    trail.push(id);
    for(const m of list){
      a=Math.max(a,-search(after(s,m),depth-1,-b,-a,ply+1));
      if(a>=b)break;
    }
    trail.pop();return a;
  }
  let choice=root[0];
  try{
    for(let d=1;d<=(level===2?4:2);d++){
      let score=-Infinity,candidate;
      for(const m of root){
        const v=-search(after(p,m),d-1,-Infinity,-score,1);
        if(v>score){candidate=m;score=v;if(d===1)choice=m;}
      }
      choice=candidate;
      root.unshift(root.splice(root.indexOf(choice),1)[0]);
    }
  }catch(e){if(e!==timeout)throw e;}
  return choice;
}
const square=(x,y)=>'abcdefgh'[x]+(8-y);
function chess(g){
  const states=[start()],keys=[key(states[0])],log=h('div',{class:'arcade-log'}),picker=h('div',{class:'chess-promo'});
  let p,list,end,selected,targets;
  const undo=g.button('Отменить ход',()=>{
    if(states.length===1)return;
    g.cancel();states.splice(states.length-(p.turn?2:1));keys.length=states.length;refresh();
  });
  g.extra.append(picker,log);g.actions.prepend(undo);
  function refresh(){
    p=states.at(-1);list=moves(p);selected=-1;targets=[];picker.replaceChildren();
    end=result(p,list,keys.filter(k=>k===keys.at(-1)).length);
    undo.disabled=states.length===1;
    log.textContent=states.slice(1).map(({last:m},i)=>(i%2?'':(i/2+1)+'. ')+square(m.x,m.y)+'–'+square(m.tx,m.ty)+(m.piece||'')).join('  ');
    log.scrollLeft=log.scrollWidth;
    const text={mate:p.turn?'Мат · Лири победила':'Мат · твоя победа!',stalemate:'Пат · ничья',repeat:'Ничья · троекратное повторение',fifty:'Ничья · 50 ходов',material:'Ничья · мало материала'};
    g.say(text[end]||((safe(p.b,p.turn)?'':'Шах! ')+(p.turn?'Твой ход · белые':'Лири думает…')));
    g.paint();
    if(!end&&!p.turn)g.later(()=>play(best(p,g.level,keys)));
  }
  function play(m){
    const next=after(p,m);next.last=m;states.push(next);keys.push(key(next));refresh();g.tone(end?740:360);
  }
  g.cell(8,i=>{
    if(end||!p.turn||picker.firstChild)return;
    const options=targets.filter(m=>m.ty*8+m.tx===i);
    if(options.length>1){
      g.say('Выбери фигуру');
      options.forEach(m=>picker.append(g.button(glyph[m.piece],()=>play(m))));return;
    }
    if(options.length)return play(options[0]);
    selected=i===selected?-1:i;targets=list.filter(m=>m.y*8+m.x===selected);g.paint();
  });
  g.draw=c=>g.grid((i,x,y)=>{
    const a=i%8,b=i>>3,v=p.b[b][a],last=p.last;
    if(last&&(last.y*8+last.x===i||last.ty*8+last.tx===i))g.highlight(x,y,'#ffdb6566');
    if(selected===i&&targets.length)g.highlight(x,y);
    if(v){
      c.font='80px serif';c.textAlign='center';c.textBaseline='middle';
      c.lineWidth=4;c.strokeStyle=white(v)?'#342942':'#ede7fa';c.fillStyle=white(v)?'#fffdf6':'#252239';
      const icon=glyph[v.toLowerCase()]+'\ufe0e';c.strokeText(icon,x,y+4);c.fillText(icon,x,y+4);
    }
    if(targets.some(m=>m.ty*8+m.tx===i))g.dot(x,y,v?42:13,'#237868bb',!!v);
  });
  refresh();
}
O.chessRules={initial,legal,apply,attacked,safe,white,start,after,key,result,best,moves};
O.chessGame=chess;
})();
