import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/pool.js';

const T0 = Date.UTC(2026, 11, 21, 10, 0, 0);
const mk = (n, provider = 'groq') => { const s = P.emptyState(); P.addKeys(s, provider, Array.from({ length: n }, (_, i) => 'key-' + provider + '-' + i), {}, T0); return s; };

test('ключи не дублируются, секреты скрыты в публичном состоянии', () => {
  const s = mk(2);
  assert.deepEqual(P.addKeys(s, 'groq', ['key-groq-0', 'new'], {}, T0), { added: 1, dup: 1 });
  const pub = JSON.stringify(P.publicState(s, T0));
  assert.ok(!pub.includes('key-groq-0'));
});

test('нагрузка делится поровну между ключами', () => {
  const s = mk(3), hits = new Map(), cnt = {};
  for (let i = 0; i < 30; i++) { const k = P.lease(s, hits, 'groq', T0 + i * 100); cnt[k.id] = (cnt[k.id] || 0) + 1; }
  assert.deepEqual(Object.values(cnt).sort(), [10, 10, 10]);
});

test('ключи разных провайдеров не смешиваются', () => {
  const s = mk(1, 'groq'); P.addKeys(s, 'mistral', ['m1'], {}, T0);
  assert.equal(P.lease(s, new Map(), 'mistral', T0).provider, 'mistral');
  assert.equal(P.lease(s, new Map(), 'cerebras', T0), null);
});

test('лимит в минуту: короткая пауза и возврат без участия админа', () => {
  const s = mk(2), hits = new Map();
  const a = P.lease(s, hits, 'groq', T0);
  const cls = P.classify({ status: 429, retryAfter: '20', body: 'Rate limit reached: requests per minute (RPM)' }, 'groq', T0);
  assert.equal(cls.kind, 'cooldown');
  P.applyResult(s, a.id, cls, T0);
  assert.equal(s.keys[a.id].status, 'cooldown');
  const b = P.lease(s, hits, 'groq', T0 + 1000);
  assert.notEqual(b.id, a.id, 'запрос уходит на другой ключ');
  const again = P.lease(s, new Map(), 'groq', T0 + 21000 + 1);
  assert.ok(again); assert.equal(s.keys[a.id].status, 'ok');
});

test('суточная квота: ключ отключается до сброса и затем включается', () => {
  const s = mk(1), a = Object.values(s.keys)[0];
  const cls = P.classify({ status: 429, body: 'Quota exceeded for metric GenerateRequestsPerDayPerProjectPerModel-FreeTier' }, 'gemini', T0);
  assert.equal(cls.kind, 'exhausted');
  assert.equal(new Date(cls.until).getUTCHours(), 8, 'Gemini сбрасывается в 08:01 UTC');
  P.applyResult(s, a.id, cls, T0);
  assert.equal(P.lease(s, new Map(), 'groq', T0 + 3600e3), null, 'до сброса ключ не выдаётся');
  assert.ok(P.lease(s, new Map(), 'groq', cls.until + 1), 'после сброса выдаётся');
});

test('Groq: время ожидания берётся из Retry-After', () => {
  const cls = P.classify({ status: 429, retryAfter: '3600', body: 'tokens per day (TPD): Limit 100000' }, 'groq', T0);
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
  assert.equal(P.classify({ status: 401, body: 'Invalid API key' }, 'groq', T0).kind, 'invalid');
  assert.equal(P.classify({ status: 400, body: 'bad param' }, 'groq', T0).kind, 'client');
  assert.equal(P.classify({ status: 402, body: '' }, 'openrouter', T0).kind, 'exhausted');
  assert.equal(P.classify({ network: true }, 'groq', T0).kind, 'transient');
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
  const s = mk(1); P.setModels(s, [{ provider: 'groq', model: 'llama' }]);
  P.applyResult(s, Object.values(s.keys)[0].id, { kind: 'exhausted', until: T0 + DAYS }, T0);
  assert.ok(!P.visible(s, s.models['groq/llama']));
});
const DAYS = 86400e3;

test('пробы: только свои API, раз в 5 минут, живой запрос засчитывается', () => {
  const s = mk(1), base = 'https://api.example.com/v1';
  P.addKeys(s, 'custom', ['c1'], { base }, T0); P.addKeys(s, 'openrouter', ['o1'], {}, T0);
  P.setModels(s, [{ provider: 'custom', base, model: 'a' }, { provider: 'openrouter', model: 'b' }, { provider: 'groq', model: 'c' }]);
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
  P.setModels(s, [{ provider: 'groq', model: 'a' }]);
  s.models['groq/a'].fails = 2;
  assert.ok(P.visible(s, s.models['groq/a'], T0));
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
  P.addKeys(s, 'groq', ['manual'], {});
  P.syncEnv(s, { GROQ_KEYS: 'from-secret' });
  assert.equal(Object.keys(s.keys).length, 2);
  P.syncEnv(s, {});
  assert.deepEqual(Object.values(s.keys).map(k => k.secret), ['manual']);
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
  assert.ok(!P.answering(um), 'answering обычная: fails>=2 прячет');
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
