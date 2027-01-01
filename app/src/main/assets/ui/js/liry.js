// Liry 2D avatar in the top header: a round window with the same animated
// avatar (idle / working / milestone videos) plus themed stills per agent
// activity (Sherlock search, code, terminal, files, connectors, helpers)
// and a dedicated "thinking" still (finger at her cheek, gaze aside) shown
// while the model thinks — in the header before the first tool runs and,
// via syncVoiceThinking below, on the voice-chat screen too.
// Self-contained: finds #top built by app.js, never edits other modules.
// Pure helpers (classifyTool / pickState / deriveStatus /
// activityFromMessages) are exported for node unit tests, like connectors.js.
(function () {
'use strict';
var hasDom = typeof window !== 'undefined' && typeof document !== 'undefined';
var O = hasDom ? (window.OCM = window.OCM || {}) : {};
var h = hasDom ? O.h : null;   // DOM-конструктор из util.js (уже загружен)

// ---------- pure: tool name -> activity ----------
var SERVICES = {
  github: 'GitHub', gitlab: 'GitLab', gmail: 'Gmail', google: 'Google',
  notion: 'Notion', figma: 'Figma', linear: 'Linear', supabase: 'Supabase',
  stripe: 'Stripe', slack: 'Slack', context7: 'Context7', exa: 'Exa',
  magnific: 'Magnific', meshy: 'Meshy', fal: 'fal', elevenlabs: 'ElevenLabs',
  cloudflare: 'Cloudflare', sentry: 'Sentry', vercel: 'Vercel',
  atlassian: 'Atlassian', huggingface: 'Hugging Face', tavily: 'Tavily',
  brave: 'Brave', perplexity: 'Perplexity', firecrawl: 'Firecrawl',
  telegram: 'Telegram', discord: 'Discord', spotify: 'Spotify',
  youtube: 'YouTube', twitter: 'X', reddit: 'Reddit', wikipedia: 'Wikipedia'
};
var SEARCH_SERVICES = { exa: 1, tavily: 1, brave: 1, perplexity: 1, firecrawl: 1, duckduckgo: 1, bing: 1, serpapi: 1 };

function act(activity, label, labelEn, icon, art) {
  return { activity: activity, label: label, labelEn: labelEn, icon: icon, art: art || null };
}

function classifyTool(name) {
  var n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  switch (n) {
    case 'websearch': case 'codesearch': case 'web_search':
      return act('search', 'Ищу в интернете', 'Searching the web', 'search', 'search');
    case 'webfetch': case 'web_fetch': case 'fetch':
      return act('search', 'Читаю страницу', 'Reading a page', 'search', 'search');
    case 'bash': case 'shell': case 'terminal': case 'exec':
      return act('terminal', 'Выполняю команду', 'Running a command', 'terminal', 'terminal');
    case 'write': case 'create_file': case 'createfile':
      return act('code', 'Пишу код', 'Writing code', 'code', 'code');
    case 'edit': case 'multiedit': case 'patch': case 'apply_patch': case 'str_replace':
      return act('code', 'Правлю код', 'Editing code', 'code', 'code');
    case 'read': case 'list': case 'ls': case 'view':
      return act('files', 'Смотрю файлы', 'Looking at files', 'folder', 'files');
    case 'glob': case 'grep': case 'find_files':
      return act('files', 'Ищу в файлах', 'Searching files', 'folder', 'files');
    case 'task': case 'subagent': case 'agent':
      return act('helpers', 'Жду помощников', 'Waiting for helpers', 'helpers', 'helpers');
    case 'todowrite': case 'todoread': case 'todo':
      return act('plan', 'Планирую', 'Planning', 'list', null);
    case 'skill':
      return act('skill', 'Беру навык', 'Loading a skill', 'bulb', null);
    case 'question':
      return act('question', 'Спрашиваю', 'Asking you', 'help', null);
  }
  if (n.indexOf('lsp') === 0) return act('code', 'Проверяю код', 'Checking code', 'code', 'code');
  // MCP / connector tools look like "service_action" (github_create_issue).
  var us = n.indexOf('_');
  if (us > 0) {
    var svc = n.slice(0, us), rest = n.slice(us + 1);
    if (SEARCH_SERVICES[svc] || /(^|_)(web_?search|search|fetch|browse|crawl|scrape)(_|$)/.test(rest) && SEARCH_SERVICES[svc]) {
      return act('search', 'Ищу в интернете', 'Searching the web', 'search', 'search');
    }
    if (/(search|fetch|browse|crawl|scrape)/.test(rest) && (svc === 'web' || svc === 'browser')) {
      return act('search', 'Ищу в интернете', 'Searching the web', 'search', 'search');
    }
    var pretty = SERVICES[svc];
    if (pretty) return act('connector', 'Работаю с ' + pretty, 'Using ' + pretty, 'plug', 'plug');
    // Unknown prefixed tool: still a connector, keep the service name tidy.
    var cap = svc.charAt(0).toUpperCase() + svc.slice(1);
    return act('connector', 'Работаю с ' + cap, 'Using ' + cap, 'plug', 'plug');
  }
  return act('working', 'Работает', 'Working', 'wrench', null);
}

// Latest running/pending tool in the newest assistant message -> activity.
function activityFromMessages(list) {
  if (!Array.isArray(list)) return null;
  for (var i = list.length - 1, scanned = 0; i >= 0 && scanned < 8; i--, scanned++) {
    var m = list[i];
    if (!m || !m.info) continue;
    if (m.info.role === 'user') return null; // newest turn has no tools yet
    if (m.info.role !== 'assistant' || !Array.isArray(m.parts)) continue;
    var found = null;
    for (var j = 0; j < m.parts.length; j++) {
      var p = m.parts[j];
      if (p && p.type === 'tool' && p.state && (p.state.status === 'running' || p.state.status === 'pending')) {
        found = p; // keep the last running one (parallel tools: newest wins)
      }
    }
    return found ? classifyTool(found.tool) : null;
  }
  return null;
}

// statusMap: S.status ({sid: {type: 'idle'|'busy'|'retry'}})
function deriveStatus(statusMap, sid) {
  var busy = false, retry = false, busyHere = false;
  if (statusMap) {
    for (var k in statusMap) {
      var st = statusMap[k];
      if (!st || st.type === 'idle' || !st.type) continue;
      busy = true;
      if (st.type === 'retry') retry = true;
      if (sid && k === sid) busyHere = true;
    }
  }
  return { busy: busy, retry: retry, busyHere: busyHere };
}

// input: {voice, error, retry, busy, busyHere, activity, done}
// -> {state, label, labelEn, icon, media:{kind:'video'|'art', name}}
function pickState(input) {
  var inp = input || {};
  function out(state, label, labelEn, icon, kind, name) {
    return { state: state, label: label, labelEn: labelEn, icon: icon, media: { kind: kind, name: name } };
  }
  if (inp.voice) {
    switch (inp.voice) {
      case 'speaking': return out('speaking', 'Говорю', 'Speaking', 'wave', 'art', 'speaking');
      case 'listening': case 'recognizing': return out('listening', 'Слушаю', 'Listening', 'mic', 'art', 'listening');
      case 'thinking': return out('thinking', 'Думаю', 'Thinking', 'think', 'art', 'thinking');
      case 'loading': case 'init': return out('loading', 'Загружаюсь', 'Loading', 'refresh', 'video', 'idle');
      default: return out('listening', 'На связи', 'Online', 'mic', 'video', 'idle');
    }
  }
  if (inp.error) return out('error', 'Ошибка', 'Error', 'alert', 'video', 'idle');
  if (inp.retry) return out('retry', 'Повтор', 'Retrying', 'refresh', 'video', 'working');
  if (inp.busy && inp.activity) {
    var a = inp.activity;
    return a.art
      ? out(a.activity, a.label, a.labelEn, a.icon, 'art', a.art)
      : out(a.activity, a.label, a.labelEn, a.icon, 'video', 'working');
  }
  if (inp.busy) {
    return inp.busyHere
      ? out('thinking', 'Думаю', 'Thinking', 'think', 'art', 'thinking')
      : out('working', 'Работает', 'Working', 'wrench', 'video', 'working');
  }
  if (inp.done) return out('done', 'Готово', 'Done', 'check', 'video', 'done');
  return out('idle', 'На связи', 'Online', 'dot', 'video', 'idle');
}

var pure = { classifyTool: classifyTool, pickState: pickState, deriveStatus: deriveStatus, activityFromMessages: activityFromMessages };
if (typeof module !== 'undefined' && module.exports) module.exports = pure;
O.liryState = pure;
if (!hasDom) return;

// ---------- runtime ----------
// Avatar media ships as base64 data URIs (js/liry-assets.js, generated by
// scripts/gen-liry-assets.py) because the repo push channel is text-only.
function asset(name) {
  if (name.indexOf('liry/') === 0) return name;
  if (name === 'idle' || name === 'working' || name === 'done') return 'liry/app-' + name + '.mp4';
  var m = window.OCM_LIRY_ASSETS || {};
  return m[name] || '';
}
var MIN_HOLD = 800;   // ms an activity stays before another replaces it
var GRACE = 650;      // ms activity lingers after its tool finished (busy)
var DONE_MS = 4200;
var ERROR_MS = 6000;

var ICONS = {
  search: '<circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2 20.5 20.5"/><path d="M8 10.5a2.5 2.5 0 0 1 2.5-2.5" opacity=".65"/>',
  code: '<path d="M8.5 7 4 12l4.5 5"/><path d="M15.5 7 20 12l-4.5 5"/><path d="M13.2 5.5 10.8 18.5" opacity=".6"/>',
  terminal: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5"/><path d="M12.5 15h4.5" opacity=".65"/>',
  folder: '<path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M3.5 10h17" opacity=".55"/>',
  plug: '<path d="M9 3.5v4M15 3.5v4"/><path d="M6.5 7.5h11V11a5.5 5.5 0 0 1-11 0z"/><path d="M12 16.5V20a1.8 1.8 0 0 1-3.6 0" opacity=".65"/>',
  helpers: '<circle cx="9" cy="8.5" r="3.4"/><path d="M3.5 19.5c.6-3 2.7-4.5 5.5-4.5s4.9 1.5 5.5 4.5"/><circle cx="17" cy="9.5" r="2.6" opacity=".6"/><path d="M16.2 15.2c2.3.2 3.9 1.6 4.3 4" opacity=".6"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v2.5" opacity=".65"/>',
  wave: '<path d="M4 10v4M8 7v10M12 4.5v15M16 7v10M20 10v4"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  alert: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4"/><circle cx="12" cy="16.8" r=".4" fill="currentColor"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.8 3.8v4h-4"/>',
  think: '<polygon points="19.1,9.8 21.5,10.5 21.5,13.5 19.1,14.2 18.5,15.5 19.8,17.6 17.6,19.8 15.5,18.5 14.2,19.1 13.5,21.5 10.5,21.5 9.8,19.1 8.5,18.5 6.4,19.8 4.2,17.6 5.5,15.5 4.9,14.2 2.5,13.5 2.5,10.5 4.9,9.8 5.5,8.5 4.2,6.4 6.4,4.2 8.5,5.5 9.8,4.9 10.5,2.5 13.5,2.5 14.2,4.9 15.5,5.5 17.6,4.2 19.8,6.4 18.5,8.5"/><circle cx="12" cy="12" r="3.1"/><circle cx="12" cy="12" r=".55" fill="currentColor" stroke="none"/>',
  helpQ: '<path d="M8.6 8.2A3.6 3.6 0 1 1 12 11.9v1.6"/><path d="M8.6 8.2a3.6 3.6 0 0 1 2-2.3" opacity=".55"/><circle cx="12" cy="17.6" r=".9" fill="currentColor" stroke="none"/>',
  list: '<path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20"/><circle cx="4.8" cy="6.5" r=".5" fill="currentColor"/><circle cx="4.8" cy="12" r=".5" fill="currentColor"/><circle cx="4.8" cy="17.5" r=".5" fill="currentColor"/>',
  bulb: '<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3.5a6 6 0 0 1 3.6 10.8c-.7.6-1.1 1.2-1.3 2.2h-4.6c-.2-1-.6-1.6-1.3-2.2A6 6 0 0 1 12 3.5z"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.5A2.4 2.4 0 1 1 12 12.4v1.1"/><circle cx="12" cy="16.8" r=".4" fill="currentColor"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 1 5.3-3.8l-2.9 2.9.8 2.8 2.8.8a4 4 0 0 1-5.2 3.3L7 20.8a2 2 0 0 1-2.8-2.8l8.3-8.3a4 4 0 0 1 2-3.2z"/>',
  dot: '<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>'
};
function iconSvg(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.dot) + '</svg>';
}

var root = null, artEl = null, badgeEl = null, pillEl = null, statusEl = null;
var videos = [], activeVideo = 0, currentMedia = '', currentState = '', currentLabel = '';
var ACTLOG = [];               // журнал действий: что Лира делала и когда
var LOG_ICON = { search: 'search', code: 'code', terminal: 'terminal', files: 'folder',
  connector: 'plug', helpers: 'helpers', plan: 'list', skill: 'bulb', question: 'help',
  working: 'wrench', thinking: 'think', speaking: 'wave', listening: 'mic',
  done: 'check', error: 'alert', retry: 'refresh', loading: 'refresh', idle: 'dot' };
var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
var inView = true, covered = false;
var shownActivity = null, activitySince = 0, activityRawGoneAt = 0;
var prevBusy = null, prevBusyHere = false, doneUntil = 0, errorUntil = 0, suppressDone = false;
var fadeTimer = 0;
var lastDetail = '';
function runningDetail() {
  var S = O.S || {};
  try {
    var list = O.msgs(S.sid).list;
    for (var i = list.length - 1; i >= 0 && i > list.length - 4; i--) {
      var m = list[i]; if (!m || m.info.role !== 'assistant') continue;
      for (var j = m.parts.length - 1; j >= 0; j--) {
        var p = m.parts[j];
        if (p.type === 'tool' && p.state && (p.state.status === 'running' || p.state.status === 'pending')) {
          var inp = p.state.input || {};
          var v = inp.filePath || inp.path || inp.command || inp.pattern || inp.url || inp.query || inp.description || '';
          return String(v).replace(/\s+/g, ' ').slice(0, 64);
        }
      }
      return '';
    }
  } catch (e) {}
  return '';
}

function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }

