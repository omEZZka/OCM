import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/pool.js';

const T0 = Date.UTC(2026, 11, 21, 10, 0, 0);
const mk = (n, provider = 'mistral') => { const s = P.emptyState(); P.addKeys(s, provider, Array.from({ length: n }, (_, i) => 'key-' + provider + '-' + i), {}, T0); return s; };

test('ключи не дублируются, секреты скрыты в публичном состоянии', () => {
  const s = mk(2);
  assert.deepEqual(P.addKeys(s, 'mistral', ['key-mistral-0', 'new'], {}, T0), { added: 1, dup: 1 });
  const pub = JSON.stringify(P.publicState(s, T0));
  assert.ok(!pub.includes('key-mistral-0'));
});

test('нагрузка делится поровну между ключами', () => {
  const s = mk(3), hits = new Map(), cnt = {};
  for (let i = 0; i < 30; i++) { const k = P.lease(s, hits, 'mistral', T0 + i * 100); cnt[k.id] = (cnt[k.id] || 0) + 1; }
  assert.deepEqual(Object.values(cnt).sort(), [10, 10, 10]);
});

test('ключи разных провайдеров не смешиваются', () => {
  const s = mk(1, 'mistral'); P.addKeys(s, 'mistral', ['m1'], {}, T0);
  assert.equal(P.lease(s, new Map(), 'mistral', T0).provider, 'mistral');
  assert.equal(P.lease(s, new Map(), 'cerebras', T0), null);
});

test('лимит в минуту: короткая пауза и возврат без участия админа', () => {
  const s = mk(2), hits = new Map();
  const a = P.lease(s, hits, 'mistral', T0);
  const cls = P.classify({ status: 429, retryAfter: '20', body: 'Rate limit reached: requests per minute (RPM)' }, 'mistral', T0);
  assert.equal(cls.kind, 'cooldown');
  P.applyResult(s, a.id, cls, T0);
  assert.equal(s.keys[a.id].status, 'cooldown');
  const b = P.lease(s, hits, 'mistral', T0 + 1000);
  assert.notEqual(b.id, a.id, 'запрос уходит на другой ключ');
  const again = P.lease(s, new Map(), 'mistral', T0 + 21000 + 1);
  assert.ok(again); assert.equal(s.keys[a.id].status, 'ok');
});

test('суточная квота: ключ отключается до сброса и затем включается', () => {
  const s = mk(1), a = Object.values(s.keys)[0];
  const cls = P.classify({ status: 429, body: 'Quota exceeded for metric GenerateRequestsPerDayPerProjectPerModel-FreeTier' }, 'gemini', T0);
  assert.equal(cls.kind, 'exhausted');
  assert.equal(new Date(cls.until).getUTCHours(), 8, 'Gemini сбрасывается в 08:01 UTC');
  P.applyResult(s, a.id, cls, T0);
  assert.equal(P.lease(s, new Map(), 'mistral', T0 + 3600e3), null, 'до сброса ключ не выдаётся');
  assert.ok(P.lease(s, new Map(), 'mistral', cls.until + 1), 'после сброса выдаётся');
});

test('Mistral: время ожидания берётся из Retry-After', () => {
  const cls = P.classify({ status: 429, retryAfter: '3600', body: 'tokens per day (TPD): Limit 100000' }, 'mistral', T0);
  assert.equal(cls.kind, 'exhausted');
  assert.equal(cls.until, T0 + 3600e3 + 5e3);
});

test('повторный лимит сразу после включения откладывает ключ дольше', () => {
  const s = mk(1), k = Object.values(s.keys)[0];
  P.applyResult(s, k.id, { kind: 'exhausted', until: T0 + 1000 }, T0);
  P.refresh(s, T0 + 2000);
  assert.equal(k.status, 'ok');
  P.applyResult(s, k.id, { kind: 'exhausted', until: T0 + 3000 }, T0 + 2500);
  assert.ok(k.until >= T0 + 2500 + 10 * P.MIN);
});

