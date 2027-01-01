import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { Pool, News } from '../src/worker.js';

function makeEnv() {
  const mem = () => { const m = new Map(); return { get: async k => m.get(k), put: async (k, v) => void m.set(k, structuredClone(v)), delete: async k => void m.delete(k),
    list: async ({ prefix }) => new Map([...m].filter(([k]) => k.startsWith(prefix))) }; };
  const env = { ADMIN_TOKEN: 'admin-secret-token-123456' };
  const ns = (Cls) => { let inst; const storage = mem(); return { idFromName: n => n, get: () => ({ fetch: (url, init) => {
    inst ||= new Cls({ storage, blockConcurrencyWhile: f => f() }, env); return inst.fetch(new Request(url, init)); } }) }; };
  env.POOL = ns(Pool); env.NEWS = ns(News);
  return env;
}
const USER = 'u_abcdefghijklmnopqrstuvwx';
const req = (env, path, { method = 'GET', token = env.ADMIN_TOKEN, body } = {}) =>
  worker.fetch(new Request('https://hub.test' + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }), env);
const ok = (j = {}) => Response.json({ choices: [{ message: { content: 'OK' } }], ...j });

test('доступ: без токена нельзя, пользователь не видит админку', async () => {
  const env = makeEnv();
  assert.equal((await req(env, '/v1/models', { token: '' })).status, 401);
  assert.equal((await req(env, '/admin/state', { token: USER })).status, 403);
  assert.equal((await req(env, '/admin/state')).status, 200);
});

test('ротация: ключ с суточным лимитом отключается, запрос уходит на другой', async t => {
  const env = makeEnv(), calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const k = init.headers.Authorization.slice(7); calls.push(k);
    if (k === 'key-A') return new Response('{"error":{"message":"Rate limit on tokens per day (TPD) reached"}}', { status: 429, headers: { 'retry-after': '7200' } });
    return ok();
  });
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'mistral', keys: 'key-A\nkey-B' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'mistral', model: 'llama', name: 'Llama' }] } });
  const list = await (await req(env, '/v1/models', { token: USER })).json();
  assert.deepEqual(list.data.map(m => m.id), ['mistral/llama']);
  for (let i = 0; i < 4; i++) {
    const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'mistral/llama', messages: [{ role: 'user', content: 'hi' }] } });
    assert.equal(r.status, 200, 'пользователь не видит ошибку лимита');
  }
  const st = await (await req(env, '/admin/state')).json();
  const a = st.keys.flatMap(k => k.blocks).find(b => b.kind === 'exhausted');
  assert.ok(a && a.until > Date.now() + 7000e3);
  assert.equal(calls.filter(k => k === 'key-A').length <= 1, true, 'ключ с лимитом больше не дёргают');
  assert.ok(!JSON.stringify(st).includes('key-B'), 'ключи не раскрываются');
});

test('если все ключи провайдера исчерпаны, модели скрываются', async t => {
  const env = makeEnv();
  t.mock.method(globalThis, 'fetch', async () => new Response('daily quota', { status: 429 }));
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'mistral', keys: 'only' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'mistral', model: 'llama' }] } });
  const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'mistral/llama', messages: [] } });
  assert.equal(r.status, 403, 'суточную квоту приложение не повторяет по кругу');
  assert.match((await r.json()).message, /Квота этой модели исчерпана/);
  assert.deepEqual((await (await req(env, '/v1/models', { token: USER })).json()).data, []);
});

const BASE = 'https://api.example.com/v1';
const addCustom = async (env, model, keys = 'k1') => {
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'custom', base: BASE, keys } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'custom', base: BASE, model }] } });
};
const count = async env => (await (await req(env, '/v1/models', { token: USER })).json()).data.length;

test('свой API: без ответа скрывается сразу, причина видна админу, потом возвращается', async t => {
  const env = makeEnv(); let healthy = false;
  t.mock.method(globalThis, 'fetch', async () => healthy ? ok() : new Response('{"error":{"message":"model overloaded"}}', { status: 500 }));
  await addCustom(env, 'small', 'k1,k2');
  assert.equal(await count(env), 1);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(await count(env), 0, 'после неудачной проверки модель скрыта');
  assert.match((await (await req(env, '/admin/state')).json()).models[0].note, /HTTP 500: model overloaded/);
  healthy = true;
  t.mock.timers.tick(5 * 60e3);
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(await count(env), 1, 'после ответа модель снова видна');
  assert.equal((await (await req(env, '/admin/state')).json()).models[0].note, '');
});

