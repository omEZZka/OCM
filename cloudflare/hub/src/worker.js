/**
 * Liry Code Hub — один бесплатный Cloudflare Worker:
 *   • общий API (ключи админа, ротация, квоты, проверка своих API раз в 5 минут);
 *   • лента новостей.
 * Состояние лежит в Durable Objects, KV не нужен. Инструкция: ../README.md
 */
import { Pool, News } from './objects.js';
import { PROVIDERS, isProvider, upstream, cleanBase, parseModelList, modelKind } from './providers.js';
import { classify } from './pool.js';

export { Pool, News };

const CORS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400'
};
const json = (o, s = 200, extra = {}) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', ...extra } });

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
}
const bearer = req => (/^Bearer (.+)$/.exec(req.headers.get('Authorization') || '') || [])[1] || '';
const isAdmin = (req, env) => !!env.ADMIN_TOKEN && safeEqual(bearer(req), env.ADMIN_TOKEN);
const userToken = req => { const t = bearer(req); return /^u_[A-Za-z0-9_-]{16,64}$/.test(t) ? t : ''; };

const call = (env, name, body) => env[name].get(env[name].idFromName('main')).fetch('https://do/', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json().then(j => ({ status: r.status, ...j })));
export const pool = (env, body) => call(env, 'POOL', body);

/* ---------- обращение к провайдеру ---------- */
const OPTIONAL = ['stream_options', 'parallel_tool_calls', 'max_completion_tokens', 'reasoning_effort', 'store', 'user', 'metadata'];
/** Cloudflare Workers AI не принимает content массивом частей (Bad input: 'array' not in
 *  'string'), а приложение шлёт именно так. Для него склеиваем текстовые части в строку,
 *  картинки/файлы заменяем пометкой; остальные поля сообщения (tool_calls и т.п.) целы. */
function flattenContent(content) {
  if (typeof content === 'string') return content;
  if (content == null) return '';
  if (!Array.isArray(content)) return String(content);
  return content.map(part => {
    if (typeof part === 'string') return part;
    if (!part || typeof part !== 'object') return '';
    if (typeof part.text === 'string') return part.text;
    if (part.type === 'image_url' || part.type === 'image' || part.type === 'input_image') return '[изображение]';
    if (part.type === 'file' || part.type === 'input_file') return '[файл]';
    if (typeof part.content === 'string') return part.content;
    return '';
  }).filter(Boolean).join('\n');
}
const flattenMessages = messages => messages.map(m => m && typeof m === 'object' ? { ...m, content: flattenContent(m.content) } : m);
function buildBody(src, model, minimal, provider) {
  const out = { model, messages: provider === 'cloudflare' ? flattenMessages(src.messages) : src.messages };
  const keys = minimal
    ? ['stream', 'temperature', 'top_p', 'stop']
    : ['stream', 'temperature', 'top_p', 'tools', 'tool_choice', 'stop', 'frequency_penalty', 'presence_penalty', 'response_format', 'seed'];
  for (const k of keys) if (src[k] !== undefined) out[k] = src[k];
  out.max_tokens = Math.min(Number(src.max_tokens ?? src.max_completion_tokens) || 4096, 8192);
  if (!minimal && src.stream_options) out.stream_options = src.stream_options;
  return out;
}
/** Cloudflare в стриме отдаёт delta.content числом (0) или null, клиент валидирует string
 *  и падает. Приводим content к строке и выкидываем нестандартный usage.neurons. */