// Floating "?" + gear discs shown only while thinking (CSS gates visibility
// on data-state="thinking" in the header / data-liry="thinking" in voice).
function makeThinkFx() {
  var fx = el('span', 'liry-think-fx');
  fx.setAttribute('aria-hidden', 'true');
  var q = el('span', 'liry-think-q'); q.innerHTML = iconSvg('helpQ');
  var g = el('span', 'liry-think-gear'); g.innerHTML = iconSvg('think');
  fx.appendChild(q); fx.appendChild(g);
  return fx;
}

// Тап по Лире: окно «Что делает Лири» вытекает сверху из пилюли, как капля жидкого стекла.
var PAST = { search: 'Искала в сети', terminal: 'Запустила команду', code: 'Правила код', files: 'Смотрела файлы',
  connector: 'Работала с сервисом', helpers: 'Ждала помощников', plan: 'Составила план', skill: 'Взяла навык',
  question: 'Задала вопрос', working: 'Работала', thinking: 'Думала' };
var detailsEl = null;
function stepSvg(kind) {
  return kind === 'done'
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : '';
}
function latestThought() {
  var S = O.S || {};
  try {
    var list = O.msgs(S.sid).list;
    for (var i = list.length - 1; i >= 0 && i > list.length - 4; i--) {
      var m = list[i]; if (!m || m.info.role !== 'assistant') continue;
      for (var j = m.parts.length - 1; j >= 0; j--) {
        var p = m.parts[j];
        if (p.type === 'reasoning') {
          var t = String(p.text || p.reasoning || p.thinking || '').replace(/\n{3,}/g, '\n\n').trim();
          if (t) return t.length > 4000 ? '…' + t.slice(-4000) : t;
        }
      }
    }
  } catch (e) {}
  return '';
}
var detailsTimer = 0, detailsOff = [];
function closeDetails() {
  if (!detailsEl) return;
  var d = detailsEl; detailsEl = null;
  clearInterval(detailsTimer); detailsTimer = 0;
  detailsOff.forEach(function (off) { try { off(); } catch (e) {} }); detailsOff = [];
  d.classList.add('out');
  setTimeout(function () { d.remove(); }, 320);
}
function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
// шаги: что уже сделала (старые → новые), что делает сейчас и что в плане
function detailSteps(sid, busy) {
  var todos = (sid && O.S.todos && O.S.todos[sid]) || [];
  var steps = [];
  var past = ACTLOG.filter(function (x) { return x.sid === sid && PAST[x.state]; }).slice(0, 30).reverse();
  past.forEach(function (x, idx) {
    var isNow = busy && idx === past.length - 1;
    steps.push({ kind: isNow ? 'now' : 'done', title: isNow ? x.label : PAST[x.state], sub: x.sub || '' });
  });
  todos.filter(function (t) { return t.status !== 'completed' && t.status !== 'cancelled'; }).slice(0, 4).forEach(function (t, k) {
    if (busy && k === 0 && !steps.some(function (x) { return x.kind === 'now'; })) steps.push({ kind: 'now', title: t.content || t.title || '', sub: '' });
    else steps.push({ kind: 'todo', title: t.content || t.title || '', sub: '' });
  });
  if (!steps.length) steps.push({ kind: busy ? 'now' : 'done', title: currentLabel || 'На связи', sub: '' });
  return { steps: steps, past: past };
}
function openDetails() {
  if (detailsEl) { closeDetails(); return; }
  var tr = function (en, ru) { return O.tr ? O.tr(en, ru) : ru; };
  var scrim = el('div', 'lc-scrim');
  var sheet = el('div', 'lc-sheet lc-drop');
  sheet.setAttribute('role', 'dialog');
  var grab = el('div', 'lc-grab');
  var head = el('div', 'lc-dhead');
  var ava = el('img', 'lc-dava'); ava.src = asset('poster'); ava.alt = '';
  var ht = el('div', 'lc-dht');
  var cap = el('div', 'lc-dcap'); cap.textContent = tr('What Liry is doing', 'Что делает Лири');
  var cur = el('div', 'lc-dnow');
  ht.appendChild(cap); ht.appendChild(cur);
  var x = el('button', 'lc-dx'); x.setAttribute('aria-label', 'Закрыть');
  x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  x.onclick = closeDetails;
  head.appendChild(ava); head.appendChild(ht); head.appendChild(x);

  var seg = el('div', 'lc-seg');
  var meta = el('div', 'lc-dmeta');
  var body = el('div', 'lc-dbody');
  var tl = el('div', 'lc-tl');
  body.appendChild(tl);

  var foot = el('div', 'lc-dfoot');
  var b1 = el('button', 'lc-btn s'); b1.textContent = tr('Close', 'Свернуть'); b1.onclick = closeDetails;
  var b2 = el('button', 'lc-btn'); b2.textContent = tr('Stop', 'Остановить'); b2.hidden = true;
  b2.onclick = function () { try { O.api('POST', '/session/' + O.S.sid + '/abort', {}); } catch (e) {} closeDetails(); };
  foot.appendChild(b1); foot.appendChild(b2);
  sheet.appendChild(grab); sheet.appendChild(head); sheet.appendChild(seg); sheet.appendChild(meta); sheet.appendChild(body); sheet.appendChild(foot);

  var rows = [];
  function render() {
    var S2 = O.S || {};
    var busy = deriveStatus(S2.status, S2.sid).busyHere;
    var atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 36;
    var d = detailSteps(S2.sid, busy), steps = d.steps;
    setText(cur, busy ? (currentLabel || tr('Working', 'Работает')) : tr('Idle', 'Свободна'));
    cur.classList.toggle('shim', busy);
    var nowIdx = -1, doneN = 0;
    steps.forEach(function (st, k) { if (st.kind === 'now') nowIdx = k; if (st.kind === 'done') doneN++; });
    var shown = steps.slice(-14);
    while (seg.children.length > shown.length) seg.lastChild.remove();
    while (seg.children.length < shown.length) seg.appendChild(el('i'));
    shown.forEach(function (st, k) { var c = st.kind === 'done' ? 'd' : st.kind === 'now' ? 'n' : ''; if (seg.children[k].className !== c) seg.children[k].className = c; });
    setText(meta, (nowIdx >= 0 ? tr('Step ', 'Шаг ') + (nowIdx + 1) + tr(' of ', ' из ') + steps.length : tr('Done ', 'Сделано ') + doneN + tr(' of ', ' из ') + steps.length)
      + (busy && d.past.length ? ' · ' + Math.max(1, Math.round((Date.now() - d.past[0].ts) / 1000)) + ' с' : ''));
    while (rows.length > steps.length) rows.pop().row.remove();
    steps.forEach(function (st, k) {
      var r = rows[k];
      if (!r) {
        var row = el('div'); row.style.setProperty('--k', Math.min(7, k));
        r = rows[k] = { row: row, nd: el('span'), tt: el('div', 'lc-sttl'), sb: el('div', 'lc-ssub'), kind: '' };
        row.appendChild(r.nd); row.appendChild(r.tt); row.appendChild(r.sb); tl.appendChild(row);
      }
      if (r.kind !== st.kind) { r.kind = st.kind; r.row.className = 'lc-step ' + st.kind; r.nd.className = 'lc-nd ' + st.kind; r.nd.innerHTML = stepSvg(st.kind); }
      setText(r.tt, st.title); setText(r.sb, st.sub || ''); r.sb.hidden = !st.sub;
    });
    b2.hidden = !busy;
    if (atEnd && busy) body.scrollTop = body.scrollHeight;
  }

  var wrap = el('div', 'lc-drop-root');
  wrap.appendChild(scrim); wrap.appendChild(sheet);
  scrim.onclick = closeDetails;
  document.body.appendChild(wrap);
  detailsEl = wrap;
  render();
  body.scrollTop = body.scrollHeight;
  // окно живое: перерисовываем по событиям ответа и раз в секунду (таймер шага)
  var queued = 0;
  var later = function () { if (queued || !detailsEl) return; queued = setTimeout(function () { queued = 0; if (detailsEl === wrap) { refresh(); render(); } }, 120); };
  if (O.bus && O.bus.on) ['part', 'msg', 'status', 'idle', 'todo', 'open'].forEach(function (name) {
    var off = O.bus.on(name, later);
    detailsOff.push(typeof off === 'function' ? off : function () { if (O.bus.off) O.bus.off(name, later); });
  });
  detailsTimer = setInterval(function () {
    if (detailsEl === wrap) render();
    else clearInterval(detailsTimer);
  }, 700);
  if (O.playSfx) { try { O.playSfx('open'); } catch (e) {} }
}
if (typeof O !== 'undefined') O.liryOpenDetails = openDetails;

