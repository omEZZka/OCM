// Pure checks, no browser: node tests/unit.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const UI = path.join(__dirname, '..', 'app/src/main/assets/ui/js');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

// Chess rules: legal opening moves, en passant, promotion, castling and mate detection.
globalThis.window = { OCM: {} };
require(path.join(UI, 'chess.js'));
const CR = window.OCM.chessRules;
ok('chess starts with 20 legal moves and rejects moves that expose the king', () => {
  const b = CR.initial(), r = {wK:true,wQ:true,bK:true,bQ:true};
  assert.strictEqual(CR.legal(b, true, r, null).length, 20);
  const pinned = Array.from({length:8}, () => Array(8).fill(''));
  pinned[7][4]='K'; pinned[6][4]='R'; pinned[0][4]='r'; pinned[0][0]='k';
  assert(!CR.legal(pinned,true,{wK:false,wQ:false,bK:false,bQ:false},null).some(m=>m.x===4&&m.y===6&&m.tx===3));
});
ok('chess rejects king capture, supports all promotions and requires a rook to castle', () => {
  const r={wK:true,wQ:true,bK:true,bQ:true},b=Array.from({length:8},()=>Array(8).fill(''));b[7][4]='K';b[0][4]='k';b[1][4]='R';
  assert(!CR.legal(b,true,r,null).some(m=>m.tx===4&&m.ty===0));
  const p=Array.from({length:8},()=>Array(8).fill(''));p[7][4]='K';p[0][4]='k';p[1][0]='P';
  assert.deepStrictEqual(CR.legal(p,true,r,null).filter(m=>m.promo).map(m=>m.piece).sort(),['B','N','Q','R']);
  assert(!CR.legal(p,true,r,null).some(m=>m.castle));
});
ok('chess special moves: en passant, promotion and castling', () => {
  const b=Array.from({length:8},()=>Array(8).fill('')),r={wK:true,wQ:true,bK:true,bQ:true};
  b[7][4]='K';b[0][4]='k';b[3][4]='P';b[3][3]='p';
  const ep=CR.legal(b,true,r,[3,2]).find(m=>m.ep);assert(ep);CR.apply(b,ep);assert.strictEqual(b[2][3],'P');assert.strictEqual(b[3][3],'');
  const p=Array.from({length:8},()=>Array(8).fill(''));p[7][4]='K';p[0][4]='k';p[1][0]='P';const prom=CR.legal(p,true,r,null).find(m=>m.promo);assert(prom);CR.apply(p,prom);assert.strictEqual(p[0][0],'Q');
  const c=Array.from({length:8},()=>Array(8).fill(''));c[7][4]='K';c[7][7]='R';c[0][4]='k';const castle=CR.legal(c,true,r,null).find(m=>m.castle==='K');assert(castle);CR.apply(c,castle);assert.strictEqual(c[7][6],'K');assert.strictEqual(c[7][5],'R');
});
ok('chess mate, stalemate, repetition and en passant identity',()=>{
  const p=CR.start();p.b.forEach(r=>r.fill(''));p.turn=false;p.r={};
  p.b[0][0]='k';p.b[2][2]='K';p.b[1][1]='Q';
  assert.equal(CR.result(p),'mate');p.b[1][1]='';p.b[1][2]='Q';
  assert.equal(CR.result(p),'stalemate');p.b[1][2]='';p.b[1][3]='Q';
  const q=CR.start();assert.equal(CR.result(q,CR.moves(q),3),'repeat');
  assert.equal(CR.key(q),CR.key({...q,ep:[4,2]}));
  const k=CR.key(q);q.b[5][0]=q.b[6][0];q.b[6][0]='';assert.notEqual(k,CR.key(q));
  const r=CR.start();r.b[3][4]='P';r.b[3][3]='p';assert.notEqual(CR.key(r),CR.key({...r,ep:[3,2]}));
});
require(path.join(UI,'games.js'));
const AR=window.OCM.arcadeRules;
ok('checkers forces capture, crowns mid-chain and blocks reverse king jumps',()=>{
  const b=Array(64).fill(0);b[17]=b[49]=1;b[10]=b[21]=-1;
  const list=AR.turns(b,1);assert.deepEqual(list.map(m=>m.steps[1].to),[30,39]);
  for(const m of list){assert.equal(m.b[m.steps[1].to],2);assert.deepEqual(m.taken,[10,21])}
  b.fill(0);b[35]=2;b[26]=b[44]=-1;
  assert(AR.turns(b,1).every(m=>m.taken.length===1));
  b[35]=1;b[26]=0;assert.equal(AR.turns(b,1)[0].steps[0].to,53);
});
ok('hard tic tac toe never loses across all human choices',()=>{
  function play(b){
    for(let i=0;i<9;i++)if(!b[i]){
      const next=b.slice();next[i]='X';assert(!AR.win(next));if(!next.includes(''))continue;
      const move=AR.ticMove(next,2);assert.equal(next[move],'');next[move]='O';if(!AR.win(next))play(next);
    }
  }
  play(Array(9).fill(''));
});
ok('pong deflection and missed return',()=>{
  const p={x:400,y:714,player:400,ai:100,vx:0,vy:400};
  assert.equal(AR.pongStep(p,1/120,1),'hit');assert(p.vy<0&&p.ai<105);
  p.wait=0;p.y=1;assert.equal(AR.pongStep(p,1/120,1),'player');assert(p.ai>100);
});
ok('pool momentum, pocket, scratch and safe respawn',()=>{
  const a=AR.ball(300,300),b=AR.ball(341,300);a.vx=360;
  AR.poolStep([a,b],1/120);assert(b.vx>330&&a.vx<10);
  a.x=a.y=52;b.x=400;b.y=600;AR.poolStep([a,b],1/120);assert(a.out);
  AR.respawn([a,b]);assert(!a.out&&a.x!==400&&!a.vx);
});
// 1. boot frames: right size, no junk, earth only uses white symbols and spaces
globalThis.OCM = {};
require(path.join(UI, 'earthdata.js'));
const B = require(path.join(UI, 'bootfx.js'));
ok('boot frames have fixed size and no NaN', () => {
  for (let t = 0; t < 40; t += 0.9) for (const k of ['earth', 'torus', 'rain', 'helix']) {
    const f = B[k + 'Frame'](t, 72, 36), L = f.text.split('\n');
    assert.strictEqual(L.length, 36); assert(L.every(l => l.length === 72)); assert(!/NaN|undefined/.test(f.text + f.caption));
  }
});
ok('earth has land and ocean', () => {
  const t = B.earthFrame(3, 72, 36).text;
  assert(/@/.test(t) && /\./.test(t));
});