test('известные провайдеры не получают тестовых запросов', async t => {
  const env = makeEnv(); let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return ok(); });
  for (const provider of ['openrouter', 'cerebras', 'mistral']) await req(env, '/admin/keys', { method: 'POST', body: { provider, keys: 'k-' + provider } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: ['openrouter', 'cerebras', 'mistral'].map(provider => ({ provider, model: 'm' })) } });
  const r = await (await req(env, '/admin/probe', { method: 'POST' })).json();
  await worker.scheduled({}, env, { waitUntil: p => p });
  assert.deepEqual([r.due, calls], [0, 0]);
  assert.equal(await count(env), 3);
});

test('проверка: молчит дольше 10 секунд — скрыта', async t => {
  const env = makeEnv();
  t.mock.method(globalThis, 'fetch', async (url, init) => new Promise((res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))));
  await addCustom(env, 'slow');
  const t0 = Date.now();
  await req(env, '/admin/probe', { method: 'POST' });
  const took = Date.now() - t0;
  assert.ok(took >= 9500 && took < 13000, 'ждали ' + took);
  assert.equal(await count(env), 0);
  assert.equal((await (await req(env, '/admin/state')).json()).models[0].note, 'не ответила за 10 секунд');
});

test('лента: читать может любой, писать только админ', async () => {
  const env = makeEnv();
  const post = { title: 'Привет', text: 'Первый пост', author: { name: 'Liry' } };
  assert.equal((await req(env, '/news/p1', { method: 'PUT', token: USER, body: post })).status, 403);
  assert.equal((await req(env, '/news/p1', { method: 'PUT', body: post })).status, 200);
  const list = await (await req(env, '/news', { token: '' })).json();
  assert.equal(list.length, 1); assert.equal(list[0].title, 'Привет');
  assert.equal((await req(env, '/news/p1', { method: 'DELETE', token: USER })).status, 403);
  assert.equal((await req(env, '/news/p1', { method: 'DELETE' })).status, 200);
  assert.deepEqual(await (await req(env, '/news', { token: '' })).json(), []);
});

test('прозвон своего API и защита от http-адресов', async t => {
  const env = makeEnv();
  t.mock.method(globalThis, 'fetch', async (url) => { assert.equal(url, 'https://api.example.com/v1/models'); return Response.json({ data: [{ id: 'm1' }, { id: 'text-embedding-3' }, { id: 'm2' }] }); });
  const good = await (await req(env, '/admin/ping', { method: 'POST', body: { base: 'https://api.example.com/v1/', key: 'abc' } })).json();
  assert.equal(good.ok, true); assert.deepEqual(good.models, ['m1', 'm2']);
  assert.equal((await req(env, '/admin/ping', { method: 'POST', body: { base: 'http://api.example.com/v1', key: 'abc' } })).status, 400);
  assert.equal((await req(env, '/admin/ping', { method: 'POST', body: { base: 'https://localhost/v1', key: 'abc' } })).status, 400);
});

test('лимит пользователя в минуту', async t => {
  const env = makeEnv(); env.USER_PER_MIN = '2';
  t.mock.method(globalThis, 'fetch', async () => ok());
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'mistral', keys: 'k' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'mistral', model: 'l' }] } });
  const go = () => req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'mistral/l', messages: [] } }).then(r => r.status);
  assert.deepEqual([await go(), await go(), await go()], [200, 200, 429]);
});