function build() {
  root = el('div', 'liry');
  root.dataset.state = 'idle';
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', 'Liry');
  // Маскот — это живая кнопка анимации. Подробности шага открываются из строки
  // статуса в чате, поэтому обычное нажатие не уводит пользователя в отдельное окно.
  root.addEventListener('click', function () {
    if (typeof O.liryAnimate === 'function') O.liryAnimate();
  });
  var ring = el('div', 'liry-ring');
  var inner = el('div', 'liry-inner');
  var poster = el('img', 'liry-layer liry-poster');
  poster.src = asset('poster');
  poster.alt = '';
  poster.draggable = false;
  artEl = el('img', 'liry-layer liry-art');
  artEl.alt = '';
  artEl.draggable = false;
  inner.appendChild(poster);
  inner.appendChild(artEl);
  for (var i = 0; i < 2; i++) {
    var v = el('video', 'liry-layer liry-video');
    v.muted = true; v.loop = true; v.playsInline = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.preload = 'auto';
    v.poster = BLANK;
    v.disablePictureInPicture = true;
    inner.appendChild(v);
    videos.push(v);
  }
  ring.appendChild(inner);
  pillEl = el('div', 'liry-pill');
  var name = el('span', 'liry-name'); name.textContent = 'Liry';
  var sep = el('span', 'liry-sep'); sep.textContent = '·';
  statusEl = el('span', 'liry-status');
  pillEl.appendChild(name); pillEl.appendChild(sep); pillEl.appendChild(statusEl);
  root.appendChild(ring);
  root.appendChild(pillEl);
  return root;
}