test('401 помечает ключ недействительным, 400 не трогает ключ', () => {
  assert.equal(P.classify({ status: 401, body: 'Invalid API key' }, 'mistral', T0).kind, 'invalid');
  assert.equal(P.classify({ status: 400, body: 'bad param' }, 'mistral', T0).kind, 'client');
  assert.equal(P.classify({ status: 402, body: '' }, 'openrouter', T0).kind, 'exhausted');
  assert.equal(P.classify({ network: true }, 'mistral', T0).kind, 'transient');
});

test('три сбоя сервера подряд дают короткую паузу', () => {
  const s = mk(1), k = Object.values(s.keys)[0];
  for (let i = 0; i < 3; i++) P.applyResult(s, k.id, { kind: 'transient', reason: 'http 503' }, T0);
  assert.equal(k.status, 'cooldown');
});

test('модель скрывается после первой неудачной пробы и возвращается после успеха', () => {
  const s = P.emptyState(), base = 'https://api.example.com/v1';
  P.addKeys(s, 'custom', ['c1'], { base }, T0);
  P.setModels(s, [{ provider: 'custom', base, model: 'llama' }]);
  const m = s.models[P.modelId('custom', base, 'llama')];
  assert.ok(P.visible(s, m));
  P.applyProbe(s, m.id, false, T0); assert.ok(!P.visible(s, m));
  P.applyProbe(s, m.id, true, T0 + 2); assert.ok(P.visible(s, m));
});

test('модели провайдера без живых ключей не показываются', () => {
  const s = mk(1); P.setModels(s, [{ provider: 'mistral', model: 'llama' }]);
  P.applyResult(s, Object.values(s.keys)[0].id, { kind: 'exhausted', until: T0 + DAYS }, T0);
  assert.ok(!P.visible(s, s.models['mistral/llama']));
});
const DAYS = 86400e3;

test('пробы: только свои API, раз в 5 минут, живой запрос засчитывается', () => {
  const s = mk(1), base = 'https://api.example.com/v1';
  P.addKeys(s, 'custom', ['c1'], { base }, T0); P.addKeys(s, 'openrouter', ['o1'], {}, T0);
  P.setModels(s, [{ provider: 'custom', base, model: 'a' }, { provider: 'openrouter', model: 'b' }, { provider: 'mistral', model: 'c' }]);
  const id = P.modelId('custom', base, 'a');
  assert.equal(P.dueProbes(s, T0).map(m => m.id).join(), id);
  P.applyProbe(s, id, true, T0 + 2000);
  assert.equal(P.dueProbes(s, T0 + 3 * P.MIN).length, 0);
  assert.equal(P.dueProbes(s, T0 + 5 * P.MIN).length, 1, 'следующий запуск cron не пропускается');
  s.models[id].lastOk = T0 + 5 * P.MIN;
  assert.equal(P.dueProbes(s, T0 + 6 * P.MIN).length, 0, 'живой запрос засчитан как проверка');
});

test('старая неудачная проверка не прячет модели известных провайдеров', () => {
  const s = mk(1);
  P.setModels(s, [{ provider: 'mistral', model: 'a' }]);
  s.models['mistral/a'].fails = 2;
  assert.ok(P.visible(s, s.models['mistral/a'], T0));
});

test('свои API с разными адресами — разные группы', () => {
  const s = P.emptyState();
  P.addKeys(s, 'custom', ['k'], { base: 'https://a.example/v1' }, T0);
  P.addKeys(s, 'custom', ['k'], { base: 'https://b.example/v1' }, T0);
  const [a, b] = Object.values(s.keys);
  assert.notEqual(a.group, b.group);
  assert.equal(P.lease(s, new Map(), a.group, T0).base, 'https://a.example/v1');
});

test('лимит пользователя: в минуту и в сутки', () => {
  const b = new Map();
  for (let i = 0; i < 3; i++) assert.ok(P.userAllowed(b, 'u', T0 + i, 3, 100).ok);
  assert.ok(!P.userAllowed(b, 'u', T0 + 10, 3, 100).ok);
  assert.ok(P.userAllowed(b, 'u', T0 + 61e3, 3, 100).ok);
});

