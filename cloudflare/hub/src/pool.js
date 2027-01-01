// Чистая логика пула ключей: без сети и без Cloudflare API, поэтому легко проверяется тестами.
import { PROVIDERS, cleanBase, modelKind } from './providers.js';

export const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
export const emptyState = () => ({ v: 1, keys: {}, models: {}, settings: { probeMinutes: {} } });

export function hash(s) {            // FNV-1a, достаточно для идентификаторов
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
export const groupOf = (provider, base) => provider === 'custom' ? 'custom:' + hash(base || '').slice(0, 4) : provider;
export const mask = s => s.length <= 8 ? '••••' : s.slice(0, 3) + '…' + s.slice(-4);

/* ---------- ключи ---------- */
export function addKeys(state, provider, secrets, { base: rawBase = '', label = '' } = {}, now = Date.now()) {
  const base = provider === 'custom' ? cleanBase(rawBase) : '';
  let added = 0, dup = 0;
  for (const raw of secrets) {
    const secret = String(raw).trim();
    if (!secret) continue;
    const id = provider.slice(0, 3) + '_' + hash(provider + base + secret);
    if (state.keys[id]) { dup++; continue; }
    state.keys[id] = { id, provider, group: groupOf(provider, base), base, secret, label, status: 'ok', until: 0, reason: '',
      used: 0, dayUsed: 0, day: dayKey(now), fails: 0, strikes: 0, lastLease: 0, lastOk: 0, reenabledAt: 0, added: now };
    added++;
  }
  return { added, dup };
}
export const dayKey = t => new Date(t).toISOString().slice(0, 10);

/** Возвращает в строй ключи, у которых вышло время ожидания. */
export function refresh(state, now) {
  let changed = false;
  for (const k of Object.values(state.keys)) {
    if (k.status !== 'ok' && k.until && k.until <= now) {
      k.status = 'ok'; k.reenabledAt = now; k.reason = ''; changed = true;
    }
    for (const [m, b] of Object.entries(k.blocks || {})) if (!b.until || b.until <= now) {
      if (b.until) { delete k.blocks[m]; changed = true; }
    }
    const d = dayKey(now);
    if (k.day !== d) { k.day = d; k.dayUsed = 0; changed = true; }
  }
  return changed;
}

/** Ближайший сброс суточной квоты провайдера (UTC), плюс минута запаса. */
export function nextReset(provider, now) {
  const hour = PROVIDERS[provider]?.resetUtcHour || 0;
  const d = new Date(now);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, 1);
  if (t <= now) t += DAY;
  return t;
}

/* ---------- выбор ключа ---------- */
const WINDOW = MIN;
/** hits: Map keyId -> массив меток времени последних выдач. */
export function load(hits, id, now) {
  const a = hits.get(id) || [];
  while (a.length && a[0] < now - WINDOW) a.shift();
  hits.set(id, a);
  return a.length;
}
/** Самый свободный из рабочих ключей группы. Так нагрузка делится ровно между всеми ключами и пользователями. */
export function lease(state, hits, group, now, exclude = [], model = '') {
  refresh(state, now);
  let best = null, bestLoad = Infinity;
  for (const k of Object.values(state.keys)) {
    if (k.group !== group || k.status !== 'ok' || exclude.includes(k.id) || blocked(k, model, now)) continue;
    const l = load(hits, k.id, now);
    if (l < bestLoad || (l === bestLoad && k.lastLease < best.lastLease)) { best = k; bestLoad = l; }
  }
  if (!best) return null;
  best.lastLease = now;
  hits.get(best.id).push(now);
  return best;
}