function normalizeChatJson(j) {
  if (!j || typeof j !== 'object') return j;
  for (const c of Array.isArray(j.choices) ? j.choices : []) {
    for (const holder of [c?.delta, c?.message]) {
      if (holder && 'content' in holder && typeof holder.content !== 'string')
        holder.content = holder.content == null ? '' : String(holder.content);
    }
    if (c && 'text' in c && typeof c.text !== 'string') c.text = c.text == null ? '' : String(c.text);
  }
  if (j.usage && typeof j.usage === 'object') delete j.usage.neurons;
  return j;
}
/** SSE-поток с нормализацией каждого чанка; события могут резаться по границе чанков. */
function normalizeStream(body) {
  const dec = new TextDecoder(), enc = new TextEncoder();
  let buf = '';
  const emit = (controller, block) => {
    const lines = block.split(/\r?\n/);
    const data = lines.filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart());
    if (!data.length) { controller.enqueue(enc.encode(block + '\n\n')); return; }
    const raw = data.join('\n');
    if (raw === '[DONE]') { controller.enqueue(enc.encode('data: [DONE]\n\n')); return; }
    let out = raw;
    try { out = JSON.stringify(normalizeChatJson(JSON.parse(raw))); } catch {}
    const rest = lines.filter(l => !l.startsWith('data:'));
    controller.enqueue(enc.encode([...rest, 'data: ' + out].join('\n') + '\n\n'));
  };
  return body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
        const block = buf.slice(0, i), sep = /\r?\n\r?\n/.exec(buf.slice(i))[0];
        buf = buf.slice(i + sep.length);
        if (block.trim()) emit(controller, block);
      }
    },
    flush(controller) { buf += dec.decode(); if (buf.trim()) emit(controller, buf.trim()); }
  }));
}
async function chatResponse(up, stream) {
  const h = up.response.headers;
  const headers = { ...CORS, 'Cache-Control': 'no-store' };
  if (stream) return new Response(normalizeStream(up.response.body),
    { headers: { ...headers, 'Content-Type': h.get('content-type') || 'text/event-stream' } });
  const text = await up.response.text().catch(() => '');
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!j) return new Response(text, { headers: { ...headers, 'Content-Type': h.get('content-type') || 'application/json' } });
  return new Response(JSON.stringify(normalizeChatJson(j)), { headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
}
/** headersOnly: таймаут только до начала ответа, чтобы длинный поток не обрывался на середине. */
async function fetchUpstream(key, path, init = {}, ms = 120000, headersOnly = false) {
  const u = upstream(key, path), ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(u.url, { ...init, method: init.method || 'POST', headers: u.headers, redirect: 'manual', signal: ac.signal });
    // 'error' в Workers с compatibility_date раньше 2026-12-22 бросает TypeError, поэтому редирект проверяем сами
    if (r.status >= 300 && r.status < 400) { clearTimeout(timer); return { network: true, error: 'redirect ' + r.status }; }
    if (headersOnly && r.ok) clearTimeout(timer);
    return { response: r, done: () => clearTimeout(timer) };
  } catch (e) { clearTimeout(timer); return { network: true, error: String(e) }; }
}
async function toResult(up) {
  if (up.network) return { network: true };
  const r = up.response;
  const body = r.ok ? '' : await r.clone().text().catch(() => '');
  if (!r.ok) up.done();
  return { status: r.status, retryAfter: r.headers.get('retry-after'), body };
}

/** Пустой успешный ответ — тоже ошибка: чат без choices, генерация без data. Стрим не трогаем. */
async function emptyOk(up, kind) {
  const j = await up.response.clone().json().catch(() => null);
  if (!j) return true;
  return kind === 'image' ? !(Array.isArray(j.data) && j.data.some(d => d && (d.b64_json || d.url)))
    : !(Array.isArray(j.choices) && j.choices.length);
}