O.liryAnimate = function () {
  if (!root || !root.isConnected) return;
  var state = root.dataset.state || 'idle';
  var art = state === 'thinking' ? 'thinking' : state === 'done' ? 'done' : state === 'error' ? 'error' : 'working';
  showMedia({ kind: 'art', name: art, nonce: Date.now() });
  root.classList.remove('liry-tap');
  void root.offsetWidth;
  root.classList.add('liry-tap');
  setTimeout(function () { if (root) root.classList.remove('liry-tap'); }, 520);
};

function still() { return typeof O !== 'undefined' && O.S && O.S.opts && O.S.opts.anim === false; }
/* Клипы отдаём плееру как blob: сервер ресурсов Android не умеет перемотку, и зацикленный клип замирал на последнем кадре. */
var clipBlobs = {};
function clipUrl(path) {
  if (!clipBlobs[path]) clipBlobs[path] = fetch(path).then(function (r) { if (!r.ok) throw new Error('clip'); return r.blob(); })
    .then(function (b) { return URL.createObjectURL(b); }).catch(function () { delete clipBlobs[path]; return path; });
  return clipBlobs[path];
}
if (typeof O !== 'undefined') O.liryClipUrl = clipUrl;
function canPlay() {
  return !still() && !document.hidden && inView && !covered;
}
function pauseVideos(except) {
  videos.forEach(function (v, i) { if (i !== except && !v.paused) v.pause(); });
}
function playActive() {
  if (!canPlay()) { pauseVideos(-1); return; }
  if (currentMedia.indexOf('video:') !== 0) return;
  var v = videos[activeVideo];
  if (v && v.paused) {
    var p = v.play();
    if (p && p.catch) p.catch(function () { /* autoplay refused: poster stays, retry on gesture */ });
  }
}

