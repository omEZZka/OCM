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
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'groq', keys: 'key-A\nkey-B' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'groq', model: 'llama', name: 'Llama' }] } });
  const list = await (await req(env, '/v1/models', { token: USER })).json();
  assert.deepEqual(list.data.map(m => m.id), ['groq/llama']);
  for (let i = 0; i < 4; i++) {
    const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'groq/llama', messages: [{ role: 'user', content: 'hi' }] } });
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
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'groq', keys: 'only' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'groq', model: 'llama' }] } });
  const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'groq/llama', messages: [] } });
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
  for (const provider of ['openrouter', 'groq', 'mistral']) await req(env, '/admin/keys', { method: 'POST', body: { provider, keys: 'k-' + provider } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: ['openrouter', 'groq', 'mistral'].map(provider => ({ provider, model: 'm' })) } });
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
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'groq', keys: 'k' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'groq', model: 'l' }] } });
  const go = () => req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'groq/l', messages: [] } }).then(r => r.status);
  assert.deepEqual([await go(), await go(), await go()], [200, 200, 429]);
});

test('ключи из секретов: сами попадают в пул, модели появляются без админки', async t => {
  const env = makeEnv();
  env.GROQ_KEYS = 'gsk-1\ngsk-2';
  env.OPENROUTER_KEYS = 'or-1';
  env.CUSTOM_APIS = 'https://api.example.com/v1 my-key tiny-model';
  t.mock.method(globalThis, 'fetch', async url => String(url).endsWith('/models')
    ? Response.json({ data: [{ id: 'free/one', pricing: { prompt: '0', completion: '0' } }, { id: 'paid/two', pricing: { prompt: '1', completion: '1' } }] })
    : ok());
  await req(env, '/admin/probe', { method: 'POST', body: {} });
  const ids = (await (await req(env, '/v1/models', { token: USER })).json()).data.map(m => m.id);
  assert.ok(ids.includes('groq/llama-3.3-70b-versatile'));
  assert.ok(ids.includes('openrouter/free/one') && !ids.includes('openrouter/paid/two'), 'берутся только бесплатные');
  assert.ok(ids.some(i => i.endsWith('/tiny-model')), 'свой API');
  const st = await (await req(env, '/admin/state')).json();
  assert.equal(st.keys.length, 4);
  assert.ok(!JSON.stringify(st).includes('gsk-1') && !JSON.stringify(st).includes('my-key'), 'ключи не раскрываются');
});

test('лимит или запрет одной модели не выключает остальные модели того же ключа', async t => {
  const env = makeEnv();
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const { model } = JSON.parse(init.body);
    if (model === 'big') return new Response('{"error":{"message":"Your key does not have access to model big"}}', { status: 403 });
    if (model === 'mid') return new Response('{"error":{"message":"Rate limit reached: requests per minute"}}', { status: 429, headers: { 'retry-after': '40' } });
    return ok();
  });
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'groq', keys: 'one' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: ['big', 'mid', 'small'].map(model => ({ provider: 'groq', model })) } });
  const go = m => req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'groq/' + m, messages: [] } });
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
  await req(env, '/admin/keys', { method: 'POST', body: { provider: 'groq', keys: 'sk-abcdefghijklmnop123456' } });
  await req(env, '/admin/models', { method: 'PUT', body: { models: [{ provider: 'groq', model: 'm' }] } });
  const r = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: 'groq/m', messages: [] } });
  const text = await r.text();
  assert.equal(r.status, 403);
  assert.ok(!text.includes('abcdefghijklmnop'), text);
});

test('картиночная модель: без probe, proxy /images/generations, kind в списке', async t => {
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
  await req(env, '/admin/probe', { method: 'POST' });
  assert.equal(calls.length, 0, 'картиночные модели вообще не проверяются: ' + calls);
  assert.equal(await count(env), 2, 'модели видны без проверки');
  const id = list.data.find(m => m.id.endsWith('nsfw-low')).id;
  const r = await req(env, '/v1/images/generations', { method: 'POST', token: USER, body: { model: id, prompt: 'cat' } });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).data[0].b64_json, 'aGVsbG8=');
  const chatR = await req(env, '/v1/chat/completions', { method: 'POST', token: USER, body: { model: id, messages: [] } });
  assert.equal(chatR.status, 400, 'chat для картиночной модели отклоняется честно');
});

test('картиночная модель не проверяется и не прячется, даже если хостинг спит', async t => {
  const env = makeEnv(); let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response('not found', { status: 404 }); });
  await addCustom(env, 'liry-photo');
  const probe = await (await req(env, '/admin/probe', { method: 'POST' })).json();
  assert.equal(probe.checked, 0);
  assert.equal(calls, 0, 'ни одного проверочного запроса к генератору');
  assert.equal(await count(env), 1, 'модель остаётся в бесплатном списке');
  const st = await (await req(env, '/admin/state')).json();
  assert.equal(st.models[0].kind, 'image');
  assert.equal(st.models[0].available, true);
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