test('ключи из секретов: сами попадают в пул, модели появляются без админки', async t => {
  const env = makeEnv();
  env.MISTRAL_KEYS = 'msk-1\nmsk-2';
  env.GROQ_KEYS = 'gsk-1\ngsk-2';   // секрет Groq вернулся — провайдер всё равно навсегда убран
  env.OPENROUTER_KEYS = 'or-1';
  env.CUSTOM_APIS = 'https://api.example.com/v1 my-key tiny-model';
  t.mock.method(globalThis, 'fetch', async url => String(url).endsWith('/models')
    ? Response.json({ data: [{ id: 'free/one', pricing: { prompt: '0', completion: '0' } }, { id: 'paid/two', pricing: { prompt: '1', completion: '1' } }] })
    : ok());
  await req(env, '/admin/probe', { method: 'POST', body: {} });
  const ids = (await (await req(env, '/v1/models', { token: USER })).json()).data.map(m => m.id);
  assert.ok(ids.includes('mistral/mistral-small-latest') && ids.includes('mistral/codestral-latest'), 'каталог Mistral');
  assert.ok(!ids.some(i => i.startsWith('groq/')), 'Groq в списке нет, даже с секретом GROQ_KEYS');
  assert.ok(ids.includes('openrouter/free/one') && !ids.includes('openrouter/paid/two'), 'берутся только бесплатные');
  assert.ok(ids.some(i => i.endsWith('/tiny-model')), 'свой API');
  const st = await (await req(env, '/admin/state')).json();
  assert.equal(st.keys.length, 4);
  assert.ok(!('groq' in st.providers), 'Groq нет в каталоге провайдеров');
  assert.ok(!JSON.stringify(st).includes('msk-1') && !JSON.stringify(st).includes('my-key'), 'ключи не раскрываются');
});

test('лимит или запрет одной модели не выключает остальные модели того же ключа', async t => {
  const env = makeEnv();
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const { model } = JSON.parse(init.body);
    if (model === 'big') return new Response('{"error":{"message":"Your key does not have access to model big"}}', { status: 403 });
    if (model === 'mid') return new Response('{"error":{"message":"Rate limit reached: requests per minute"}}', { status: 429, headers: { 'retry-after': '40' } });
    return ok();
  });
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'mistral', keys: 'one' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: ['big', 'mid', 'small'].map(model => ({ provider: 'mistral', model })) } });
  const go = m => req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'mistral/' + m, messages: [] } });
  const big = await go('big');
  assert.equal(big.status, 403);
  assert.match((await big.json()).error.message, /не принял ключ для этой модели.*does not have access/);
  const mid = await go('mid');
  assert.equal(mid.status, 429);
  assert.ok(Number(mid.headers.get('retry-after')) > 30);
  assert.equal((await go('small')).status, 200, 'остальные модели работают');
  assert.equal((await (await req(env, '/admin/state')).json()).keys[0].status, 'ok');
});

test('причина отказа не раскрывает ключи', async t => {
  const env = makeEnv();
  t.mock.method(globalThis, 'fetch', async () => new Response('{"error":{"message":"Incorrect API key provided: sk-abcdefghijklmnop123456"}}', { status: 401 }));
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'mistral', keys: 'sk-abcdefghijklmnop123456' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'mistral', model: 'm' }] } });
  const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'mistral/m', messages: [] } });
  const text = await r.text();
  assert.equal(r.status, 403);
  assert.ok(!text.includes('abcdefghijklmnop'), text);
});

test('картиночная модель: только wake-пинг /models без генерации, proxy /images/generations, kind в списке', async t => {
  const env = makeEnv(), calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(url);
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'nsfw-high' }, { id: 'nsfw-low' }] });
    if (url.endsWith('/images/generations')) {
      const b = JSON.parse(init.body);
      assert.equal(b.model, 'nsfw-low'); assert.equal(b.size, '384x512');
      return Response.json({ data: [{ b64_json: 'aGVsbG8=' }] });
    }
    return new Response('chat must not be called for image models', { status: 500 });
  });
  // адрес без https и с хвостом /models нормализуется
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'custom', base: 'img.example.com/v1/models', keys: 'img-key' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [
    { provider: 'custom', base: 'https://img.example.com/v1', model: 'nsfw-high' },
    { provider: 'custom', base: 'https://img.example.com/v1', model: 'nsfw-low', kind: 'image' }] } });
  const list = await (await req(env, '/v1/models', { token: USER })).json();
  assert.deepEqual(list.data.map(m => m.kind), ['image', 'image']);
  const probe = await (await req(env, '/admin/probe', { method: 'POST' })).json();
  assert.equal(probe.checked, 0, 'генерацией картиночные модели не проверяются');
  assert.equal(probe.wakes, 1, 'один wake-пинг на группу');
  assert.deepEqual(calls, ['https://img.example.com/v1/models'], 'пинг — только GET /models, квоту генерации не тратит');
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(calls.length, 1, 'раньше интервала повторно не пингуем');
  assert.equal(await count(env), 2, 'модели видны');
  const id = list.data.find(m => m.id.endsWith('nsfw-low')).id;
  const r = await req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'cat' } });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).data[0].b64_json, 'aGVsbG8=');
  const chatR = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: id, messages: [] } });
  assert.equal(chatR.status, 400, 'chat для картиночной модели отклоняется честно');
});