var mediaTimer = 0, mediaFirst = true;
// Быстрая череда состояний (например «читаю» → «пишу» за доли секунды) не должна мигать чужими клипами:
// показываем только последнее, которое продержалось 140 мс. Самый первый клип и повтор текущего идут сразу.
function showMedia(media) {
  var key = media.kind + ':' + media.name + (media.nonce || '');
  if (key === currentMedia || mediaFirst) { mediaFirst = false; clearTimeout(mediaTimer); showMediaNow(media); return; }
  clearTimeout(mediaTimer);
  mediaTimer = setTimeout(function () { showMediaNow(media); }, 140);
}
// Заглушка нужна только до первого кадра: потом она просвечивала из-под сдвинутых клипов (тёмное пятно над кругом).
function markMedia() { if (artEl && artEl.parentNode) artEl.parentNode.classList.add('has-media'); }
var BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
function showMediaNow(media) {
  var key = media.kind + ':' + media.name + (media.nonce || '');
  if (key === currentMedia) { playActive(); return; }
  currentMedia = key;
  if (media.kind === 'art') {
    var src = asset(media.name);
    var reveal = function () {
      if (currentMedia !== key) return;
      markMedia();
      artEl.classList.add('on');
      videos.forEach(function (v) { v.classList.remove('on'); });
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(function () { pauseVideos(-1); }, 500);
    };
    if (artEl.getAttribute('src') === src && artEl.complete) reveal();
    else {
      artEl.onload = reveal;
      artEl.onerror = function () { if (currentMedia === key) { currentMedia = ''; showMedia({ kind: 'video', name: 'working' }); } };
      artEl.src = src;
      if (artEl.complete && artEl.naturalWidth) reveal();
    }
    return;
  }
  // video crossfade on the inactive element
  var next = 1 - activeVideo;
  var v = videos[next], old = videos[activeVideo];
  var src = asset(media.name);
  var revealed = false;
  var reveal = function () {
    if (revealed || currentMedia !== key) return;
    if (v.dataset.ready !== src || v.readyState < 2) return;   // этот клип ещё не готов — остаётся прежний кадр
    revealed = true;
    activeVideo = next;
    markMedia();
    artEl.classList.remove('on');
    v.classList.add('on');
    old.classList.remove('on');
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(function () { pauseVideos(activeVideo); }, 520);
    playActive();
  };
  v.loop = media.loop !== false;
  v.onended = media.loop === false ? function () { if (behav && behav.nonce === media.nonce) { behavEnded(); } } : null;
  if (v.dataset.clip !== src) {
    v.dataset.clip = src;
    v.dataset.ready = '';
    clipUrl(src).then(function (url) {
      if (v.dataset.clip !== src) return;
      v.addEventListener('loadeddata', function () { if (v.dataset.clip === src) { v.dataset.ready = src; reveal(); } }, { once: true });
      v.src = url;
      if (currentMedia === key && canPlay()) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
    });
  } else if (media.name === 'done' || media.loop === false) {
    try { v.currentTime = 0; } catch (e) {}
  }
  if (still()) { reveal(); return; }
  // меняем клип только когда новый кадр уже нарисован
  var painted = function () { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(function () { reveal(); }); else reveal(); };
  v.addEventListener('playing', function () { painted(); setTimeout(reveal, 180); }, { once: true });
  setTimeout(reveal, 700);
  setTimeout(reveal, 2000);
  if (canPlay()) {
    var p = v.play();
    if (p && p.catch) p.catch(reveal);
  } else reveal();
}