test('секрет убрали: ключ из секретов удаляется, ручной остаётся', async () => {
  const P = await import('../src/pool.js');
  const s = P.emptyState();
  P.addKeys(s, 'mistral', ['manual'], {});
  P.syncEnv(s, { MISTRAL_KEYS: 'from-secret' });
  assert.equal(Object.keys(s.keys).length, 2);
  P.syncEnv(s, {});
  assert.deepEqual(Object.values(s.keys).map(k => k.secret), ['manual']);
});

test('смена каталога известного провайдера: syncEnv при неизменных секретах убирает ушедшие и добавляет новые', () => {
  const s = P.emptyState();
  const env = { MISTRAL_KEYS: 'msk-1', OPENROUTER_KEYS: 'or-1', CUSTOM_APIS: 'https://api.example.com/v1 ck custom-model' };
  P.syncEnv(s, env, T0);
  const mistral = () => Object.values(s.models).filter(m => m.group === 'mistral').map(m => m.model).sort();
  assert.deepEqual(mistral(), ['codestral-latest', 'mistral-small-latest', 'open-mistral-nemo']);
  // состояние до смены каталога: старые llama в пуле, одной новой нет, envModels уже стоит
  const put = (provider, base, model) => { const id = P.modelId(provider, base, model);
    s.models[id] = { id, provider, base, group: P.groupOf(provider, base), model, name: model, kind: 'text', enabled: true, fails: 0, checked: 0, lastOk: 0, ms: 0, note: '' }; };
  put('mistral', '', 'mistral-old-1'); put('mistral', '', 'mistral-old-2');
  put('openrouter', '', 'free/one');
  delete s.models[P.modelId('mistral', '', 'codestral-latest')];
  s.models[P.modelId('mistral', '', 'open-mistral-nemo')].enabled = false;   // выключенную админом не включаем обратно
  assert.equal(s.envModels.mistral, true);
  assert.equal(P.syncEnv(s, env, T0), true, 'каталог применился, хотя сигнатура секретов та же');
  assert.deepEqual(mistral(), ['codestral-latest', 'mistral-small-latest', 'open-mistral-nemo'], 'ушедшие вычищены, новая модель добавлена');
  assert.equal(s.models[P.modelId('mistral', '', 'open-mistral-nemo')].enabled, false);
  assert.ok(Object.values(s.models).some(m => m.model === 'custom-model'), 'custom не тронут');
  assert.ok(Object.values(s.models).some(m => m.model === 'free/one'), 'провайдер без каталога не тронут');
  assert.equal(P.syncEnv(s, env, T0), false, 'повторная синхронизация без изменений');
});

test('каталог Cloudflare: старые llama-3.3 и qwen2.5-coder вычищаются, актуальные Workers AI добавляются', () => {
  const s = P.emptyState();
  const env = { CLOUDFLARE_AI_KEYS: 'acct:tok' };
  P.syncEnv(s, env, T0);
  const put = model => { const id = P.modelId('cloudflare', '', model);
    s.models[id] = { id, provider: 'cloudflare', base: '', group: 'cloudflare', model, name: model, kind: 'text', enabled: true, fails: 0, checked: 0, lastOk: 0, ms: 0, note: '' }; };
  put('@cf/meta/llama-3.3-70b-instruct-fp8-fast'); put('@cf/qwen/qwen2.5-coder-32b-instruct'); put('@cf/nvidia/nemotron-3-120b-a12b'); // deprecated, 410
  delete s.models[P.modelId('cloudflare', '', '@cf/openai/gpt-oss-120b')];
  assert.equal(P.syncEnv(s, env, T0), true, 'каталог применился при неизменных секретах');
  assert.deepEqual(Object.values(s.models).filter(m => m.group === 'cloudflare').map(m => m.model).sort(), [
    '@cf/google/gemma-4-26b-a4b-it', '@cf/meta/llama-4-scout-17b-16e-instruct',
    '@cf/openai/gpt-oss-120b', '@cf/qwen/qwen3.8-27b', '@cf/zai-org/glm-4.7-flash']);
});