test('картиночная модель прячется от неудачного wake-пинга до успешного', async t => {
  const env = makeEnv(); const calls = []; let alive = false;
  t.mock.method(globalThis, 'fetch', async (url) => { calls.push(url);
    return alive ? Response.json({ data: [{ id: 'liry-photo' }] }) : new Response('not found', { status: 404 }); });
  await addCustom(env, 'liry-photo');
  const probe = await (await req(env, '/admin/probe', { method: 'POST' })).json();
  assert.equal(probe.checked, 0, 'probe генерацией нет');
  assert.equal(probe.wakes, 1);
  assert.deepEqual(calls, [BASE + '/models'], 'только лёгкий пинг /models, без генерации');
  assert.equal(await count(env), 0, 'не ответила на пинг — сразу вне списка');
  const st = await (await req(env, '/admin/state')).json();
  assert.equal(st.models[0].kind, 'image');
  assert.equal(st.models[0].available, false);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  t.mock.timers.tick(5 * 60e3 + 1e3);
  assert.equal(await count(env), 0, 'сама по истечении 5 минут не возвращается');
  alive = true;
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(await count(env), 1, 'успешный пинг вернул модель сам');
});

test('discover/ping своим API: сохранённый ключ, пустой список не маскируется', async t => {
  const env = makeEnv();
  t.mock.method(globalThis, 'fetch', async () => new Response('not found', { status: 404 }));
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'custom', base: BASE, keys: 'saved' } });
  const d = await (await req(env, '/admin/discover', { method: 'POST', body: { provider: 'custom', base: '' } })).json();
  assert.equal(d.base, BASE); assert.deepEqual(d.models, []); assert.match(d.message, /вручную/);
  const p = await (await req(env, '/admin/ping', { method: 'POST', body: { base: '', key: '' } })).json();
  assert.equal(p.base, BASE); assert.equal(p.status, 404);
});

test('edit: фото пробрасываются в upstream, http-URL и третье фото отклоняются', async t => {
  const env = makeEnv(); const bodies = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/images/generations')) { bodies.push(JSON.parse(init.body)); return Response.json({ data: [{ b64_json: 'aGVsbG8=' }] }); }
    return new Response('nope', { status: 500 });
  });
  await addCustom(env, 'liry-photo');
  const id = (await (await req(env, '/v1/models', { token: USER })).json()).data[0].id;
  const img = 'data:image/png;base64,' + 'A'.repeat(200);
  let r = await req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'edit', images: [img, img] } });
  assert.equal(r.status, 200); assert.deepEqual(bodies[0].images, [img, img]);
  r = await req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'edit', character_image: img, pose_image: img } });
  assert.equal(r.status, 200); assert.deepEqual(bodies[1].images, [img, img]);
  r = await req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'edit', images: ['https://example.com/a.png'] } });
  assert.equal(r.status, 400); assert.equal(bodies.length, 2, 'http-URL до upstream не доходит');
  r = await req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'edit', images: [img, img, img] } });
  assert.equal(r.status, 400); assert.equal(bodies.length, 2);
  r = await req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'plain' } });
  assert.equal(r.status, 200); assert.equal(bodies[2].images, undefined, 'без фото запрос как раньше');
});