// Сторож круга: WebView может выгрузить видео (свернули, не хватило памяти) — тогда перезагружаем клип,
// а пока он пуст, под ним виден обычный портрет.
var lostSince = 0;
function watchRing() {
  if (!root || currentMedia.indexOf('video:') !== 0 || document.hidden) { lostSince = 0; return; }
  var v = videos[activeVideo];
  if (!v || !v.classList.contains('on')) { lostSince = 0; return; }
  if (v.readyState >= 2 && !v.error) { lostSince = 0; if (v.paused && canPlay()) playActive(); return; }
  if (!lostSince) { lostSince = Date.now(); return; }
  if (Date.now() - lostSince < 1200) return;
  lostSince = 0;
  var src = v.dataset.clip;
  if (!src) return;
  clipUrl(src).then(function (url) {
    if (v.dataset.clip !== src) return;
    v.addEventListener('loadeddata', function () { v.dataset.ready = src; if (canPlay()) playActive(); }, { once: true });
    v.src = url; v.load();
  });
}

function applyState(st) {
  var label = O.tr ? O.tr(st.labelEn, st.label) : st.label;
  if (st.state !== currentState) {
    currentState = st.state;
    root.dataset.state = st.state;
  }
  if (label !== currentLabel) {
    currentLabel = label;
    statusEl.textContent = label;
    root.setAttribute('aria-label', 'Liry: ' + label);
    ACTLOG.unshift({ sid: O.S.sid, label: label, state: st.state, ts: Date.now(), sub: lastDetail });
    if (ACTLOG.length > 40) ACTLOG.pop();
    pillEl.classList.remove('pop'); void pillEl.offsetWidth; pillEl.classList.add('pop');
  }
  showMedia(st.media);
}

// Activity smoothing: first activity shows at once, later ones at most every
// MIN_HOLD, and a finished tool's activity lingers GRACE while still busy.
function smoothActivity(raw, busy, now) {
  if (!busy) { shownActivity = null; activityRawGoneAt = 0; return null; }
  var rawKey = raw ? raw.activity + '|' + raw.label : '';
  var shownKey = shownActivity ? shownActivity.activity + '|' + shownActivity.label : '';
  if (raw && rawKey !== shownKey) {
    if (!shownActivity || now - activitySince >= MIN_HOLD) {
      shownActivity = raw; activitySince = now; activityRawGoneAt = 0;
    }
    // else: keep current; poll will apply the pending one after MIN_HOLD
  } else if (raw) {
    activityRawGoneAt = 0;
  } else if (shownActivity) {
    if (!activityRawGoneAt) activityRawGoneAt = now;
    if (now - activityRawGoneAt >= GRACE && now - activitySince >= MIN_HOLD) {
      shownActivity = null; activityRawGoneAt = 0;
    }
  }
  return shownActivity;
}


