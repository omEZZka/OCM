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
/** Провайдеры, навсегда убранные владельцем: ключи и модели не добавляются и вычищаются из пула,
 *  даже если секрет с ключами вернётся. В каталоге providers.js их тоже нет. */
export const DENIED_PROVIDERS = new Set(['groq']);
/** Хосты custom API, навсегда отключённые владельцем: Groq своим адресом и весь iishko
 *  (модели лежали под api.reformboss.com, ключ — на iishko.com и старом api.iishko.com). */
export const DENIED_HOSTS = new Set(['api.groq.com', 'api.reformboss.com', 'iishko.com', 'api.iishko.com']);
const deniedBase = base => { try { return DENIED_HOSTS.has(new URL(cleanBase(base)).hostname); } catch { return false; } };

/* ---------- ключи ---------- */
export function addKeys(state, provider, secrets, { base: rawBase = '', label = '' } = {}, now = Date.now()) {
  const base = provider === 'custom' ? cleanBase(rawBase) : '';
  if (DENIED_PROVIDERS.has(provider) || deniedBase(base)) return { added: 0, dup: 0 };   // провайдер навсегда убран владельцем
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
export const ENV_KEYS = { GEMINI_KEYS: 'gemini', NVIDIA_KEYS: 'nvidia', OPENROUTER_KEYS: 'openrouter',
  CLOUDFLARE_AI_KEYS: 'cloudflare', MISTRAL_KEYS: 'mistral', COHERE_KEYS: 'cohere', SAMBANOVA_KEYS: 'sambanova', CEREBRAS_KEYS: 'cerebras' };
/** Ключи по одному в строке (или через запятую). Свой API: строка «https://…/v1 КЛЮЧ модель1,модель2». */
export function parseEnvKeys(env) {
  const out = [];
  for (const [name, provider] of Object.entries(ENV_KEYS))
    for (const secret of String(env?.[name] || '').split(/[\s,;]+/).filter(Boolean)) out.push({ provider, base: '', secret, models: [] });
  // Несколько секретов одного формата: CUSTOM_APIS, _2 … _5 (Veida лежит в _4 — раньше он не читался и ключ пропадал из пула).
  const customSecrets = ['CUSTOM_APIS', 'CUSTOM_APIS_2', 'CUSTOM_APIS_3', 'CUSTOM_APIS_4', 'CUSTOM_APIS_5'];
  for (const line of customSecrets.map(name => String(env?.[name] || '')).join('\n').split(/\n+/)) {
    const [url, secret, models] = line.trim().split(/\s+/);
    const base = url ? cleanBase(url) : '';
    if (base && secret && !deniedBase(base)) out.push({ provider: 'custom', base, secret, models: (models || '').split(',').filter(Boolean) });
  }
  return out;
}
/** Навсегда убраны владельцем: эти три имени у любого custom-провайдера (в пуле они лежат под адресом reformboss). */
const DENIED_MODELS = new Set(['iishko-code', 'iishko-fast', 'iishko-pro']);
export const deniedModel = (provider, base, model) =>
  DENIED_PROVIDERS.has(provider) || deniedBase(base) || (provider === 'custom' && DENIED_MODELS.has(model));
/** Вычищает уже сохранённые записи денайлиста: модели и ключи убранных провайдеров; true, если что-то удалилось. */
export function purgeDenied(state) {
  let changed = false;
  const groups = new Set(DENIED_PROVIDERS);
  for (const m of Object.values(state.models || {}))
    if (deniedModel(m.provider, m.base, m.model)) {
      if (DENIED_PROVIDERS.has(m.provider) || deniedBase(m.base)) groups.add(m.group);
      delete state.models[m.id]; changed = true;
    }
  for (const k of Object.values(state.keys || {}))
    if (DENIED_PROVIDERS.has(k.provider) || deniedBase(k.base)) { groups.add(k.group); delete state.keys[k.id]; changed = true; }
  for (const g of groups) if (state.envModels?.[g]) { delete state.envModels[g]; changed = true; }
  return changed;
}
function putModel(state, provider, base, model, kind) {
  if (deniedModel(provider, base, model)) return;
  const id = modelId(provider, base, model);
  if (state.models[id]) { state.models[id].kind = modelKind(model, kind || state.models[id].kind); return; }
  state.models[id] = { id, provider, base, group: groupOf(provider, base), model, name: model, kind: modelKind(model, kind), enabled: true, fails: 0, checked: 0, lastOk: 0, ms: 0, note: '', hiddenUntil: 0, wakeDown: false, quotaUntil: 0 };
}
/** Каталог известного провайдера из кода — источник правды для его группы в пуле:
 *  актуальные модели добавляются, ушедшие из каталога вычищаются. Custom и провайдеры
 *  без каталога (список приходит от провайдера) не трогаются. true, если что-то изменилось. */
function syncCatalog(state, list) {
  let changed = false;
  for (const provider of new Set(list.map(e => e.provider))) {
    const names = PROVIDERS[provider]?.models || [];
    if (provider === 'custom' || !names.length) continue;
    const group = groupOf(provider, ''), keep = new Set(names);
    for (const m of Object.values(state.models))
      if (m.group === group && !keep.has(m.model)) { delete state.models[m.id]; changed = true; }
    for (const n of names) {
      if (!state.models[modelId(provider, '', n)]) changed = true;
      putModel(state, provider, '', n);
    }
    state.envModels ||= {};
    if (!state.envModels[group]) { state.envModels[group] = true; changed = true; }
  }
  return changed;
}
/** Приводит пул в соответствие с секретами: добавляет новые ключи, убирает удалённые из секретов. */
export function syncEnv(state, env, now = Date.now()) {
  const purged = purgeDenied(state);
  const list = parseEnvKeys(env), sig = hash(JSON.stringify(list));
  // Каталог сверяем до проверки сигнатуры: секреты могли не меняться, а каталог в коде — да,
  // иначе деплой с новым списком моделей не применится (envModels флаг этому тоже не мешает).
  const catalog = syncCatalog(state, list);
  if (state.envSig === sig || (!list.length && !state.envSig)) return purged || catalog;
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
    if (deniedModel(m.provider, base, m.model)) continue;
    const id = modelId(m.provider, base, m.model);
    const old = state.models[id];
    next[id] = { id, provider: m.provider, base, group: groupOf(m.provider, base), model: m.model, kind: modelKind(m.model, m.kind || old?.kind),
      name: m.name || old?.name || m.model, enabled: m.enabled !== false, fails: old?.fails || 0, checked: old?.checked || 0, lastOk: old?.lastOk || 0, ms: old?.ms || 0, note: old?.note || '', hiddenUntil: old?.hiddenUntil || 0, wakeDown: !!old?.wakeDown, quotaUntil: old?.quotaUntil || 0 };
  }
  state.models = next;
}