test('429 Provider rate limit на проверке: модель прячется до успешной следующей проверки', async t => {
  const env = makeEnv(); let healthy = false;
  t.mock.method(globalThis, 'fetch', async () => healthy ? ok()
    : new Response('{"error":{"message":"Provider rate limit"}}', { status: 429, headers: { 'retry-after': '30' } }));
  await addCustom(env, 'gpt-5.4-mini');
  assert.equal(await count(env), 1);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(await count(env), 0, 'после 429 на probe модель скрыта');
  assert.match((await (await req(env, '/admin/state')).json()).models[0].note, /HTTP 429: Provider rate limit/);
  t.mock.timers.tick(60e3);   // пауза лимита истекла, но успешной проверки ещё не было
  assert.equal(await count(env), 0, 'сама по истечении паузы не возвращается');
  healthy = true;
  t.mock.timers.tick(5 * 60e3);
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(await count(env), 1, 'ответила на следующей проверке — снова видна');
});

test('429 на живом запросе: custom прячется, Mistral с другим ключом остаётся, все ключи в лимите — прячется и возвращается', async t => {
  const env = makeEnv();
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const k = init.headers.Authorization.slice(7);
    if (k === 'mistral-good') return ok();
    return new Response('{"error":{"message":"Provider rate limit"}}', { status: 429, headers: { 'retry-after': '30' } });
  });
  await addCustom(env, 'mini');
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'mistral', keys: 'mistral-bad\nmistral-good' } });
  const st = await (await req(env, '/admin/state')).json();
  const customId = st.models[0].id;
  await req(env, '/admin/models', { method: 'PUT', body: { models: [
    { provider: 'custom', base: BASE, model: 'mini' }, { provider: 'mistral', model: 'llama' }] } });
  const ids = async () => (await (await req(env, '/v1/models', { token: USER })).json()).data.map(m => m.id);
  assert.deepEqual((await ids()).sort(), [customId, 'mistral/llama'].sort());
  const go = model => req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model, messages: [] } });
  assert.equal((await go(customId)).status, 429);
  assert.deepEqual(await ids(), ['mistral/llama'], 'custom после живого 429 скрыта');
  assert.equal((await go('mistral/llama')).status, 200, 'ротация на второй ключ Mistral работает');
  assert.deepEqual(await ids(), ['mistral/llama'], 'Mistral не спрятана: другой ключ отвечает');
});

test('502 на проверке: одна ошибка сразу прячет модель, успешная проверка возвращает', async t => {
  const env = makeEnv(); let healthy = false;
  t.mock.method(globalThis, 'fetch', async () => healthy ? ok()
    : new Response('{"error":{"message":"bad gateway"}}', { status: 502 }));
  await addCustom(env, 'mini');
  assert.equal(await count(env), 1);
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(await count(env), 0, 'после одной 502 на probe модель скрыта');
  assert.match((await (await req(env, '/admin/state')).json()).models[0].note, /HTTP 502/);
  healthy = true;
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  t.mock.timers.tick(5 * 60e3);
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(await count(env), 1, 'ответила на следующей проверке — снова видна');
});

test('502 на живом запросе: custom прячется сразу до успешной проверки', async t => {
  const env = makeEnv(); let healthy = false;
  t.mock.method(globalThis, 'fetch', async () => healthy ? ok()
    : new Response('{"error":{"message":"bad gateway"}}', { status: 502 }));
  await addCustom(env, 'mini');
  const id = (await (await req(env, '/admin/state')).json()).models[0].id;
  const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: id, messages: [] } });
  assert.equal(r.status, 503);
  assert.equal(await count(env), 0, 'после одной живой 502 модель скрыта');
  healthy = true;
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  t.mock.timers.tick(5 * 60e3);
  assert.equal(await count(env), 0, 'сама по времени не возвращается, нужна проверка');
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(await count(env), 1, 'успешная проверка вернула модель');
});