// ---------- поведение Лири: живые клипы из ui/liry ----------
// Пока пользователь печатает, Лири смотрит на поле ввода; после отправки показывает «класс»;
// если ничего не происходит, занимается своими делами по случайной цепочке и засыпает.
var CLIPS = {
  typing: 'liry/01-typing-look-down.mp4', surprised: 'liry/02-typing-surprised.mp4',
  erased: 'liry/03-erased-question.mp4', sent: 'liry/04-sent-thumbs-up.mp4',
  error: 'liry/12-error-shrug.mp4', lie: 'liry/sleep-1-lie-down.mp4',
  sleep: 'liry/sleep-2-sleeping-loop.mp4', wake: 'liry/sleep-3-wake-up.mp4'
};
var IDLE_CHAIN = ['liry/05-bored-waiting.mp4', 'liry/06-idle-phone.mp4', 'liry/07-idle-tea.mp4', 'liry/08-idle-book.mp4', 'liry/09-idle-stretch-yawn.mp4'];
// Звенья цепочки: переходный клип между соседними позами, затем сама поза.
var TR = {
  'neutral>bored': 'liry/t-neutral-to-bored.mp4', 'bored>phone': 'liry/t-bored-to-phone.mp4',
  'phone>tea': 'liry/t-phone-to-tea.mp4', 'tea>book': 'liry/t-tea-to-book.mp4', 'book>stretch': 'liry/t-book-to-stretch.mp4',
  'neutral>typing': 'liry/t-neutral-to-typing.mp4', 'phone>typing': 'liry/t-phone-to-typing.mp4', 'typing>neutral': 'liry/t-typing-to-neutral.mp4'
};
var POSE = { bored: 'liry/05-bored-waiting.mp4', phone: 'liry/06-idle-phone.mp4', tea: 'liry/07-idle-tea.mp4', book: 'liry/08-idle-book.mp4', stretch: 'liry/09-idle-stretch-yawn.mp4' };
var ORDER = ['bored', 'phone', 'tea', 'book', 'stretch'];
var chainQ = [], curPose = 'neutral', chainAt = 0;
function buildChain() {
  // случайный отрезок порядка: старт с 0 или 1, длина 2–5 звеньев; иногда обрываем раньше
  var start = Math.random() < 0.65 ? 0 : 1, len = 2 + Math.floor(Math.random() * 4);
  var poses = ORDER.slice(start, Math.min(ORDER.length, start + len)), q = [], from = 'neutral';
  poses.forEach(function (p) {
    var t = TR[from + '>' + p];
    if (t) q.push({ name: t, pose: null });
    q.push({ name: POSE[p], pose: p });
    from = p;
  });
  return q;
}
function nextLink() {
  var l = chainQ.shift(); if (!l) { curPose = 'neutral'; return false; }
  if (l.pose) curPose = l.pose;
  playClip(l.name, !!l.loop); return true;
}
O._liryChain = buildChain;
var IDLE_AFTER = 22000, SLEEP_AFTER = 150000, TYPING_HOLD = 2600;
var behav = null, behavSeq = 0, lastAct = Date.now(), typingUntil = 0, nextIdleAt = 0, sleeping = false, lastIdleClip = '';
var lastKeyAt = 0, keyBurst = 0, surprisedAt = 0, prevLen = 0;

function playClip(name, loop, hold) {
  behav = { name: name, loop: loop, nonce: '#' + (++behavSeq), until: hold ? Date.now() + hold : 0 };
  queueRefresh();
}
function behavEnded() {
  var was = behav; behav = null;
  if (was && was.name === CLIPS.wake) sleeping = false;
  if (was && was.name === CLIPS.lie) { playClip(CLIPS.sleep, true); return; }
  if (was && was.name === TR['typing>neutral']) curPose = 'neutral';
  if (chainQ.length && nextLink()) return;
  lastAct = Math.max(lastAct, Date.now() - IDLE_AFTER + 5000);
  nextIdleAt = Date.now() + 5000 + Math.random() * 9000;
  queueRefresh();
}
function isIdleClip(n) {
  if (IDLE_CHAIN.indexOf(n) >= 0) return true;
  for (var k in TR) if (TR[k] === n && k.indexOf('typing') < 0) return true;
  return false;
}
function touchAct() {
  var now = Date.now();
  lastAct = now;
  if (sleeping && !(behav && behav.name === CLIPS.wake)) { playClip(CLIPS.wake, false); }
  else if (behav && behav.loop === false && isIdleClip(behav.name)) { chainQ = []; behav = null; curPose = 'neutral'; }
  nextIdleAt = 0;
}
function onTyping(e) {
  var t = e.target;
  if (!t || t.tagName !== 'TEXTAREA' || !t.closest('#composer')) return;
  var now = Date.now(), len = t.value.length;
  touchAct();
  if (len === 0 && prevLen > 6) { playClip(CLIPS.erased, false); prevLen = 0; return; }
  prevLen = len;
  if (len === 0) return;
  if (now - lastKeyAt < 260) keyBurst++; else keyBurst = 0;
  lastKeyAt = now; typingUntil = now + TYPING_HOLD;
  if (keyBurst > 9 && now - surprisedAt > 45000) { surprisedAt = now; keyBurst = 0; playClip(CLIPS.surprised, false); return; }
  var inType = behav && (behav.name === CLIPS.typing || behav.name === CLIPS.surprised || behav.name === TR['neutral>typing'] || behav.name === TR['phone>typing']);
  if (!inType) {
    var tin = TR[(curPose === 'phone' ? 'phone' : 'neutral') + '>typing'];
    chainQ = []; curPose = 'neutral';
    if (tin && !sleeping) { playClip(tin, false); chainQ.push({ name: CLIPS.typing, pose: null, loop: true }); }
    else playClip(CLIPS.typing, true);
  }
}
function behaviourOverride(picked, d, voice, now) {
  var calm = (picked.state === 'idle' || picked.state === 'error') && !voice;
  if (!calm) { if (behav && behav.loop === false && behav.name !== CLIPS.error) behav = null; if (d.busy || voice) { lastAct = now; sleeping = false; } return picked; }
  // печатал и затих: вернуться к обычному виду
  if (behav && behav.name === CLIPS.typing && now > typingUntil) {
    if (TR['typing>neutral']) playClip(TR['typing>neutral'], false); else behav = null;
  }
  if (!behav && !sleeping) {
    var idle = now - lastAct;
    if (idle > SLEEP_AFTER) { sleeping = true; playClip(CLIPS.lie, false); }
    else if (idle > IDLE_AFTER && now >= nextIdleAt) {
      chainQ = buildChain(); nextLink();
    }
  }
  if (!behav) return picked;
  var label = sleeping ? 'Спит' : picked.label;
  return { state: picked.state, label: sleeping ? 'Спит' : picked.label, labelEn: sleeping ? 'Sleeping' : picked.labelEn, icon: picked.icon,
    media: { kind: 'video', name: behav.name, loop: behav.loop, nonce: behav.nonce } };
}