/* ---------- честная причина отказа ---------- */
const span = ms => ms < 90e3 ? Math.max(1, Math.ceil(ms / 1000)) + ' сек' : ms < 90 * 60e3 ? Math.ceil(ms / 60e3) + ' мин' : Math.ceil(ms / 3600e3) + ' ч';
/** Текст ошибки провайдера без ключей и длинных токенов. */
function upstreamNote(res) {
  if (!res) return '';
  if (res.network) return 'нет связи с провайдером';
  let t = String(res.body || '');
  try { const j = JSON.parse(t); t = (Array.isArray(j) ? j[0] : j)?.error?.message || j.message || j.detail || t; } catch {}
  t = String(t).replace(/(sk|gsk|key|csk|nvapi|AIza)[-_A-Za-z0-9]{8,}/g, '•••').replace(/[A-Za-z0-9_-]{32,}/g, '•••').replace(/\s+/g, ' ').trim().slice(0, 160);
  return 'HTTP ' + res.status + (t ? ': ' + t : '');
}
/** Постоянные причины отдаём кодом, который приложение не повторяет по кругу; временные — 429/503. */
function refusal(why, res) {
  const wait = why?.until ? Math.max(1000, why.until - Date.now()) : 30e3;
  const [status, text] = {
    no_keys: [403, 'У этого провайдера не добавлено ни одного ключа'],
    auth: [403, 'Провайдер не принял ключ для этой модели. Проверьте ключ в «Общем API» или выберите другую модель'],
    quota: [403, 'Квота этой модели исчерпана, вернётся через ' + span(wait) + '. Выберите другую модель'],
    rate: [429, 'Лимит запросов к модели, повторите через ' + span(wait)],
    down: [503, 'Провайдер этой модели сейчас не отвечает']
  }[why?.code || 'down'];
  const note = upstreamNote(res);
  return json({ error: { code: why?.code || 'down', message: text + (note ? ' (' + note + ')' : '') }, message: text }, status,
    status === 403 ? {} : { 'Retry-After': String(Math.min(600, Math.ceil(wait / 1000))) });
}

/** Проверка ключа: список моделей, при неудаче — крошечный запрос. */
export async function pingKey(key, model) {
  const t0 = Date.now();
  const up = await fetchUpstream(key, '/models', { method: 'GET' }, 15000);
  let res = await toResult(up);
  if (res.status !== 200 && model) {
    const c = await fetchUpstream(key, '/chat/completions', { body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply OK' }], max_tokens: 8 }) }, 20000);
    res = await toResult(c);
    if (res.status === 200) return { ok: true, ms: Date.now() - t0, status: 200, via: 'chat', cls: classify(res, key.provider, Date.now(), key.base) };
  }
  const cls = classify(res, key.provider, Date.now(), key.base);
  let models = [];
  if (res.status === 200) models = parseModelList(key.provider, await up.response.json().catch(() => null));
  return { ok: res.status === 200, ms: Date.now() - t0, status: res.status || 0, via: 'models', cls, models, error: res.network ? 'нет связи с сервером' : undefined };
}

/** Обычный запрос пользователя: до 4 попыток на разных ключах. */
async function chat(req, env, user) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.model !== 'string' || !Array.isArray(body.messages)) return json({ error: 'invalid_request' }, 400);
  const r = await pool(env, { op: 'resolve', model: body.model });
  if (!r.model) return r.why ? refusal(r.why) : json({ error: { code: 'model_unavailable', message: 'Эту модель администратор выключил или убрал' } }, 404);
  const m = r.model, tried = [];
  if (modelKind(m.model, m.kind) === 'image') return json({ error: { code: 'image_model', message: 'Это картиночная модель: запрос идёт в /v1/images/generations' } }, 400);
  let last = null, why = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const l = await pool(env, { op: 'lease', group: m.group, model: m.model, exclude: tried, user, skipLimit: attempt > 0 });
    if (l.error === 'rate') return json({ error: { code: 'user_rate', message: 'Слишком много запросов, подождите' } }, 429, { 'Retry-After': String(l.retry || 30) });
    if (!l.key) { why = l.why; break; }
    tried.push(l.key.id);
    let up = await fetchUpstream(l.key, '/chat/completions', { body: JSON.stringify(buildBody(body, m.model, false, l.key.provider)) }, 120000, true);
    let res = await toResult(up);
    if (res.status === 400 || res.status === 422) {      // лишний параметр: пробуем в минимальном виде
      const again = await fetchUpstream(l.key, '/chat/completions', { body: JSON.stringify(buildBody(body, m.model, true, l.key.provider)) }, 120000, true);
      const r2 = await toResult(again);
      if (r2.status !== 400 && r2.status !== 422) { up = again; res = r2; }
    }
    let cls = classify(res, l.key.provider, Date.now(), l.key.base);
    if (cls.kind === 'ok' && !body.stream && await emptyOk(up, 'text')) cls = { kind: 'transient', reason: 'empty' };
    await pool(env, { op: 'report', keyId: l.key.id, cls, upstream: m.model, model: m.id, note: cls.kind === 'ok' ? '' : cls.reason === 'empty' ? 'пустой ответ'
        : upstreamNote(res) + ((/try again in\s+[\d:]+/i.exec(String(res.body || '')) || [''])[0] && !/try again/i.test(upstreamNote(res))
          ? ' ' + /try again in\s+[\d:]+/i.exec(String(res.body || ''))[0] : '') });
    if (cls.kind === 'ok') return chatResponse(up, !!body.stream);
    if (cls.kind === 'client') return json({ error: 'upstream_rejected', status: res.status, message: String(res.body).slice(0, 400) }, res.status || 400);
    last = res;
  }
  // ключей не осталось: выясняем настоящую причину и показываем ответ провайдера
  if (!why) why = (await pool(env, { op: 'lease', group: m.group, model: m.model, user, skipLimit: true })).why;
  return refusal(why || { code: 'down' }, last);
}