test('cleanBase: без https и с хвостами эндпоинтов', async () => {
  const { cleanBase, parseModelList } = await import('../src/providers.js');
  assert.equal(cleanBase('api.example.com/v1'), 'https://api.example.com/v1');
  assert.equal(cleanBase('https://api.example.com/v1/models'), 'https://api.example.com/v1');
  assert.equal(cleanBase('https://api.example.com/v1/chat/completions'), 'https://api.example.com/v1');
  assert.equal(cleanBase('https://api.example.com/v1/images/generations/'), 'https://api.example.com/v1');
  assert.equal(cleanBase('http://api.example.com/v1'), '');
  assert.deepEqual(parseModelList('custom', { data: [{ id: 'nsfw-high' }, { id: 'text-embedding-3' }] }), ['nsfw-high']);
});

test('kind=image: setModels, publicState и новые модели из секрета для известного адреса', () => {
  const s = P.emptyState();
  P.syncEnv(s, { CUSTOM_APIS: 'https://img.example.com/v1 k1 chat-model' }, T0);
  assert.equal(Object.values(s.models)[0].kind, 'text');
  P.syncEnv(s, { CUSTOM_APIS: 'https://img.example.com/v1 k1 chat-model,nsfw-high,nsfw-low' }, T0);
  const kinds = Object.fromEntries(Object.values(s.models).map(m => [m.model, m.kind]));
  assert.deepEqual(kinds, { 'chat-model': 'text', 'nsfw-high': 'image', 'nsfw-low': 'image' });
  P.setModels(s, [{ provider: 'custom', base: 'img.example.com/v1/models', model: 'paint-x', kind: 'image' }], T0);
  assert.equal(P.publicState(s, T0).models[0].kind, 'image');
  assert.equal(P.publicState(s, T0).models[0].base, 'https://img.example.com/v1');
});

test('UTIM: проверяется как обычный custom, молчащая модель прячется после неудачной проверки', () => {
  const s = P.emptyState(), utim = 'https://api.utim.dev/v1', other = 'https://api.example.com/v1';
  P.addKeys(s, 'custom', ['u1'], { base: utim }, T0);
  P.addKeys(s, 'custom', ['c1'], { base: other }, T0);
  P.setModels(s, [{ provider: 'custom', base: utim, model: 'utim/glm-5.3-flash-free' }, { provider: 'custom', base: other, model: 'a' }]);
  const um = s.models[P.modelId('custom', utim, 'utim/glm-5.3-flash-free')];
  assert.deepEqual(P.dueProbes(s, T0 + 60 * P.MIN).map(m => m.model).sort(), ['a', 'utim/glm-5.3-flash-free'], 'UTIM попадает в dueProbes как остальные custom');
  assert.ok(P.visible(s, um, T0), 'до проверки модель видна');
  P.applyProbe(s, um.id, false, T0 + 60 * P.MIN, { note: 'timeout' });   // молчит дольше лимита проверки
  assert.ok(!P.answering(um), 'одна ошибка прячет сразу');
  assert.ok(!P.visible(s, um, T0 + 60 * P.MIN), 'молчащая UTIM-модель скрыта из списка');
  P.applyProbe(s, um.id, true, T0 + 65 * P.MIN, { ms: 900 });
  assert.ok(P.visible(s, um, T0 + 65 * P.MIN), 'ответила на следующей проверке — снова видна');
});

test('UTIM: ошибка квоты выключает весь ключ ровно на 24 часа, потом сам возвращается', () => {
  const s = P.emptyState(), utim = 'https://api.utim.dev/v1';
  P.addKeys(s, 'custom', ['u1'], { base: utim }, T0);
  P.setModels(s, [{ provider: 'custom', base: utim, model: 'utim/glm-5.3-flash-free' }, { provider: 'custom', base: utim, model: 'utim/gpt-6-luna-free' }]);
  const k = Object.values(s.keys)[0];
  for (const r of [
    { status: 402, body: 'Payment required' },
    { status: 429, body: 'Insufficient balance: top up your account' },
    { status: 403, body: 'Monthly credits exhausted' },
    { status: 429, body: 'Rate limit exceeded: insufficient credits' },
  ]) {
    const cls = P.classify(r, 'custom', T0, utim);
    assert.equal(cls.kind, 'exhausted', JSON.stringify(r));
    assert.equal(cls.scope, undefined, 'не по модели, а ключ целиком');
    assert.equal(cls.until, T0 + P.DAY, 'ровно 24 часа с ошибки');
  }
  const cls = P.classify({ status: 429, body: 'Insufficient balance' }, 'custom', T0, utim);
  P.applyResult(s, k.id, cls, T0, 'utim/glm-5.3-flash-free');
  assert.equal(k.status, 'exhausted');
  for (const m of Object.values(s.models)) assert.ok(!P.visible(s, m, T0 + P.HOUR), 'все модели ключа скрыты');
  assert.equal(P.lease(s, new Map(), k.group, T0 + 23 * P.HOUR, [], 'utim/gpt-6-luna-free'), null);
  assert.ok(P.lease(s, new Map(), k.group, T0 + P.DAY + 1, [], 'utim/gpt-6-luna-free'), 'через 24 часа ключ снова выдаётся');
  assert.equal(k.status, 'ok');
});