function refresh() {
  if (!root || !root.isConnected) return;
  var S = O.S || {};
  var title = document.querySelector('.liry-session-title');
  if (title) {
    var session = (S.sessions || []).find(function (x) { return x.id === S.sid; });
    title.textContent = O.sessionTitle ? O.sessionTitle(session || null) : (session && session.title || 'Liry Code');
    title.title = title.textContent;
  }
  var now = Date.now();
  var d = deriveStatus(S.status, S.sid);
  if (prevBusy === null) { prevBusy = d.busy; prevBusyHere = d.busyHere; }
  var finishedHere = prevBusyHere && !d.busyHere;
  var finishedAll = !S.sid && prevBusy && !d.busy;
  if ((finishedHere || finishedAll) && !suppressDone && now >= errorUntil) doneUntil = now + DONE_MS;
  if (!d.busy) suppressDone = false;
  prevBusy = d.busy; prevBusyHere = d.busyHere;

  document.documentElement.dataset.busy = d.busy ? '1' : '0';
  var vc = document.querySelector('.vc');
  covered = !!(vc && vc.classList.contains('open'));
  syncVoiceThinking(vc);
  var voice = O.voiceChatActive ? ((vc && vc.dataset.state) || 'listening') : null;

  var raw = null;
  if (d.busy && S.sid && O.msgs) {
    try { raw = activityFromMessages(O.msgs(S.sid).list); } catch (e) { raw = null; }
  }
  var activity = smoothActivity(raw, d.busy && !voice, now);
  lastDetail = d.busy ? runningDetail() : '';

  var picked = pickState({
    voice: voice,
    error: now < errorUntil,
    retry: d.retry,
    busy: d.busy,
    busyHere: d.busyHere,
    activity: activity,
    done: now < doneUntil
  });
  picked = behaviourOverride(picked, d, voice, now);
  applyState(picked);
  if (!canPlay()) pauseVideos(-1); else playActive();
}

// Voice-chat screen owns its avatar layers (voicechat.js) and maps its
// thinking mode to the working video. Without touching that module, mirror
// the thinking still into its existing art layer while data-liry="thinking"
// (voicechat's own debounce/crossfade still apply; every other mode is left
// entirely to voicechat). Idempotent if voicechat learns the art itself.
var vcWatched = null;
function syncVoiceThinking(vc) {
  if (!vc) return;
  if (vc !== vcWatched) {
    vcWatched = vc;
    if ('MutationObserver' in window) {
      new MutationObserver(function () { syncVoiceThinking(vc); })
        .observe(vc, { attributes: true, attributeFilter: ['data-liry', 'class'] });
    }
  }
  if (!vc.classList.contains('open') || vc.dataset.liry !== 'thinking') return;
  var art = vc.querySelector('.vc-liry-art');
  if (!art) return;
  var src = asset('thinking');
  if (src && art.getAttribute('src') !== src) art.src = src;
  art.classList.add('on');
  var vid = vc.querySelector('.vc-liry-video');
  if (vid) { vid.classList.remove('on'); if (!vid.paused) vid.pause(); }
}

var refreshQueued = false;
function queueRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  setTimeout(function () { refreshQueued = false; refresh(); }, 60);
}

function mount(top) {
  if (root && root.isConnected) return;
  if (!root) build();
  top.classList.add('liry-top');
  var slot = top.querySelector('.liry-slot');
  if (slot && !slot.querySelector('.liry-session-title')) {
    var title = el('div', 'liry-session-title');
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '1');
    slot.appendChild(title);
  }
  if (slot) slot.appendChild(root);
  else {
    var statusBtn = top.querySelector('.top-status-btn');
    if (statusBtn) top.insertBefore(root, statusBtn); else top.appendChild(root);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      inView = es[0].isIntersecting;
      if (!inView) pauseVideos(-1); else playActive();
    }, { rootMargin: '40px' }).observe(root);
  }
  refresh();
}

function watch() {
  var top = document.getElementById('top');
  if (top) { mount(top); return; }
  var deadline = Date.now() + 20000;
  var mo = new MutationObserver(function () {
    var t = document.getElementById('top');
    if (t) { mo.disconnect(); mount(t); }
    else if (Date.now() > deadline) mo.disconnect();
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
}

function init() {
  watch();
  // Re-mount if the header is ever rebuilt; also drives done/error expiry,
  // voice state and activity debounce without depending on bus coverage.
  setInterval(watchRing, 900);
  setInterval(function () {
    if (!root || !root.isConnected) {
      var top = document.getElementById('top');
      if (top) mount(top);
      return;
    }
    if (!document.hidden) refresh();
  }, 650);
  if (O.bus && O.bus.on) {
    ['status', 'idle', 'msg', 'part', 'open', 'sessions', 'conn'].forEach(function (e) { O.bus.on(e, queueRefresh); });
    O.bus.on('serror', function (p) {
      var name = p && p.error && p.error.name;
      if (name === 'MessageAbortedError') { suppressDone = true; return; }
      if (p && p.sessionID && O.S && O.S.sid && p.sessionID !== O.S.sid) return;
      errorUntil = Date.now() + ERROR_MS;
      doneUntil = 0;
      playClip(CLIPS.error, false);
      queueRefresh();
    });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseVideos(-1); else refresh();
  });
  if (reduced && reduced.addEventListener) reduced.addEventListener('change', refresh);
  // If muted autoplay was refused, the first touch anywhere unlocks it.
  document.addEventListener('pointerdown', function () { playActive(); touchAct(); }, { passive: true });
  document.addEventListener('input', onTyping, true);
  document.addEventListener('keydown', function () { if (sleeping) touchAct(); }, true);
  O.bus && O.bus.on && O.bus.on('send', function () { prevLen = 0; typingUntil = 0; if (!sleeping) playClip(CLIPS.sent, false); });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
})();