/** Пауза одной модели на одном ключе: остальные модели этого ключа продолжают работать. */
export function blocked(k, model, now) {
  const b = model && k.blocks?.[model];
  return b && b.until > now ? b : null;
}
/** Почему сейчас нет ключа для модели — чтобы сказать пользователю правду, а не «всё занято». */
export function explain(state, group, model, now) {
  refresh(state, now);
  const keys = Object.values(state.keys).filter(k => k.group === group);
  if (!keys.length) return { code: 'no_keys' };
  const stops = keys.map(k => blocked(k, model, now) || (k.status !== 'ok' ? { kind: k.status, until: k.until, reason: k.reason } : null));
  if (stops.some(x => !x)) return { code: 'down' };
  const soonest = stops.reduce((a, b) => (a.until <= b.until ? a : b));
  const code = soonest.kind === 'invalid' ? 'auth' : soonest.kind === 'exhausted' ? 'quota' : /rate/.test(soonest.reason) ? 'rate' : 'down';
  return { code, until: soonest.until, reason: soonest.reason || '' };
}

/* ---------- разбор ответов провайдера ---------- */
const DAY_RE = /per[\s_-]?day|daily|\bRPD\b|\bTPD\b|requests? per day|tokens? per day/i;
const MIN_RE = /per[\s_-]?(minute|second|hour)|\bRPM\b|\bTPM\b|rate[\s_-]?limit/i;
const QUOTA_RE = /insufficient[_\s]?quota|exceeded your current quota|out of (credits|quota)|credits? (exhausted|depleted)|billing|quota (exhausted|exceeded)|payment required/i;
/** UTIM: проверяется как остальные свои API, а при ошибке квоты ключ выключается ровно на сутки. */
export const utimBase = base => { try { return new URL(cleanBase(base)).hostname === 'api.utim.dev'; } catch { return false; } };
const UTIM_QUOTA_RE = /insufficient[_\s]?(quota|balance|funds|credits?)|exceeded your current quota|out of (credits|quota)|credits? (exhausted|depleted|balance)|billing|quota (exhausted|exceeded)|payment required|balance (is )?(zero|insufficient|low|empty)|no (credits|balance)|top[_\s-]?up|recharge|monthly credits|free credits/i;

export function parseRetryAfter(v, now) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (Number.isFinite(n)) return Math.max(0, n) * 1000;
  const t = Date.parse(v);
  return Number.isFinite(t) ? Math.max(0, t - now) : null;
}

/**
 * r: { status, retryAfter, body, network }
 * Вид результата: ok | client (ошибка запроса, не ключа) | transient | cooldown | exhausted | invalid
 */