test('UTIM: обычный rate limit без квоты не вырубает ключ на сутки', () => {
  const utim = 'https://api.utim.dev/v1';
  for (const r of [
    { status: 429, body: 'Rate limit reached: requests per minute (RPM)' },
    { status: 429, body: 'Too many requests' },
  ]) {
    const cls = P.classify(r, 'custom', T0, utim);
    assert.equal(cls.kind, 'cooldown', JSON.stringify(r));
    assert.ok(cls.until <= T0 + 15 * P.MIN);
  }
});

test('квота другого custom API: поведение как раньше, не 24 часа UTIM', () => {
  const cls = P.classify({ status: 429, body: 'Insufficient balance: top up your account' }, 'custom', T0, 'https://api.example.com/v1');
  assert.notEqual(cls.until, T0 + P.DAY);
  const cls2 = P.classify({ status: 402, body: '' }, 'custom', T0, 'https://api.example.com/v1');
  assert.equal(cls2.kind, 'exhausted');
  assert.notEqual(cls2.until, T0 + P.DAY, '402 у другого custom — до сброса провайдера, как раньше');
});

test('денайлист iishko: три модели навсегда убраны у любого custom, сам iishko отключён целиком', () => {
  const s = P.emptyState(), base = 'https://iishko.com/v1', other = 'https://api.example.com/v1';
  const env = { CUSTOM_APIS: `${base} k1 iishko-auto,iishko-code,iishko-fast,iishko-pro,gpt-5.4-mini\n${other} k2 iishko-code,iishko-fast,iishko-pro` };
  P.syncEnv(s, env, T0);
  const names = b => Object.values(s.models).filter(m => m.base === b).map(m => m.model).sort();
  assert.deepEqual(names(base), [], 'iishko отключён целиком: из секрета не добавилась ни одна модель');
  assert.deepEqual(names(other), [], 'те же имена у другого custom тоже убраны: в пуле они под reformboss');
  // уже сохранённые записи вычищаются при синхронизации даже без изменения секретов
  for (const n of ['iishko-code', 'iishko-fast', 'iishko-pro']) {
    const id = P.modelId('custom', base, n);
    s.models[id] = { id, provider: 'custom', base, group: P.groupOf('custom', base), model: n, name: n, kind: 'text', enabled: true, fails: 0, checked: 0, lastOk: 0, ms: 0, note: '' };
    assert.ok(!P.visible(s, s.models[id], T0), n + ' не видна и в чат не попадёт');
  }
  assert.equal(P.syncEnv(s, env, T0), true, 'syncEnv сообщил об изменении при неизменном секрете');
  assert.deepEqual(names(base), []);
  assert.ok(!P.publicState(s, T0).models.some(m => m.base === base && ['iishko-code', 'iishko-fast', 'iishko-pro'].includes(m.model)));
  P.setModels(s, [{ provider: 'custom', base, model: 'iishko-pro' }, { provider: 'custom', base, model: 'iishko-auto' }], T0);
  assert.deepEqual(names(base), [], 'setModels отключённый iishko не возвращает');
  P.addModels(s, 'custom', base, ['iishko-fast', 'iishko-auto']);
  assert.deepEqual(names(base), [], 'addModels отключённый iishko не возвращает');
});