/** Edit-вход генератора: только data URI/base64, максимум 2 фото (персонаж + поза), http-URL не принимаются. */
export function editImages(body) {
  const raw = [];
  if (Array.isArray(body.images)) raw.push(...body.images);
  else if (body.images !== undefined) return null;
  for (const k of ['character_image', 'image', 'image_url', 'pose_image']) if (typeof body[k] === 'string') raw.push(body[k]);
  if (!raw.length) return [];
  if (raw.length > 2) return null;
  const ok = v => typeof v === 'string' && v.length <= 12_000_000 &&
    (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/.test(v) || /^[A-Za-z0-9+/]{100,}={0,2}$/.test(v));
  return raw.every(ok) ? raw : null;
}

/** Генерация картинки: тот же пул ключей и ротация, что у чата, но /images/generations у провайдера. */
async function images(req, env, user) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.model !== 'string' || typeof body.prompt !== 'string' || !body.prompt.trim())
    return json({ error: { code: 'invalid_request', message: 'Нужны model и prompt' } }, 400);
  const edit = editImages(body);
  if (edit === null)
    return json({ error: { code: 'invalid_request', message: 'Для edit нужны 1–2 фото data URI/base64, http-URL не принимаются' } }, 400);
  const r = await pool(env, { op: 'resolve', model: body.model });
  if (!r.model) return r.why ? refusal(r.why) : json({ error: { code: 'model_unavailable', message: 'Эту модель администратор выключил или убрал' } }, 404);
  const m = r.model, tried = [];
  let last = null, why = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const l = await pool(env, { op: 'lease', group: m.group, model: m.model, exclude: tried, user, skipLimit: attempt > 0 });
    if (l.error === 'rate') return json({ error: { code: 'user_rate', message: 'Слишком много запросов, подождите' } }, 429, { 'Retry-After': String(l.retry || 30) });
    if (!l.key) { why = l.why; break; }
    tried.push(l.key.id);
    const out = { model: m.model, prompt: body.prompt, n: Math.min(Math.max(Number(body.n) || 1, 1), 4),
      size: typeof body.size === 'string' && /^\d{2,4}x\d{2,4}$/.test(body.size) ? body.size : (m.model.endsWith('nsfw-low') ? '384x512' : '512x768') };
    for (const k of ['negative_prompt', 'steps', 'cfg', 'seed', 'response_format']) if (body[k] !== undefined) out[k] = body[k];
    if (edit.length) out.images = edit;
    let up = await fetchUpstream(l.key, '/images/generations', { body: JSON.stringify(out) }, 240000, true);   // таймаут до начала ответа, тело с b64 не обрываем
    let res = await toResult(up);
    // HF Space мог спать: первый запрос его будит, но сам падает с сетевой ошибкой/503.
    // Ждём пробуждения и повторяем один раз тем же ключом; отчитываемся только финальным
    // результатом, чтобы сон не прятал модель. Ошибка квоты — не сон, повтор не поможет.
    const hfSpace = (() => { try { return new URL(l.key.base || '').hostname.endsWith('.hf.space'); } catch { return false; } })();
    if (hfSpace && (res.network || res.status === 503) && !/quota/i.test(String(res.body || ''))) {
      await new Promise(r => setTimeout(r, Number(env.WAKE_WAIT_MS) || 20000));
      up = await fetchUpstream(l.key, '/images/generations', { body: JSON.stringify(out) }, 240000, true);
      res = await toResult(up);
    }
    // Veida (и подобные): бесплатный план держит одну генерацию, предыдущая ещё рендерится —
    // 429 «current run is rendering / Active task_id». Это не квота и не падение модели:
    // ждём и повторяем тем же ключом, в пул отчитываемся только финальным результатом.
    const busyRendering = r => r.status === 429 && /rendering|active task_id/i.test(String(r.body || ''))
      && !/quota/i.test(String(r.body || ''));
    for (let retry = 0; busyRendering(res) && retry < 3; retry++) {
      await new Promise(r => setTimeout(r, Number(env.RENDER_WAIT_MS) || 25000));
      up = await fetchUpstream(l.key, '/images/generations', { body: JSON.stringify(out) }, 240000, true);
      res = await toResult(up);
    }
    let cls = classify(res, l.key.provider, Date.now(), l.key.base);
    if (cls.kind === 'ok' && await emptyOk(up, 'image')) cls = { kind: 'transient', reason: 'empty' };
    await pool(env, { op: 'report', keyId: l.key.id, cls, upstream: m.model, model: m.id, note: cls.kind === 'ok' ? '' : cls.reason === 'empty' ? 'пустой ответ' : upstreamNote(res) });
    if (cls.kind === 'ok') {
      const h = up.response.headers;
      return new Response(up.response.body, { headers: { ...CORS, 'Content-Type': h.get('content-type') || 'application/json', 'Cache-Control': 'no-store' } });
    }
    if (cls.kind === 'client') return json({ error: 'upstream_rejected', status: res.status, message: String(res.body).slice(0, 400) }, res.status || 400);
    if (busyRendering(res))   // повторы исчерпаны, рендер всё ещё занят: честная причина, модель уже скрыта отчётом выше
      return json({ error: { code: 'rendering', message: 'Предыдущая генерация ещё рендерится у провайдера, подождите и повторите' },
        message: 'Предыдущая генерация ещё рендерится у провайдера, подождите и повторите' }, 429, { 'Retry-After': '30' });
    last = res;
  }
  if (!why) why = (await pool(env, { op: 'lease', group: m.group, model: m.model, user, skipLimit: true })).why;
  return refusal(why || { code: 'down' }, last);
}