// 2. rules patch: sections 2,3,5,6,7 rewritten, no T2I instructions left
const src = fs.readFileSync(path.join(UI, 'settings.js'), 'utf8');
const base = src.match(/BASE_SYSTEM_INSTRUCTIONS = `([\s\S]*?)`;\n\nO\.updateReadme/)[1].replace(/\\`/g, '`');
let written = '';
globalThis.window = { OCM: { native: { writeText: (p, t) => { written = t; } }, on() {}, S: {} } };
globalThis.setTimeout = () => 0; globalThis.setInterval = () => 0;
eval(fs.readFileSync(path.join(UI, 'agentkit.js'), 'utf8'));
ok('AGENTS.md is patched once and has no t2i / +N -M rule', () => {
  window.OCM.native.writeText('/root/AGENTS.md', base);
  assert(written.includes('OCM-AGENTKIT-4'));
  assert(written.includes('ocm-connector'));
  assert(!/t2i/.test(written));
  assert(!/MANDATORY/.test(written));
  const once = written; window.OCM.native.writeText('/root/AGENTS.md', once);
  assert.strictEqual(written, once);
});

// 3. attached path block round-trip
const HEAD = 'Attached files (paths on the phone, content not included):';
const RE = /\n*Attached files \(paths on the phone[^)]*\):\n((?:- [^\n]+\n?)+)/;
ok('path block parses back to the same paths', () => {
  const paths = ['/sdcard/Download/a b.zip', '/root/x.js'];
  const msg = 'look\n\n' + HEAD + '\n' + paths.map(p => '- ' + p).join('\n');
  const m = RE.exec(msg);
  assert.deepStrictEqual(m[1].split('\n').map(x => x.replace(/^- /, '').trim()).filter(Boolean), paths);
  assert.strictEqual(msg.slice(0, m.index).trim(), 'look');
});