test('Groq навсегда убран: секрет, ручные ключи и модели не попадают в пул, старые записи вычищаются', () => {
  const s = P.emptyState();
  // состояние до удаления: ключи и модели Groq уже в пуле, плюс Groq как custom-адрес
  const putKey = (provider, base, secret) => { const id = provider.slice(0, 3) + '_old' + secret;
    s.keys[id] = { id, provider, group: P.groupOf(provider, base), base, secret, label: '', status: 'ok', until: 0, reason: '', used: 0, dayUsed: 0, day: '', fails: 0, strikes: 0, lastLease: 0, lastOk: 0, reenabledAt: 0, added: T0, env: true }; };
  const putModel = (provider, base, model) => { const id = P.modelId(provider, base, model);
    s.models[id] = { id, provider, base, group: P.groupOf(provider, base), model, name: model, kind: 'text', enabled: true, fails: 0, checked: 0, lastOk: 0, ms: 0, note: '' }; };
  putKey('groq', '', 'gsk-old'); putModel('groq', '', 'openai/gpt-oss-120b');
  putKey('custom', 'https://api.groq.com/openai/v1', 'gsk-custom'); putModel('custom', 'https://api.groq.com/openai/v1', 'llama');
  s.envModels = { groq: true };
  assert.ok(!P.visible(s, s.models['groq/openai/gpt-oss-120b'], T0), 'Groq не видна пользователям даже до чистки');
  // секрет GROQ_KEYS вернулся и Groq прописан своим API — в пул всё равно не попадает
  const env = { GROQ_KEYS: 'gsk-1\ngsk-2', CUSTOM_APIS: 'https://api.groq.com/openai/v1 gsk-3 llama', MISTRAL_KEYS: 'msk-1' };
  P.syncEnv(s, env, T0);
  assert.ok(!Object.values(s.keys).some(k => k.provider === 'groq' || k.base.includes('api.groq.com')), 'ключи Groq вычищены и не добавились');
  assert.ok(!Object.values(s.models).some(m => m.provider === 'groq' || m.base.includes('api.groq.com')), 'модели Groq вычищены и не добавились');
  assert.ok(!P.publicState(s, T0).models.some(m => m.provider === 'groq'), 'в публичном состоянии Groq нет');
  assert.ok(Object.values(s.models).some(m => m.provider === 'mistral'), 'остальные провайдеры не тронуты');
  // ручное добавление тоже закрыто
  assert.deepEqual(P.addKeys(s, 'groq', ['gsk-manual'], {}, T0), { added: 0, dup: 0 });
  assert.deepEqual(P.addKeys(s, 'custom', ['gsk-manual'], { base: 'https://api.groq.com/openai/v1' }, T0), { added: 0, dup: 0 });
  P.setModels(s, [{ provider: 'groq', model: 'llama' }, { provider: 'mistral', model: 'mistral-small-latest' }], T0);
  assert.deepEqual(Object.values(s.models).map(m => m.id), ['mistral/mistral-small-latest'], 'setModels Groq не возвращает');
  P.addModels(s, 'groq', '', ['llama']);
  assert.ok(!Object.values(s.models).some(m => m.provider === 'groq'), 'addModels Groq не возвращает');
});