export function classify(r, provider, now, base = '') {
  if (r.network) return { kind: 'transient', reason: 'network' };
  const s = r.status, body = String(r.body || '').slice(0, 1200);
  if (s >= 200 && s < 300) return { kind: 'ok' };
  const ra = parseRetryAfter(r.retryAfter, now);
  const utim = provider === 'custom' && utimBase(base);
  const exhausted = reason => ({ kind: 'exhausted', reason, until: ra != null && ra > 0 ? now + ra + 5e3 : nextReset(provider, now) });
  const utimQuota = reason => ({ kind: 'exhausted', reason, until: now + DAY });   // ключ целиком, ровно сутки с ошибки
  if (s === 402) return utim ? utimQuota('credits') : exhausted('credits');
  if (s === 401 || s === 403) {
    if (utim && UTIM_QUOTA_RE.test(body) && !/invalid|unauthori|api[_\s-]?key|permission/i.test(body)) return utimQuota('quota');
    if (QUOTA_RE.test(body) && !/invalid|unauthori|api[_\s-]?key|permission/i.test(body)) return exhausted('quota');
    // 403 «нет доступа к этой модели» — проблема пары ключ+модель, а не самого ключа
    if (s === 403 && (/model/i.test(body) || !KEY_RE.test(body))) return { kind: 'invalid', scope: 'model', reason: 'no access', until: now + HOUR };
    return { kind: 'invalid', reason: 'auth ' + s, until: now + 6 * HOUR };
  }
  if (s === 429 || (s === 503 && (/quota|rate/i.test(body) || (utim && /balance|credits/i.test(body))))) {
    const perModel = c => ({ ...c, scope: 'model' });   // лимиты провайдеры считают по моделям
    // UTIM: квота/суточный лимит — весь ключ на сутки; обычный rate limit без слов о квоте ключ на сутки не вырубает
    if (utim && (UTIM_QUOTA_RE.test(body) || DAY_RE.test(body)) && !/per[\s_-]?(minute|second|hour)|\bRPM\b|\bTPM\b/i.test(body)) return utimQuota('quota');
    if (ra != null && ra > 15 * MIN) return perModel({ kind: 'exhausted', reason: 'limit', until: now + ra + 5e3 });
    if (DAY_RE.test(body)) return perModel(exhausted('daily'));
    const rate = perModel({ kind: 'cooldown', reason: 'rate', until: now + clamp(ra ?? 30e3, 5e3, 15 * MIN) });
    if (MIN_RE.test(body)) return rate;
    if (QUOTA_RE.test(body)) return exhausted('quota');
    return rate;
  }
  if (s >= 500) return { kind: 'transient', reason: 'http ' + s };
  return { kind: 'client', reason: 'http ' + s };
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const KEY_RE = /api[_\s-]?key|token|unauthori|credential|revoked|disabled|suspended|deactivated|account/i;

/** Применяет результат запроса к состоянию ключа. */
export function applyResult(state, keyId, cls, now, model = '') {
  const k = state.keys[keyId];
  if (!k) return;
  if (model && cls.kind === 'ok' && k.blocks) delete k.blocks[model];
  // сбои сервера и лимиты по модели ставят на паузу только эту модель на этом ключе
  if (model && (cls.kind === 'transient' || cls.scope === 'model')) {
    const b = ((k.blocks ||= {})[model] ||= { fails: 0, until: 0 });
    if (cls.kind === 'transient') {
      if (++b.fails >= 3) Object.assign(b, { kind: 'cooldown', until: now + MIN, reason: cls.reason || '', fails: 0 });
    } else Object.assign(b, { kind: cls.kind, until: cls.until || now + MIN, reason: cls.reason || '', fails: 0 });
    return;
  }
  switch (cls.kind) {
    case 'ok':
      k.fails = 0; k.strikes = 0; k.lastOk = now; k.used++; k.dayUsed++;
      if (k.day !== dayKey(now)) { k.day = dayKey(now); k.dayUsed = 1; }
      break;
    case 'transient':
      if (++k.fails >= 3) { k.status = 'cooldown'; k.until = now + MIN; k.reason = cls.reason; k.fails = 0; }
      break;
    case 'cooldown':
    case 'exhausted':
    case 'invalid': {
      let until = cls.until || now + MIN;
      // ключ только что вернули в строй и он снова упёрся в лимит — ждём дольше, чтобы не дёргать провайдера
      if (cls.kind === 'exhausted' && k.reenabledAt && now - k.reenabledAt < 10 * MIN) {
        k.strikes = Math.min(6, k.strikes + 1);
        until = Math.max(until, now + k.strikes * 10 * MIN);
      }
      k.status = cls.kind === 'cooldown' ? 'cooldown' : cls.kind; k.until = until; k.reason = cls.reason || ''; break;
    }
  }
}

/* ---------- ключи из секретов GitHub / Cloudflare ---------- */
export const ENV_KEYS = { GROQ_KEYS: 'groq', GEMINI_KEYS: 'gemini', NVIDIA_KEYS: 'nvidia', OPENROUTER_KEYS: 'openrouter',
  CLOUDFLARE_AI_KEYS: 'cloudflare', MISTRAL_KEYS: 'mistral', COHERE_KEYS: 'cohere', SAMBANOVA_KEYS: 'sambanova', CEREBRAS_KEYS: 'cerebras' };
/** Ключи по одному в строке (или через запятую). Свой API: строка «https://…/v1 КЛЮЧ модель1,модель2». */
export function parseEnvKeys(env) {
  const out = [];
  for (const [name, provider] of Object.entries(ENV_KEYS))
    for (const secret of String(env?.[name] || '').split(/[\s,;]+/).filter(Boolean)) out.push({ provider, base: '', secret, models: [] });
  for (const line of [env?.CUSTOM_APIS, env?.CUSTOM_APIS_2, env?.CUSTOM_APIS_3].map(v => String(v || '')).join('\n').split(/\n+/)) {
    const [url, secret, models] = line.trim().split(/\s+/);
    const base = url ? cleanBase(url) : '';
    if (base && secret) out.push({ provider: 'custom', base, secret, models: (models || '').split(',').filter(Boolean) });
  }
  return out;
}
function putModel(state, provider, base, model, kind) {
  const id = modelId(provider, base, model);
  if (state.models[id]) { state.models[id].kind = modelKind(model, kind || state.models[id].kind); return; }
  state.models[id] = { id, provider, base, group: groupOf(provider, base), model, name: model, kind: modelKind(model, kind), enabled: true, fails: 0, checked: 0, lastOk: 0, ms: 0, note: '' };
}
/** Приводит пул в соответствие с секретами: добавляет новые ключи, убирает удалённые из секретов. */
export function syncEnv(state, env, now = Date.now()) {
  const list = parseEnvKeys(env), sig = hash(JSON.stringify(list));
  if (state.envSig === sig || (!list.length && !state.envSig)) return false;
  state.envSig = sig; state.envModels ||= {};
  const keep = new Set();
  for (const e of list) {
    const id = e.provider.slice(0, 3) + '_' + hash(e.provider + e.base + e.secret);
    keep.add(id);
    if (!state.keys[id]) { addKeys(state, e.provider, [e.secret], { base: e.base, label: 'secrets' }, now); state.keys[id].env = true; }
  }
  for (const k of Object.values(state.keys)) if (k.env && !keep.has(k.id)) delete state.keys[k.id];
  for (const e of list) {
    const group = groupOf(e.provider, e.base);
    if (e.models.length) {                     // явно названные в секрете добавляем всегда, даже если адрес уже был
      e.models.forEach(n => putModel(state, e.provider, e.base, n));
      state.envModels[group] = true;
      continue;
    }
    if (state.envModels[group]) continue;
    const names = PROVIDERS[e.provider]?.models || [];
    if (!names.length) continue;               // список придёт от провайдера при проверке
    if (!Object.values(state.models).some(m => m.group === group)) names.forEach(n => putModel(state, e.provider, e.base, n));
    state.envModels[group] = true;
  }
  for (const m of Object.values(state.models)) if (!m.kind) m.kind = modelKind(m.model);
  return true;
}
/** Группы из секретов, для которых список моделей ещё надо запросить у провайдера. */
export function needModels(state) {
  const out = new Map();
  for (const k of Object.values(state.keys))
    if (k.env && k.status === 'ok' && !state.envModels?.[k.group] && !Object.values(state.models).some(m => m.group === k.group)) out.set(k.group, k);
  return [...out.values()].slice(0, 3);
}
export function addModels(state, provider, base, models) {
  models.slice(0, 8).forEach(n => putModel(state, provider, provider === 'custom' ? cleanBase(base) : '', n));
  if (models.length) (state.envModels ||= {})[groupOf(provider, base)] = true;
}

/* ---------- модели ---------- */
export const modelId = (provider, base, model) => provider === 'custom' ? groupOf(provider, base) + '/' + model : provider + '/' + model;

export function setModels(state, list, now = Date.now()) {
  // list: [{provider, base?, model, name?, enabled?}]
  const next = {};
  for (const m of list) {
    const base = m.provider === 'custom' ? cleanBase(m.base) : '';
    const id = modelId(m.provider, base, m.model);
    const old = state.models[id];
    next[id] = { id, provider: m.provider, base, group: groupOf(m.provider, base), model: m.model, kind: modelKind(m.model, m.kind || old?.kind),
      name: m.name || old?.name || m.model, enabled: m.enabled !== false, fails: old?.fails || 0, checked: old?.checked || 0, lastOk: old?.lastOk || 0, ms: old?.ms || 0, note: old?.note || '' };
  }
  state.models = next;
}

export function groupUsable(state, group) {
  return Object.values(state.keys).some(k => k.group === group && (k.status === 'ok' || k.status === 'cooldown'));
}
/** Тестовые запросы получают только свои API: у известных провайдеров они зря съедали бы бесплатную квоту. */
export const probed = provider => !!PROVIDERS[provider]?.custom;
/** Картиночные модели не проверяем вообще: владелец уверен в своём генераторе, а проверка только прятала бы модель при сне хостинга. */
export const answering = m => modelKind(m.model, m.kind) === 'image' || !probed(m.provider) || m.fails < 2;
/** Модель видна пользователям: включена, у группы есть живые ключи, а свой API ещё и отвечает на проверки. */
export function visible(state, m, now = Date.now()) {
  return m.enabled && answering(m) && Object.values(state.keys).some(k => {
    if (k.group !== m.group || (k.status !== 'ok' && k.status !== 'cooldown')) return false;
    const b = k.blocks?.[m.model];
    return !b || !b.until || b.kind === 'cooldown' || b.until <= now;
  });
}

export function probeInterval(state, provider) {
  const o = state.settings.probeMinutes?.[provider];
  return (Number.isFinite(o) && o >= 1 ? o : PROVIDERS[provider]?.probe || 5) * MIN;
}
/** Запас на то, что cron приходит чуть раньше, чем прошло ровно 5 минут: иначе проверка шла бы через раз. */
const SLACK = 30e3;
/** Какие модели своих API пора проверить (самые давние первыми). Живой успешный запрос считается проверкой. */
export function dueProbes(state, now, limit = 30) {
  return Object.values(state.models)
    .filter(m => probed(m.provider) && modelKind(m.model, m.kind) !== 'image' && m.enabled && groupUsable(state, m.group) && Math.max(m.checked, m.lastOk) + probeInterval(state, m.provider) - SLACK <= now)
    .sort((a, b) => a.checked - b.checked).slice(0, limit);
}
export function applyProbe(state, id, ok, now, { ms = 0, note = '' } = {}) {
  const m = state.models[id];
  if (!m) return;
  m.checked = now; m.ms = ok ? ms : 0; m.note = ok ? '' : note;
  if (ok) { m.fails = 0; m.lastOk = now; } else m.fails = Math.max(2, m.fails + 1);   // скрыта сразу, до удачной проверки
}

/* ---------- лимиты пользователей ---------- */
export function userAllowed(buckets, token, now, perMin = 20, perDay = 1000) {
  let b = buckets.get(token);
  if (!b) { b = { m: [], day: dayKey(now), d: 0 }; buckets.set(token, b); }
  if (b.day !== dayKey(now)) { b.day = dayKey(now); b.d = 0; }
  while (b.m.length && b.m[0] < now - MIN) b.m.shift();
  if (b.m.length >= perMin) return { ok: false, retry: Math.ceil((b.m[0] + MIN - now) / 1000) };
  if (b.d >= perDay) return { ok: false, retry: Math.ceil((nextReset('x', now) - now) / 1000) };
  b.m.push(now); b.d++;
  if (buckets.size > 5000) for (const [k, v] of buckets) if (!v.m.length) buckets.delete(k);
  return { ok: true };
}

/** Состояние для экрана админа: секреты скрыты. */
export function publicState(state, now) {
  refresh(state, now);
  return {
    keys: Object.values(state.keys).map(k => ({ id: k.id, provider: k.provider, group: k.group, base: k.base, label: k.label, key: mask(k.secret),
      status: k.status, until: k.until, reason: k.reason, used: k.used, dayUsed: k.dayUsed, lastOk: k.lastOk,
      blocks: Object.entries(k.blocks || {}).filter(([, b]) => b.until > now).map(([model, b]) => ({ model, kind: b.kind, until: b.until })) })),
    models: Object.values(state.models).map(m => ({ id: m.id, provider: m.provider, base: m.base, model: m.model, name: m.name, kind: modelKind(m.model, m.kind), enabled: m.enabled,
      online: answering(m), fails: m.fails, checked: m.checked, lastOk: m.lastOk, ms: m.ms || 0, note: m.note || '', available: visible(state, m, now) })),
    settings: state.settings
  };
}