/** Модель, не ответившая на проверку за это время, убирается из списка до следующей проверки. */
export const PROBE_MS = 10000;
/** Проверка одной модели тестовым запросом (до 3 ключей). Возвращает { ok, ms, note } или null (неясно). */
async function probeModel(env, id) {
  const r = await pool(env, { op: 'resolve', model: id, probe: true });
  const m = r.model; if (!m) return null;
  const tried = [];
  let lastRes = null, lastKey = null;
  for (let i = 0; i < 3; i++) {
    const l = await pool(env, { op: 'lease', group: m.group, model: m.model, exclude: tried, user: 'probe', skipLimit: true });
    // Ключа нет: все на паузе лимита/квоты (в т.ч. после живого 429) — проверка не пройдена,
    // модель прячется до успешной следующей, а не остаётся в списке как раньше.
    if (!l.key) return { ok: false, ms: 0, note: lastRes ? upstreamNote(lastRes).split(lastKey.secret).join('•••') : 'лимит провайдера: нет доступного ключа' };
    tried.push(l.key.id);
    const t0 = Date.now();
    const img = modelKind(m.model, m.kind) === 'image';
    const ask = { model: m.model, messages: [{ role: 'user', content: 'Reply with OK' }] };
    // Картиночную модель генерацией не проверяем (квота): хватает GET /models и наличия модели в списке.
    let up = img
      ? await fetchUpstream(l.key, '/models', { method: 'GET' }, PROBE_MS)
      : await fetchUpstream(l.key, '/chat/completions', { body: JSON.stringify({ ...ask, max_tokens: 16 }) }, PROBE_MS);
    let res = await toResult(up);
    if (!img && (res.status === 400 || res.status === 422)) {          // модель не принимает max_tokens — спрашиваем без него
      up = await fetchUpstream(l.key, '/chat/completions', { body: JSON.stringify(ask) }, PROBE_MS);
      res = await toResult(up);
    }
    let cls = classify(res, l.key.provider, Date.now(), l.key.base);
    let ok = false, missing = false;
    if (cls.kind === 'ok') {
      const j = await up.response.json().catch(() => null); up.done();
      if (img) { const ids = parseModelList(l.key.provider, j); ok = ids.includes(m.model); missing = !ok; }
      else ok = !!j?.choices?.[0];
    }
    if (missing) cls = { kind: 'client', reason: 'model_missing' };   // проблема модели, ключ не наказываем
    await pool(env, { op: 'report', keyId: l.key.id, upstream: m.model, cls: ok || cls.kind !== 'ok' ? cls : { kind: 'transient', reason: 'empty' } });
    const ms = Date.now() - t0;
    if (ok) return { ok: true, ms };
    if (cls.kind === 'client' || cls.kind === 'transient' || cls.kind === 'ok') {   // проблема модели, а не ключа
      const note = res.network && ms >= PROBE_MS - 200 ? 'не ответила за ' + PROBE_MS / 1000 + ' секунд'
        : missing ? 'модели нет в списке провайдера (GET /models)'
        : cls.kind === 'ok' ? 'пустой ответ' : upstreamNote(res).split(l.key.secret).join('•••');
      return { ok: false, ms, note };
    }
    lastRes = res; lastKey = l.key;   // лимит/квота/доступ: пробуем другой ключ, все упали — проверка не пройдена
  }
  return lastRes ? { ok: false, ms: 0, note: upstreamNote(lastRes).split(lastKey.secret).join('•••') } : null;
}
export async function runProbes(env, limit = 40) {          // до 50 внешних запросов на вызов — лимит бесплатного плана
  await pool(env, { op: 'refresh' });
  const { need } = await pool(env, { op: 'needModels' });   // ключи из секретов без списка моделей
  for (const key of need || []) {
    const r = await pingKey(key, null);
    if (r.ok && r.models.length) await pool(env, { op: 'addModels', provider: key.provider, base: key.base, models: r.models });
  }
  const { models } = await pool(env, { op: 'due', limit });
  let done = 0;
  // по 5 сразу: 40 моделей проверяются меньше чем за полторы минуты даже если все молчат
  for (let i = 0; i < models.length; i += 5) {
    await Promise.all(models.slice(i, i + 5).map(async id => {
      const result = await probeModel(env, id);
      if (result) { await pool(env, { op: 'probeDone', id, ...result }); done++; }
    }));
  }
  // Картиночные модели: лёгкий GET /models раз в интервал проверки, чтобы хостинг (HF Space)
  // не засыпал. Генерацию не дёргаем — квоту не тратим. Не ответил пинг — модель сразу вне
  // списка до следующего успешного пинга или успешной генерации.
  const { models: wakes } = await pool(env, { op: 'dueWakes', limit: 10 });
  let woken = 0;
  await Promise.all((wakes || []).map(async id => {
    const r = await pool(env, { op: 'resolve', model: id, probe: true });
    const m = r.model; if (!m) return;
    const l = await pool(env, { op: 'lease', group: m.group, model: m.model, user: 'probe', skipLimit: true });
    let ok = false, note = 'пинг /models: нет доступного ключа';
    if (l.key) {
      const up = await fetchUpstream(l.key, '/models', { method: 'GET' }, PROBE_MS);
      const res = await toResult(up); up.done?.();
      ok = res.status >= 200 && res.status < 300;
      note = ok ? '' : 'пинг /models: ' + (res.network ? 'не ответила за ' + PROBE_MS / 1000 + ' секунд' : upstreamNote(res).split(l.key.secret).join('•••'));
    }
    await pool(env, { op: 'wakeDone', id, ok, note }); woken++;
  }));
  return { due: models.length, checked: done, wakes: woken };
}