test('iishko отключён целиком: reformboss и iishko.com вычищаются, секрет не возвращает, остальные целы', () => {
  const s = P.emptyState();
  const putKey = (provider, base, secret) => { const id = provider.slice(0, 3) + '_old' + secret;
    s.keys[id] = { id, provider, group: P.groupOf(provider, base), base, secret, label: '', status: 'ok', until: 0, reason: '', used: 0, dayUsed: 0, day: '', fails: 0, strikes: 0, lastLease: 0, lastOk: 0, reenabledAt: 0, added: T0, env: true }; };
  const putModel = (provider, base, model, kind = 'text') => { const id = P.modelId(provider, base, model);
    s.models[id] = { id, provider, base, group: P.groupOf(provider, base), model, name: model, kind, enabled: true, fails: 0, checked: 0, lastOk: 0, ms: 0, note: '', hiddenUntil: 0 }; };
  // состояние до отключения: модели под reformboss, ключ на iishko.com, старый api.iishko.com
  putKey('custom', 'https://api.reformboss.com/v1', 'rb-old');
  for (const n of ['iishko-auto', 'gpt-5.4-mini', 'claude-haiku-5-5']) putModel('custom', 'https://api.reformboss.com/v1', n);
  putKey('custom', 'https://iishko.com/v1', 'ii-old'); putModel('custom', 'https://iishko.com/v1', 'iishko-auto');
  putKey('custom', 'https://api.iishko.com/v1', 'ii-old2'); putModel('custom', 'https://api.iishko.com/v1', 'gpt-5.4-mini');
  // остальные провайдеры, которых трогать нельзя
  putKey('cloudflare', '', 'cf-old'); putModel('cloudflare', '', '@cf/openai/gpt-oss-120b');
  putKey('custom', 'https://max-hohlorez-333-hassaku-api.hf.space/v1', 'hs-old');
  putModel('custom', 'https://max-hohlorez-333-hassaku-api.hf.space/v1', 'liry-photo', 'image');
  putKey('custom', 'https://api.utim.dev/v1', 'ut-old'); putModel('custom', 'https://api.utim.dev/v1', 'utim/glm-5.4-free');
  putKey('custom', 'https://veida.ai/api/v1', 'vd-old'); putModel('custom', 'https://veida.ai/api/v1', 'veida-image-v1', 'image');
  s.envModels = { [P.groupOf('custom', 'https://api.reformboss.com/v1')]: true, [P.groupOf('custom', 'https://iishko.com/v1')]: true };
  const gone = s.models[P.modelId('custom', 'https://api.reformboss.com/v1', 'iishko-auto')];
  assert.ok(!P.visible(s, gone, T0), 'iishko не видна пользователям даже до чистки');
  assert.ok(!P.dueProbes(s, T0).some(m => /reformboss|iishko/.test(m.base)), 'iishko не попадает в проверки');
  // секреты с обоими адресами вернулись — в пул всё равно не попадают
  const env = { CUSTOM_APIS: 'https://api.reformboss.com/v1 rb-1 iishko-auto,gpt-5.4-mini,claude-haiku-5-5\nhttps://iishko.com/v1 ii-1 iishko-auto\nhttps://api.iishko.com/v1 ii-2 gpt-5.4-mini',
    CUSTOM_APIS_2: 'https://max-hohlorez-333-hassaku-api.hf.space/v1 hs-1 liry-photo',
    CUSTOM_APIS_3: 'https://api.utim.dev/v1 ut-1 utim/glm-5.4-free' };
  P.syncEnv(s, env, T0);
  assert.ok(!Object.values(s.keys).some(k => /reformboss|iishko/.test(k.base)), 'ключи iishko вычищены и не добавились');
  assert.ok(!Object.values(s.models).some(m => /reformboss|iishko/.test(m.base)), 'модели iishko вычищены и не добавились');
  assert.ok(!P.publicState(s, T0).models.some(m => /reformboss|iishko/.test(m.base)), 'в публичном состоянии iishko нет');
  assert.ok(!s.envModels[P.groupOf('custom', 'https://api.reformboss.com/v1')], 'флаг группы reformboss вычищен');
  for (const id of ['cloudflare/@cf/openai/gpt-oss-120b',
    P.modelId('custom', 'https://max-hohlorez-333-hassaku-api.hf.space/v1', 'liry-photo'),
    P.modelId('custom', 'https://api.utim.dev/v1', 'utim/glm-5.4-free'),
    P.modelId('custom', 'https://veida.ai/api/v1', 'veida-image-v1')])
    assert.ok(s.models[id], id + ' не тронута');
  // ручное добавление тоже закрыто
  assert.deepEqual(P.addKeys(s, 'custom', ['rb-manual'], { base: 'https://api.reformboss.com/v1' }, T0), { added: 0, dup: 0 });
  assert.deepEqual(P.addKeys(s, 'custom', ['ii-manual'], { base: 'https://iishko.com/v1' }, T0), { added: 0, dup: 0 });
  P.addModels(s, 'custom', 'https://api.reformboss.com/v1', ['iishko-auto']);
  P.setModels(s, [{ provider: 'custom', base: 'https://iishko.com/v1', model: 'iishko-auto' },
    { provider: 'custom', base: 'https://api.utim.dev/v1', model: 'utim/glm-5.4-free' }], T0);
  assert.ok(!Object.values(s.models).some(m => /reformboss|iishko/.test(m.base)), 'addModels/setModels iishko не возвращают');
});