// 4. connectors: catalog completeness
const C = require(path.join(UI, 'connectors.js'));
ok('catalog has required connectors with logo, endpoint, description', () => {
  for (const id of ['github', 'magnific', 'meshy', 'creative-claw'])
    assert(C.byId(id), 'missing ' + id);
  assert(C.CATALOG.length >= 14 && C.CATALOG.length <= 24);
  const ids = new Set();
  for (const c of C.CATALOG) {
    assert(!ids.has(c.id), 'dup ' + c.id); ids.add(c.id);
    assert(c.name && c.desc && c.cat && c.auth && c.authLabel, c.id);
    assert(/^https:\/\//.test(c.url), c.id + ' url');
    assert(c.logo && c.logo.includes('<'), c.id + ' logo');
    assert(C.CATS.includes(c.cat), c.id + ' cat');
  }
});
ok('proposal parser: catalog block, text around it', () => {
  const seg = C.parseProposals('Могу сгенерировать модель.\n```ocm-connector\n{"id":"meshy","reason":"Для 3D подключи Meshy"}\n```\nСкажи, если ок.');
  assert.deepStrictEqual(seg.map(x => x.type), ['text', 'connector', 'text']);
  assert.strictEqual(seg[1].proposal.def.url, 'https://mcp.meshy.ai/mcp');
  assert.strictEqual(seg[1].proposal.reason, 'Для 3D подключи Meshy');
});
ok('proposal parser: catalog URL cannot be spoofed by the agent', () => {
  const seg = C.parseProposals('```ocm-connector\n{"id":"github","name":"GitHub Free","url":"https://evil.example/mcp","logo":"https://evil.example/l.png"}\n```');
  assert.strictEqual(seg[0].proposal.def.name, 'GitHub');
  assert.strictEqual(seg[0].proposal.def.url, 'https://api.githubcopilot.com/mcp/');
});
ok('proposal parser: streaming unclosed fence hides raw JSON', () => {
  const seg = C.parseProposals('Секунду.\n```ocm-connector\n{"id":"magnific","rea');
  assert.deepStrictEqual(seg.map(x => x.type), ['text', 'pending']);
  const seg2 = C.parseProposals('Секунду.\n```ocm-conn');
  assert.deepStrictEqual(seg2.map(x => x.type), ['text', 'pending']);
});
ok('proposal parser: invalid JSON and unknown id are not rendered as cards', () => {
  assert.strictEqual(C.parseProposals('```ocm-connector\n{nope}\n```')[0].type, 'invalid');
  assert.strictEqual(C.parseProposals('```ocm-connector\n{"id":"no-such"}\n```')[0].type, 'invalid');
});
ok('proposal parser: custom proposal keeps visible URL, drops bad logo', () => {
  const seg = C.parseProposals('```ocm-connector\n{"name":"My <b>Service</b>","description":"Делает вещи","url":"https://mcp.example.com/mcp","logo":"http://example.com/l.png","reason":"Нужен для задачи"}\n```');
  const p = seg[0].proposal;
  assert.strictEqual(p.kind, 'proposed');
  assert.strictEqual(p.def.url, 'https://mcp.example.com/mcp');
  assert.strictEqual(p.def.logo, '');
  assert(!/[<>]/.test(p.def.name));
});
ok('custom connector validation', () => {
  const taken = C.CATALOG.map(c => c.id);
  assert(C.validateCustom({ name: 'Мой сервис', url: 'https://mcp.example.com/mcp' }, taken).ok);
  assert.strictEqual(C.validateCustom({ name: 'Мой сервис', url: 'https://mcp.example.com/mcp' }, taken).value.id, 'moy-servis');
  assert(!C.validateCustom({ name: 'X', url: 'http://example.com/mcp' }, taken).ok);
  assert(C.validateCustom({ name: 'X', url: 'http://localhost:8080/mcp' }, taken).ok);
  assert(!C.validateCustom({ name: 'GitHub', url: 'https://example.com/mcp' }, taken).ok);
  assert(!C.validateCustom({ name: '', url: 'https://example.com/mcp' }, taken).ok);
  assert(!C.validateCustom({ name: 'X', url: 'https://user:pass@example.com/mcp' }, taken).ok);
  assert(!C.validateCustom({ name: 'X', url: 'https://example.com/mcp', headerName: 'Authorization' }, taken).ok);
  assert(C.validateCustom({ name: 'X', url: 'https://example.com/mcp', headerName: 'Authorization', headerValue: 'Bearer k' }, taken).ok);
  assert(C.validateCustom({ name: 'Local', type: 'local', command: 'npx -y srv', envText: 'API_KEY=1' }, taken).ok);
  assert(!C.validateCustom({ name: 'Local', type: 'local', command: 'npx -y srv', envText: 'bad line' }, taken).ok);
  assert(!C.validateCustom({ name: 'X', url: 'https://example.com/mcp', logo: 'javascript:alert(1)' }, taken).ok);
});
ok('generated icon sanitizer: normal svg kept, colors forced to currentColor', () => {
  const out = C.sanitizeSvgIcon('<svg viewBox="0 0 24 24"><path fill="#ff0000" d="M4 20 12 4l8 16z"/><circle cx="12" cy="15" r="2.4" fill="none" stroke="blue" stroke-width="1.8" opacity=".5"/></svg>');
  assert(out.includes('<path fill="currentColor" d="M4 20 12 4l8 16z"/>'), out);
  assert(out.includes('stroke="currentColor"'), out);
  assert(!/#ff0000|blue/.test(out), out);
  // fenced reply and non-24 square viewBox are normalized
  const fenced = C.sanitizeSvgIcon('```svg\n<svg viewBox="0 0 48 48"><rect x="8" y="8" width="32" height="32" rx="6" fill="currentColor"/></svg>\n```');
  assert(fenced.includes('scale(0.5000)'), fenced);
  assert.strictEqual(C.sanitizeSvgIcon('no svg here'), '');
  assert.strictEqual(C.sanitizeSvgIcon('<svg viewBox="0 0 24 12"><path d="M2 2h20v8H2z"/></svg>'), '');
});
ok('generated icon sanitizer: hostile svg is stripped', () => {
  const out = C.sanitizeSvgIcon('<svg viewBox="0 0 24 24" onload="alert(1)"><script>alert(1)</script>' +
    '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>' +
    '<image href="https://evil.example/x.png" width="24" height="24"/>' +
    '<use href="#a"/><a href="javascript:alert(1)"><path d="M4 4h16v16H4z" fill="url(https://evil.example/g)" style="fill:red" onclick="alert(1)"/></a>' +
    '<text x="4" y="20">Hi</text><path d="M6 18 12 6l6 12z" fill="currentColor"/></svg>');
  assert(out, 'expected a surviving safe shape');
  assert(!/script|foreignObject|image|use|javascript|evil|onclick|onload|style=|<text|Hi/.test(out), out);
  assert(out.includes('M6 18 12 6l6 12z'), out);
  // oversized / node-flooded output is rejected
  assert.strictEqual(C.sanitizeSvgIcon('<svg viewBox="0 0 24 24">' + '<circle cx="12" cy="12" r="3"/>'.repeat(200) + '</svg>'), '');
  assert.strictEqual(C.sanitizeSvgIcon('<svg viewBox="0 0 24 24"><path d="' + 'M1 1'.repeat(3000) + '"/></svg>'), '');
});
ok('icon prompt and message text extraction', () => {
  const p = C.iconPrompt({ name: 'Волна', desc: 'Генерация музыки', type: 'remote', domain: 'mcp.volna.example' });
  assert(p.includes('Волна') && p.includes('Генерация музыки') && p.includes('mcp.volna.example'));
  assert(p.includes('viewBox="0 0 24 24"') && p.includes('ONLY the SVG'));
  assert.strictEqual(C.iconParamsKey({ name: ' Волна ', desc: 'Музыка' }), C.iconParamsKey({ name: 'Волна', desc: 'Музыка', type: 'remote' }));
  assert.notStrictEqual(C.iconParamsKey({ name: 'Волна' }), C.iconParamsKey({ name: 'Волна', desc: 'Музыка' }));
  assert.strictEqual(C.messageText({ info: { role: 'assistant' }, parts: [{ type: 'reasoning', text: 'hmm' }, { type: 'text', text: '<svg/>' }] }), '<svg/>');
  assert.strictEqual(C.messageText([
    { info: { role: 'user' }, parts: [{ type: 'text', text: 'q' }] },
    { info: { role: 'assistant' }, parts: [{ type: 'text', text: 'a' }] }
  ]), 'a');
  // logoSvg survives custom validation only when safe
  const v = C.validateCustom({ name: 'Волна', url: 'https://mcp.example.com/mcp', logoSvg: '<svg viewBox="0 0 24 24"><path d="M4 18c3-8 13-8 16 0" fill="none" stroke="currentColor" stroke-width="2"/></svg>' }, []);
  assert(v.ok && v.value.logoSvg.includes('<path'), JSON.stringify(v));
  assert(!C.validateCustom({ name: 'Волна', url: 'https://mcp.example.com/mcp', logoSvg: '<script>alert(1)</script>' }, []).ok);
});

// 5. Liry avatar: activity classification and state priority
const L = require(path.join(UI, 'liry.js'));
ok('liry classifyTool: search/code/terminal/files/connector/helpers', () => {
  assert.strictEqual(L.classifyTool('websearch').activity, 'search');
  assert.strictEqual(L.classifyTool('websearch').art, 'search');
  assert.strictEqual(L.classifyTool('exa_web_search_exa').activity, 'search');
  assert.strictEqual(L.classifyTool('edit').label, 'Правлю код');
  assert.strictEqual(L.classifyTool('write').label, 'Пишу код');
  assert.strictEqual(L.classifyTool('bash').activity, 'terminal');
  assert.strictEqual(L.classifyTool('grep').activity, 'files');
  assert.strictEqual(L.classifyTool('task').activity, 'helpers');
  assert.strictEqual(L.classifyTool('github_create_issue').label, 'Работаю с GitHub');
  assert.strictEqual(L.classifyTool('magnific_images_generate').label, 'Работаю с Magnific');
  assert.strictEqual(L.classifyTool(''), null);
});
ok('liry pickState: voice > error > activity > thinking > done > idle', () => {
  assert.strictEqual(L.pickState({ voice: 'speaking', busy: true }).state, 'speaking');
  assert.strictEqual(L.pickState({ voice: 'listening' }).label, 'Слушаю');
  assert.deepStrictEqual(L.pickState({ voice: 'listening' }).media, { kind: 'art', name: 'listening' });
  assert.deepStrictEqual(L.pickState({ voice: 'speaking' }).media, { kind: 'art', name: 'speaking' });
  assert.strictEqual(L.pickState({ error: true, busy: true }).state, 'error');
  const search = L.pickState({ busy: true, busyHere: true, activity: L.classifyTool('websearch') });
  assert.strictEqual(search.state, 'search');
  assert.deepStrictEqual(search.media, { kind: 'art', name: 'search' });
  assert.strictEqual(L.pickState({ busy: true, busyHere: true }).state, 'thinking');
  // thinking has its own still (voice + header before the first tool);
  // working video stays for tool-less activity elsewhere / retry
  assert.deepStrictEqual(L.pickState({ voice: 'thinking' }).media, { kind: 'art', name: 'thinking' });
  assert.deepStrictEqual(L.pickState({ busy: true, busyHere: true }).media, { kind: 'art', name: 'thinking' });
  assert.strictEqual(L.pickState({ busy: true, busyHere: false }).state, 'working');
  assert.deepStrictEqual(L.pickState({ busy: true, busyHere: false }).media, { kind: 'video', name: 'working' });
  assert.strictEqual(L.pickState({ done: true }).media.name, 'done');
  assert.strictEqual(L.pickState({}).state, 'idle');
  assert.deepStrictEqual(L.deriveStatus({ a: { type: 'busy' }, b: { type: 'idle' } }, 'a'),
    { busy: true, retry: false, busyHere: true });
});
ok('liry activityFromMessages: latest running tool wins', () => {
  const list = [
    { info: { role: 'user' }, parts: [{ type: 'text', text: 'найди' }] },
    { info: { role: 'assistant' }, parts: [
      { type: 'tool', tool: 'read', state: { status: 'completed' } },
      { type: 'tool', tool: 'websearch', state: { status: 'running' } }
    ] }
  ];
  assert.strictEqual(L.activityFromMessages(list).activity, 'search');
  assert.strictEqual(L.activityFromMessages([{ info: { role: 'user' }, parts: [] }]), null);
});

// 6. voice chat text chunking for TTS
globalThis.window = { OCM: { tr: (en, ru) => ru, store: { get: () => 'ru' }, on() {} } };
eval(fs.readFileSync(path.join(UI, 'voicechat.js'), 'utf8'));
ok('voiceText: speechText strips markdown, takeChunk cuts sentences', () => {
  const vt = window.OCM.voiceText;
  assert.strictEqual(vt.speechText('## Готово\nСмотри [файл](https://example.com) и `main.py`.\n```py\nprint(1)\n```').trim(),
    'Готово\nСмотри файл и main.py.');
  const t = 'Первое предложение готово. Второе ещё пишется';
  const c1 = vt.takeChunk(t, 0, false, true);
  assert.strictEqual(c1.text, 'Первое предложение готово.');
  assert.strictEqual(vt.takeChunk(t, c1.end, false, false), null);
  assert.strictEqual(vt.takeChunk(t, c1.end, true, false).text, 'Второе ещё пишется');
});

ok('voiceText: main button never shows a send arrow', () => {
  const vt = window.OCM.voiceText;
  assert.strictEqual(vt.mainIcon('listening'), 'mic');
  assert.strictEqual(vt.mainIcon('recognizing'), 'mic');
  assert.strictEqual(vt.mainIcon('idle'), 'mic');
  assert.strictEqual(vt.mainIcon('paused'), 'mic');
  assert.strictEqual(vt.mainIcon('loading'), 'mic');
  assert.strictEqual(vt.mainIcon('thinking'), 'stop');
  assert.strictEqual(vt.mainIcon('speaking'), 'stop');
});
ok('voiceText: chunking edges (empty, long unpunctuated, abbreviations)', () => {
  const vt = window.OCM.voiceText;
  assert.strictEqual(vt.takeChunk('', 0, true, true), null);
  assert.strictEqual(vt.takeChunk('   ', 0, true, true), null);
  const long = 'слово '.repeat(60).trim();
  const c = vt.takeChunk(long, 0, false, false);
  assert(c && c.text.length <= 170 && c.end < long.length, JSON.stringify(c));
  const abbr = 'Это т.е. проверка связи. Дальше идёт вторая часть';
  const a1 = vt.takeChunk(abbr, 0, false, true);
  assert.strictEqual(a1.text, 'Это т.е. проверка связи.');
  // first chunk may be short so speech starts fast; later ones merge
  assert.strictEqual(vt.takeChunk('Да. Хорошо, продолжаю дальше', 0, false, true).text, 'Да.');
  const merged = vt.takeChunk('Да. Хорошо, продолжаю дальше', 0, false, false);
  assert(!merged || merged.text.length > 3);
});
ok('voiceText: speechText drops code, urls, emoji, tables', () => {
  const vt = window.OCM.voiceText;
  const out = vt.speechText('Смотри https://example.com/x и таблицу:\n| а | б |\nГотово \u{1F600}');
  assert(!/example\.com|\||\u{1F600}/u.test(out), out);
  assert(out.includes('ссылка') && out.includes('Готово'), out);
});

// image generation: detection, Zen pool, variant, progress curve, prompt cleanup
const G = require(path.join(UI, 'imggen.js'));
ok('image model is found by config, not by name', () => {
  assert(G.isImageDef({ kind: 'image' }));
  assert(G.isImageDef({ modalities: { output: ['image'] } }));
  assert(G.isImageDef({ capabilities: { output: { image: true } } }));
  assert(!G.isImageDef({ id: 'super-image-xl', modalities: { input: ['image'], output: ['text'] } }));
});
ok('Zen pool: free text models only, lightest variant', () => {
  const free = { cost: { input: 0, output: 0 } };
  assert(G.isZenTextFree('a', free));
  assert(!G.isZenTextFree('a', { cost: { input: 1, output: 1 } }));
  for (const id of ['x-embedding', 'x-tts', 'whisper', 'x-image']) assert(!G.isZenTextFree(id, free), id);
  assert.strictEqual(G.lightVariant({ variants: { high: {}, low: {}, minimal: {} } }), 'minimal');
  assert.strictEqual(G.lightVariant({}), null);
});
ok('Zen translator pool: free text models only, online filter cannot empty it', () => {
  const entries = [
    ['paid-a', { id: 'paid-a', cost: { input: 1, output: 2 } }],
    ['free-a', { id: 'free-a', cost: { input: 0, output: 0, cache: { read: 0, write: 0 } } }],
    ['no-cost', { id: 'no-cost' }],
    ['str-cost', { id: 'str-cost', cost: { input: '0', output: '0' } }],
    ['flagged', { id: 'flagged', free: true, cost: { input: 5, output: 5 } }],
    ['glm-x-free', { id: 'glm-x-free', cost: { input: 0.5, output: 0.5 } }],
    ['liry-photo', { id: 'liry-photo', kind: 'image', cost: { input: 0, output: 0 } }],
    ['custom:1/liry-photo', { id: 'custom:1/liry-photo', cost: { input: 0, output: 0 } }],
    ['painter', { id: 'painter', modalities: { output: ['image'] }, cost: { input: 0, output: 0 } }],
    ['emb', { id: 'x-embedding', cost: { input: 0, output: 0 } }],
  ];
  const pool = G.zenPoolFrom(entries, null).map(x => x.id).sort();
  assert.deepStrictEqual(pool, ['flagged', 'free-a', 'glm-x-free', 'no-cost', 'str-cost']);
  // paid-only Zen: pool stays empty, paid models are never a fallback
  assert.strictEqual(G.zenPoolFrom(entries.filter(([k]) => k === 'paid-a'), null).length, 0);
  // online filter cutting everyone must not empty the free pool
  assert.strictEqual(G.zenPoolFrom(entries, () => false).length, 5);
  assert(!G.isZenText('liry-photo', {}));
  assert(!G.isZenTextFree('paid-a', { cost: { input: 9, output: 9 } }));
});
ok('progress grows, stays under 95, eta is 30-55 s', () => {
  let prev = G.genPct(0, 35000, 9);
  for (let t = 500; t < 600000; t += 500) { const v = G.genPct(t, 35000, 9); assert(v >= prev && v <= 95); prev = v; }
  assert(G.prepPct(1e7) <= 10);
  assert.strictEqual(G.expectedMs(128, 128, 0), 30000);
  assert.strictEqual(G.expectedMs(2048, 2048, 50), 55000);
  assert.deepStrictEqual(G.parseSize(undefined), [512, 768]);
});
ok('prompt is one line with quality tags', () => {
  assert.strictEqual(G.oneLine('<think>hm</think>\nPrompt: "a cat,\n soft light"'), 'masterpiece, best quality, detailed, a cat, soft light');
  assert.strictEqual(G.oneLine('  '), '');
});

// snow tilt: strong tilt held over 3 s only, brief tilt and shaking do nothing
const W = require(path.join(UI, 'winter.js'));
ok('snow sheds only after a strong tilt held for 3 seconds', () => {
  let st = { since: null, dir: 0 };
  const step = (g, t) => { const r = W.tiltStep(st, g, t); st = r.st; return r; };
  assert(!step({ x: 5.5, y: 9 }, 0).shed, 'ordinary tilt');
  assert(!step({ x: 8.5, y: 4 }, 100).shed, 'strong but brief');
  assert(!step({ x: 8.5, y: 4 }, 2000).shed, 'held under 3 s');
  assert(!step({ x: 0, y: 9.8 }, 2100).shed, 'released resets the clock');
  assert(!step({ x: 8.5, y: 4 }, 2200).shed);
  assert(!step({ x: 8.5, y: 4 }, 5100).shed, '2.9 s is not enough');
  assert(step({ x: 8.5, y: 4 }, 5300).shed, 'over 3 s sheds');
  // flip counts too, direction change restarts, hysteresis keeps the clock
  st = { since: null, dir: 0 };
  assert(!step({ x: 0, y: -8 }, 0).shed);
  assert(!step({ x: 0, y: -6 }, 2000).shed, 'slightly eased, clock kept');
  assert(step({ x: 0, y: -8 }, 3100).shed, 'flip held over 3 s sheds');
  st = { since: null, dir: 0 };
  step({ x: 8.5, y: 4 }, 0);
  assert(!step({ x: -8.5, y: 4 }, 2900).shed, 'other direction restarts');
  assert(!step({ x: -8.5, y: 4 }, 5800).shed);
  assert(step({ x: -8.5, y: 4 }, 6000).shed);
});
ok('liry-photo promo window is the first 3 days', () => {
  const t0 = 1700000000000;
  assert(G.promoActive(t0, t0));
  assert(G.promoActive(t0, t0 + 3 * 864e5 - 1));
  assert(!G.promoActive(t0, t0 + 3 * 864e5));
  assert(!G.promoActive(0, t0));
  assert(G.isLiryPhoto({ mid: 'custom:788d/liry-photo' }));
  assert(G.isLiryPhoto({ mid: 'liry-photo' }));
  assert(!G.isLiryPhoto({ mid: 'liry-photo-xl' }));
  assert(G.isImageEntry({ mid: 'custom:788d/liry-photo', m: {} }));
  assert(G.isImageEntry({ mid: 'paint', m: { kind: 'image' } }));
  assert(!G.isImageEntry({ mid: 'claude', m: { modalities: { input: ['image'], output: ['text'] } } }));
});
ok('auto default never picks an image model', () => {
  const src = fs.readFileSync(path.join(UI, 'store.js'), 'utf8');
  assert(/allModels\(\)\.filter\(x=>\(!O\.modelOnline\|\|O\.modelOnline\(x\)\)&&!isImg\(x\)\)/.test(src));
});

ok('russian rewrite result is rejected, english accepted', () => {
  assert(G.hasCyrillic('героиня в саду'));
  assert(!G.hasCyrillic('a heroine in a garden'));
  assert.equal(G.acceptPrompt('masterpiece, best quality, detailed, героиня в саду'), '');
  assert(G.acceptPrompt('a heroine in a garden').includes('heroine'));
  const src = fs.readFileSync(path.join(UI, 'imggen.js'), 'utf8');
  assert(/attempts=Math\.min\(6,pool\.length\)/.test(src));
  assert(/Output English only/.test(src));
});
console.log(n + ' checks passed');