/* ---------- лента ---------- */
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const dataUri = (v, max) => (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v) && v.length <= max ? v : '');
const news = (env, body) => env.NEWS.get(env.NEWS.idFromName('main')).fetch('https://do/', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());

async function newsRoute(req, env, parts) {
  const id = parts[1] && /^[a-zA-Z0-9_-]{1,40}$/.test(parts[1]) ? parts[1] : '';
  if (req.method === 'GET') return json(await news(env, { op: 'list' }), 200, { 'Cache-Control': 'public, max-age=30' });
  if (!isAdmin(req, env)) return json({ error: 'forbidden' }, 403);
  if (req.method === 'PUT') {
    if (!id) return json({ error: 'bad_id' }, 400);
    const b = await req.json().catch(() => null); if (!b) return json({ error: 'bad_json' }, 400);
    const post = { id, ts: Number.isFinite(b.ts) ? b.ts : Date.now(), edited: b.edited ? Date.now() : 0, title: str(b.title, 120), text: str(b.text, 6000), img: dataUri(b.img, 900000),
      author: { name: str(b.author && b.author.name, 40) || 'Liry', avatar: dataUri(b.author && b.author.avatar, 80000) } };
    if (!post.title && !post.text) return json({ error: 'empty' }, 400);
    return json(await news(env, { op: 'put', post }));
  }
  if (req.method === 'DELETE') { if (!id) return json({ error: 'bad_id' }, 400); return json(await news(env, { op: 'del', id })); }
  return json({ error: 'method_not_allowed' }, 405);
}