test('CUSTOM_APIS_4 и _5 читаются: Veida из четвёртого секрета попадает в пул с ключом', () => {
  const s = P.emptyState();
  const env = { CUSTOM_APIS_4: 'https://veida.ai/api/v1 vd-1 veida-image-v1',
    CUSTOM_APIS_5: 'https://api.example.com/v1 ex-1 tiny-model' };
  assert.deepEqual(P.parseEnvKeys(env).map(e => e.base).sort(), ['https://api.example.com/v1', 'https://veida.ai/api/v1']);
  P.syncEnv(s, env, T0);
  const veida = Object.values(s.models).find(m => m.model === 'veida-image-v1');
  assert.ok(veida, 'модель Veida в пуле');
  assert.ok(Object.values(s.keys).some(k => k.group === veida.group), 'ключ Veida в пуле — модель не осиротевшая');
  assert.equal(P.visible(s, veida, T0), true, 'Veida видна в списке');
});

test('dueWakes: неудачный пинг прячет image до успешного, квота — до сброса лимита', () => {
  const s = P.emptyState();
  P.syncEnv(s, { CUSTOM_APIS_2: 'https://max-hohlorez-333-hassaku-api.hf.space/v1 hs-1 liry-photo,paint-x' }, T0);
  for (const m of Object.values(s.models)) m.kind = 'image';
  assert.equal(P.dueProbes(s, T0).length, 0, 'генерацией image не проверяем');
  const wakes = P.dueWakes(s, T0);
  assert.equal(wakes.length, 1, 'один wake-пинг на группу из двух image-моделей');
  P.applyWake(s, wakes[0].id, T0, false, 'пинг /models: нет связи');
  assert.equal(P.visible(s, wakes[0], T0), false, 'не ответил на пинг — сразу вне списка');
  assert.equal(P.dueWakes(s, T0 + 3 * P.MIN).length, 0, 'раньше интервала не пингуем');
  assert.equal(P.visible(s, wakes[0], T0 + 3 * P.MIN), false, 'сама по времени не возвращается');
  const again = P.dueWakes(s, T0 + 5 * P.MIN);
  assert.equal(again.length, 1, 'через интервал пингуем снова, скрытую тоже');
  P.applyWake(s, again[0].id, T0 + 5 * P.MIN, true);
  assert.equal(P.visible(s, wakes[0], T0 + 5 * P.MIN), true, 'успешный пинг вернул модель сам');
  // квота ZeroGPU с временем повтора: скрыта на этот срок, пинг не возвращает
  P.markModelResult(s, wakes[0].id, { kind: 'transient' }, T0,
    'HTTP 500: ZeroGPUQuotaExceeded: exceeded your free ZeroGPU quota. Try again in 6:26:30');
  assert.equal(wakes[0].quotaUntil, T0 + (6 * 3600 + 26 * 60 + 30) * 1000);
  assert.equal(P.visible(s, wakes[0], T0 + P.HIDE_MS + 1), false, 'не 5 минут, а до сброса лимита');
  P.applyWake(s, wakes[0].id, T0 + 10 * P.MIN, true);
  assert.equal(P.visible(s, wakes[0], T0 + 10 * P.MIN), false, 'успешный пинг в срок квоты не возвращает');
  assert.equal(P.visible(s, wakes[0], wakes[0].quotaUntil + 1), true, 'срок истёк — снова в списке');
  // квота без времени повтора — 6 часов; успешная генерация возвращает раньше
  P.markModelResult(s, wakes[0].id, { kind: 'transient' }, T0, 'HTTP 503: ZeroGPU quota exceeded');
  assert.equal(wakes[0].quotaUntil, T0 + 6 * P.HOUR);
  P.markModelResult(s, wakes[0].id, { kind: 'ok' }, T0 + P.MIN);
  assert.equal(P.visible(s, wakes[0], T0 + P.MIN), true, 'успешная генерация вернула модель');
});