export function groupUsable(state, group) {
  return Object.values(state.keys).some(k => k.group === group && (k.status === 'ok' || k.status === 'cooldown'));
}
/** Тестовые запросы получают только свои API: у известных провайдеров они зря съедали бы бесплатную квоту. */
export const probed = provider => !!PROVIDERS[provider]?.custom;
/** Одна любая ошибка сразу прячет модель. Текстовый свой API возвращается только после успешной
 *  проверки (probe идёт по расписанию и скрытую модель проверяет). Картиночные модели probe не
 *  трогает, у известных провайдеров probe нет — им скрытие ставят на HIDE_MS, иначе вернуться
 *  было бы некому: успешный запрос сбрасывает раньше, по истечении срока модель снова в списке
 *  и следующая ошибка прячет её опять. */
export const HIDE_MS = 5 * MIN;
/** Квота генератора (ZeroGPU) без времени повтора в ошибке: прячем на 6 часов, до сброса лимита. */
export const QUOTA_HIDE_MS = 6 * HOUR;
/** «Try again in 6:26:30» из ошибки квоты HF -> миллисекунды; нет времени — null. */
export function quotaRetryMs(note) {
  const m = /try again in\s+(?:(\d+):)?(\d{1,2}):(\d{2})/i.exec(String(note || ''));
  return m ? ((+m[1] || 0) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 : null;
}
export const answering = (m, now = Date.now()) =>
  !m.wakeDown && !(m.quotaUntil > now) && !(m.hiddenUntil > now)
  && (modelKind(m.model, m.kind) === 'image' || !probed(m.provider) || !m.fails);
/** Результат живого запроса по модели: успех сбрасывает скрытие, любая ошибка (502/503/429/
 *  таймаут/404/client/transient/invalid) прячет сразу. Ротация на другой ключ следом придёт
 *  сюда с ok и вернёт модель до того, как пользователь что-то заметит. */
export function markModelResult(state, id, cls, now, note = '') {
  const m = state.models[id];
  if (!m || !cls) return false;
  if (cls.kind === 'ok') { m.lastOk = now; m.fails = 0; m.note = ''; m.hiddenUntil = 0; m.wakeDown = false; m.quotaUntil = 0; return true; }
  m.fails = (m.fails || 0) + 1;
  if (note) m.note = note;
  // Квота генератора: модель вне списка до сброса лимита — срок из «Try again in H:MM:SS»,
  // без него 6 часов. Wake-пинг /models в этот срок её не возвращает (см. applyWake),
  // возвращает истечение срока или успешная генерация.
  if (modelKind(m.model, m.kind) === 'image' && /quota/i.test(note || ''))
    m.quotaUntil = now + (quotaRetryMs(note) ?? QUOTA_HIDE_MS);
  else if (modelKind(m.model, m.kind) === 'image' || !probed(m.provider)) m.hiddenUntil = now + HIDE_MS;
  return true;
}
/** Модель видна пользователям: включена, есть ключ, который прямо сейчас может её обслужить
 *  (не на паузе лимита/квоты ни целиком, ни по этой модели), а свой API ещё и отвечает на проверки.
 *  Если лимит только на одном ключе, а другой свободен — модель остаётся в списке (ротация). */
export function visible(state, m, now = Date.now()) {
  return !deniedModel(m.provider, m.base, m.model) && m.enabled && answering(m, now) && Object.values(state.keys).some(k => {
    if (k.group !== m.group || k.status !== 'ok') return false;   // refresh() вернёт ключ в ok по истечении паузы
    const b = k.blocks?.[m.model];
    return !b || !b.until || b.until <= now;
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
    .filter(m => !deniedModel(m.provider, m.base, m.model) && probed(m.provider) && modelKind(m.model, m.kind) !== 'image' && m.enabled && groupUsable(state, m.group) && Math.max(m.checked, m.lastOk) + probeInterval(state, m.provider) - SLACK <= now)
    .sort((a, b) => a.checked - b.checked).slice(0, limit);
}
/** Картиночные свои API генерацией не проверяем (квота генератора), но раз в probeInterval
 *  пингуем GET /models: запрос будит спящий хостинг (HF Space засыпает от бездействия),
 *  квоту генерации не тратит. Один пинг на группу, даже если картиночных моделей несколько. */
export function dueWakes(state, now, limit = 10) {
  const seen = new Set(), out = [];
  for (const m of Object.values(state.models).sort((a, b) => a.checked - b.checked)) {
    if (deniedModel(m.provider, m.base, m.model) || !probed(m.provider) || modelKind(m.model, m.kind) !== 'image'
      || !m.enabled || !groupUsable(state, m.group) || seen.has(m.group)) continue;
    if (Math.max(m.checked, m.lastOk) + probeInterval(state, m.provider) - SLACK > now) continue;
    seen.add(m.group); out.push(m);
    if (out.length >= limit) break;
  }
  return out;
}
/** Пинг-пробуждение решает видимость image: неудача прячет до успешного пинга/генерации. */
export function applyWake(state, id, now, ok = true, note = '') {
  const m = state.models[id];
  if (!m) return;
  // пинг один на хостинг — результат ставим всем image-моделям группы, иначе следующая
  // модель группы тут же запросит второй пинг. Не ответил — модель сразу вне списка до
  // следующего успешного пинга или успешной генерации; ответил — возвращается сама,
  // кроме срока квоты: quotaUntil пинг не сбрасывает.
  for (const x of Object.values(state.models)) {
    if (x.group !== m.group || modelKind(x.model, x.kind) !== 'image') continue;
    x.checked = now;
    if (ok) { x.wakeDown = false; x.hiddenUntil = 0; x.fails = 0; x.lastOk = now; if (!(x.quotaUntil > now)) x.note = ''; }
    else { x.wakeDown = true; if (note) x.note = note; }
  }
}
export function applyProbe(state, id, ok, now, { ms = 0, note = '' } = {}) {
  const m = state.models[id];
  if (!m) return;
  m.checked = now; m.ms = ok ? ms : 0; m.note = ok ? '' : note;
  if (ok) { m.fails = 0; m.lastOk = now; m.hiddenUntil = 0; m.wakeDown = false; }
  else { m.fails = (m.fails || 0) + 1;   // одна ошибка — скрыта сразу, до удачной проверки
    if (modelKind(m.model, m.kind) === 'image' || !probed(m.provider)) m.hiddenUntil = now + HIDE_MS; }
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
  purgeDenied(state);
  refresh(state, now);
  return {
    keys: Object.values(state.keys).map(k => ({ id: k.id, provider: k.provider, group: k.group, base: k.base, label: k.label, key: mask(k.secret),
      status: k.status, until: k.until, reason: k.reason, used: k.used, dayUsed: k.dayUsed, lastOk: k.lastOk,
      blocks: Object.entries(k.blocks || {}).filter(([, b]) => b.until > now).map(([model, b]) => ({ model, kind: b.kind, until: b.until })) })),
    models: Object.values(state.models).map(m => ({ id: m.id, provider: m.provider, base: m.base, model: m.model, name: m.name, kind: modelKind(m.model, m.kind), enabled: m.enabled,
      online: answering(m, now), fails: m.fails, checked: m.checked, lastOk: m.lastOk, ms: m.ms || 0, note: m.note || '', available: visible(state, m, now) })),
    settings: state.settings
  };
}