test('ошибка генерации: image прячется сразу и сама возвращается через 5 минут', async t => {
  const env = makeEnv(); let healthy = false;
  t.mock.method(globalThis, 'fetch', async () => healthy ? Response.json({ data: [{ b64_json: 'aGVsbG8=' }] })
    : new Response('{"error":{"message":"bad gateway"}}', { status: 502 }));
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'custom', base: BASE, keys: 'k1' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'custom', base: BASE, model: 'paint-x', kind: 'image' }] } });
  const id = (await (await req(env, '/admin/state')).json()).models[0].id;
  assert.equal(await count(env), 1);
  const r = await req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'cat' } });
  assert.equal(r.status, 503);
  assert.equal(await count(env), 0, 'после ошибки генерации image скрыта');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  t.mock.timers.tick(5 * 60e3 + 1e3);
  assert.equal(await count(env), 1, 'probe у image нет — вернулась сама по истечении скрытия');
  healthy = true;
  const r2 = await req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'cat' } });
  assert.equal(r2.status, 200);
  assert.equal(await count(env), 1, 'успешная генерация оставила модель в списке');
});

test('502 у известного провайдера на всех ключах: прячется и возвращается по истечении скрытия', async t => {
  const env = makeEnv();
  t.mock.method(globalThis, 'fetch', async () => new Response('bad gateway', { status: 502 }));
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'mistral', keys: 'only' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'mistral', model: 'llama' }] } });
  assert.equal(await count(env), 1);
  const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'mistral/llama', messages: [] } });
  assert.equal(r.status, 503);
  assert.equal(await count(env), 0, 'все ключи упали с 502 — модель скрыта сразу');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  t.mock.timers.tick(5 * 60e3 + 1e3);
  assert.equal(await count(env), 1, 'probe нет — вернулась сама по истечении скрытия');
});

test('генерация на hf.space: сон (503) — ожидание и один повтор, квота — без повтора', async t => {
  const env = makeEnv(); env.WAKE_WAIT_MS = '1';
  let mode = 'sleep', calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (mode === 'sleep' && calls === 1) return new Response('{"error":{"message":"Space is sleeping"}}', { status: 503 });
    if (mode === 'quota') return new Response('{"error":{"message":"ZeroGPU quota exceeded"}}', { status: 503 });
    return Response.json({ data: [{ b64_json: 'aGVsbG8=' }] });
  });
  const base = 'https://max-hohlorez-333-hassaku-api.hf.space/v1';
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'custom', base, keys: 'hs-1' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'custom', base, model: 'liry-photo', kind: 'image' }] } });
  const id = (await (await req(env, '/admin/state')).json()).models[0].id;
  const go = () => req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'cat' } });
  const r = await go();
  assert.equal(r.status, 200, 'после пробуждения повтор удался');
  assert.equal(calls, 2, 'ровно один повтор');
  assert.equal(await count(env), 1, 'сон модель не спрятал');
  mode = 'quota'; calls = 0;
  const r2 = await go();
  assert.notEqual(r2.status, 200);
  assert.equal(calls, 1, 'ошибку квоты не повторяем — повтор квоту не вернёт');
  assert.equal(await count(env), 0, 'квота убрала модель из списка до сброса лимита');
});

test('Veida 429 rendering: ожидание и повторы, модель не прячется; занято после повторов — честная ошибка', async t => {
  const env = makeEnv(); env.RENDER_WAIT_MS = '1';
  let mode = 'busy-then-ok', calls = 0;
  const busy = () => new Response(JSON.stringify({ error: { message:
    'Your current run is rendering. Plans run 3 generations side by side — hang tight, this one is almost there. Active task_id: abc123' } }), { status: 429 });
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (mode === 'busy-then-ok' && calls <= 2) return busy();
    if (mode === 'always-busy') return busy();
    return Response.json({ data: [{ url: 'https://veida.ai/x.png' }] });
  });
  const base = 'https://veida.ai/api/v1';
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'custom', base, keys: 'vk-1' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'custom', base, model: 'veida-image-v1', kind: 'image' }] } });
  const id = (await (await req(env, '/admin/state')).json()).models[0].id;
  const go = () => req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'cat' } });
  const r = await go();
  assert.equal(r.status, 200, 'после ожидания рендера повтор удался');
  assert.equal(calls, 3, 'два занятых ответа и успешный повтор');
  assert.equal(await count(env), 1, 'занятый рендер модель не спрятал');
  mode = 'always-busy'; calls = 0;
  const r2 = await go();
  assert.equal(r2.status, 429);
  assert.match((await r2.json()).error.message, /рендерится/);
  assert.equal(calls, 4, 'первый запрос и ровно 3 повтора');
  assert.equal(await count(env), 0, 'после исчерпания повторов модель скрыта обычным правилом');
});