/* ---------- администрирование ---------- */
async function adminRoute(req, env, parts) {
  const act = parts[1], body = req.method === 'GET' ? {} : await req.json().catch(() => ({}));
  if (act === 'state' && req.method === 'GET') return json({ providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, { name: v.name, models: v.models, keyHint: v.keyHint || '', custom: !!v.custom }])), ...(await pool(env, { op: 'state' })) });
  if (act === 'keys' && req.method === 'POST') { const r = await pool(env, { op: 'addKeys', ...body }); return json(r, r.error ? 400 : 200); }
  if (act === 'keys' && req.method === 'DELETE') return json(await pool(env, { op: 'delKey', id: parts[2] }));
  if (act === 'keys' && parts[3] === 'reset') return json(await pool(env, { op: 'resetKey', id: parts[2] }));
  if (act === 'keys' && parts[3] === 'test') {
    const { key } = await pool(env, { op: 'keyInfo', id: parts[2] }); if (!key) return json({ error: 'nokey' }, 404);
    const first = PROVIDERS[key.provider]?.models?.[0];
    const r = await pingKey(key, first);
    if (r.cls.kind === 'ok') await pool(env, { op: 'resetKey', id: key.id }); else if (r.cls.kind !== 'client') await pool(env, { op: 'report', keyId: key.id, cls: r.cls });
    return json({ ok: r.ok, ms: r.ms, status: r.status, kind: r.cls.kind, reason: r.cls.reason || '', error: r.error, models: (r.models || []).length });
  }
  if (act === 'discover' && req.method === 'POST') {
    if (!isProvider(body.provider)) return json({ error: 'provider' }, 400);
    const { key } = await pool(env, { op: 'firstKey', provider: body.provider, base: body.base });
    if (!key) return json({ error: 'nokey', message: 'Сначала добавьте ключ этого API — без него список моделей не запросить' }, 404);
    const r = await pingKey(key, null);
    const fallback = !r.models?.length && body.provider !== 'custom';
    return json({ ok: r.ok, base: key.base || '', models: r.models?.length ? r.models : (fallback ? PROVIDERS[body.provider].models : []),
      fallback, status: r.status, kind: r.cls.kind,
      message: r.ok ? '' : (r.status === 404 ? 'Провайдер ответил 404 на /models: проверьте адрес (нужен …/v1) и что API не приватный. ID модели можно вписать вручную.'
        : r.status === 401 || r.status === 403 ? 'Ключ не принят (HTTP ' + r.status + '). ID модели можно вписать вручную.'
        : 'Список моделей получить не удалось' + (r.status ? ' (HTTP ' + r.status + ')' : '') + '. ID модели можно вписать вручную.') });
  }
  if (act === 'models' && req.method === 'PUT') return json(await pool(env, { op: 'setModels', models: body.models }));
  if (act === 'settings' && req.method === 'PUT') return json(await pool(env, { op: 'settings', probeMinutes: body.probeMinutes }));
  if (act === 'probe' && req.method === 'POST') return json(await runProbes(env));
  if (act === 'ping' && req.method === 'POST') {        // «прозвон» своего API до сохранения или уже сохранённым ключом
    let base = cleanBase(body.base);
    let secret = typeof body.key === 'string' ? body.key.trim() : '';
    if (!secret || !base) {                              // ключ уже добавлен — прозваниваем им, поле ввода пустое
      const { key } = await pool(env, { op: 'firstKey', provider: 'custom', base });
      if (key) { secret = secret || key.secret; base = base || key.base; }
    }
    if (!base) return json({ ok: false, error: 'Нужен адрес вида https://api.example.com/v1' }, 400);
    if (!secret) return json({ ok: false, error: 'Нужен ключ: вставьте его или сначала нажмите «Добавить ключи»' }, 400);
    const r = await pingKey({ provider: 'custom', base, secret }, typeof body.model === 'string' ? body.model : '');
    return json({ ok: r.ok, base, ms: r.ms, status: r.status, kind: r.cls.kind, error: r.error, models: r.models || [] });
  }
  return json({ error: 'not_found' }, 404);
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(runProbes(env)); },
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url), parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] === 'health') return json({ ok: true });
      if (parts[0] === 'news') return await newsRoute(req, env, parts);
      if (parts[0] === 'admin') return isAdmin(req, env) ? await adminRoute(req, env, parts) : json({ error: 'forbidden' }, 403);
      if (parts[0] === 'v1') {
        const admin = isAdmin(req, env), user = admin ? 'admin' : userToken(req);
        if (!user) return json({ error: 'unauthorized' }, 401);
        if (parts[1] === 'models' && req.method === 'GET') {
          const st = await pool(env, { op: 'state' });
          return json({ object: 'list', data: st.models.filter(m => m.available && m.enabled).map(m => ({ id: m.id, object: 'model', name: m.name, provider: m.provider, kind: m.kind || 'text' })) }, 200, { 'Cache-Control': 'public, max-age=60' });
        }
        if (parts[1] === 'chat' && parts[2] === 'completions' && req.method === 'POST') return await chat(req, env, user);
        if (parts[1] === 'images' && parts[2] === 'generations' && req.method === 'POST') return await images(req, env, user);
      }
      return json({ error: 'not_found' }, 404);
    } catch (e) { return json({ error: 'internal', message: String(e && e.message || e).slice(0, 200) }, 500); }
  }
};