test('Cloudflare: все пять моделей — content массивом из приложения, стрим с числом в delta', async t => {
  const env = makeEnv(), sent = [];
  const models = ['@cf/openai/gpt-oss-120b', '@cf/qwen/qwen3.8-27b', '@cf/zai-org/glm-4.7-flash',
    '@cf/google/gemma-4-26b-a4b-it', '@cf/meta/llama-4-scout-17b-16e-instruct'];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(url, /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/acc-1\/ai\/v1\/chat\/completions$/);
    const b = JSON.parse(init.body); sent.push(b);
    // как настоящий Cloudflare: массивный content отклоняется
    if (b.messages.some(m => typeof m.content !== 'string'))
      return new Response('{"errors":[{"message":"AiError: Bad input: Type mismatch of /messages/0/content, array not in string"}]}', { status: 400 });
    if (b.stream) {
      const chunk = (content, extra = {}) => 'data: ' + JSON.stringify({ id: 'id-1', object: 'chat.completion.chunk',
        model: b.model, choices: [{ index: 0, delta: { content } }], ...extra }) + '\n\n';
      // чанки режем посреди события, delta.content — число и null, как у llama-4-scout
      const sse = chunk(0) + chunk(null) + chunk('OK', { usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4, neurons: 0.077 } }) + 'data: [DONE]\n\n';
      const bytes = new TextEncoder().encode(sse);
      return new Response(new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 40)); c.enqueue(bytes.slice(40)); c.close(); } }),
        { headers: { 'Content-Type': 'text/event-stream' } });
    }
    return Response.json({ choices: [{ message: { role: 'assistant', content: 42 } }],
      usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4, neurons: 0.5 } });
  });
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'cloudflare', keys: 'acc-1:tok-1' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: models.map(model => ({ provider: 'cloudflare', model })) } });
  const tools = [{ type: 'function', function: { name: 'read', parameters: { type: 'object', properties: {} } } }];
  for (const model of models) {
    const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: {
      model: 'cloudflare/' + model, stream: true, tools, tool_choice: 'auto', stream_options: { include_usage: true },
      messages: [
        { role: 'system', content: [{ type: 'text', text: 'Ты Лири' }] },
        { role: 'user', content: [{ type: 'text', text: 'Кто ты?' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }] },
        { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read', arguments: '{}' } }] },
        { role: 'tool', tool_call_id: 'c1', content: [{ type: 'text', text: 'файл' }] }] } });
    assert.equal(r.status, 200, model);
    const text = await r.text();
    const chunks = text.split('\n\n').filter(x => x.startsWith('data: ') && !x.includes('[DONE]')).map(x => JSON.parse(x.slice(6)));
    assert.deepEqual(chunks.map(c => c.choices[0].delta.content), ['0', '', 'OK'], model + ': delta.content всегда строка');
    assert.ok(!text.includes('neurons'), model + ': usage.neurons выкинут');
    assert.ok(text.includes('data: [DONE]'), model);
  }
  assert.equal(sent.length, 5, 'без повторных попыток: запрос сразу в приемлемом виде');
  for (const b of sent) {
    assert.deepEqual(b.messages.map(m => m.content), ['Ты Лири', 'Кто ты?\n[изображение]', '', 'файл']);
    assert.equal(b.messages[2].tool_calls[0].id, 'c1', 'tool_calls не потеряны');
    assert.equal(b.messages[3].tool_call_id, 'c1');
    assert.deepEqual(b.tools, tools, 'tools проброшены как есть');
    assert.equal(b.stream, true);
  }
  // не-стрим: числовой message.content тоже приводится к строке
  const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: {
    model: 'cloudflare/' + models[0], messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] } });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.choices[0].message.content, '42');
  assert.equal(j.usage.neurons, undefined);
  assert.equal(j.usage.total_tokens, 4);
});
