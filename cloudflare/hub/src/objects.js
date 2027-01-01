// Durable Objects: Pool хранит ключи и модели, News хранит ленту. Оба на бесплатном SQLite-хранилище.
import * as P from './pool.js';
import { isProvider, cleanBase } from './providers.js';

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });

export class Pool {
  constructor(state, env) {
    this.ctx = state; this.env = env;
    this.hits = new Map(); this.buckets = new Map();
    this.state = P.emptyState();
    state.blockConcurrencyWhile(async () => { this.state = (await state.storage.get('state')) || P.emptyState(); this.state.settings ||= { probeMinutes: {} };
      if (P.syncEnv(this.state, env)) await state.storage.put('state', this.state);
    });
  }
  save() { return this.ctx.storage.put('state', this.state); }

  async fetch(req) {
    const q = await req.json().catch(() => ({})), now = Date.now(), s = this.state;
    switch (q.op) {
      case 'state': { const ch = P.refresh(s, now); if (ch) await this.save(); return J(P.publicState(s, now)); }
      case 'addKeys': {
        if (!isProvider(q.provider)) return J({ error: 'provider' }, 400);
        let base = '';
        if (q.provider === 'custom') { base = cleanBase(q.base); if (!base) return J({ error: 'bad_base', message: 'Нужен адрес вида https://api.example.com/v1' }, 400); }
        const secrets = (Array.isArray(q.keys) ? q.keys : String(q.keys || '').split(/\s*[\n,;]+\s*/)).slice(0, 200);
        const r = P.addKeys(s, q.provider, secrets, { base, label: String(q.label || '').slice(0, 40) }, now);
        await this.save(); return J(r);
      }
      case 'delKey': delete s.keys[q.id]; await this.save(); return J({ ok: true });
      case 'resetKey': { const k = s.keys[q.id]; if (k) { k.status = 'ok'; k.until = 0; k.reason = ''; k.fails = 0; k.blocks = {}; await this.save(); } return J({ ok: !!k }); }
      case 'setModels': {
        const list = (Array.isArray(q.models) ? q.models : []).filter(m => isProvider(m.provider) && typeof m.model === 'string' && m.model.length < 120).slice(0, 300)
          .map(m => ({ ...m, kind: m.kind === 'image' || m.kind === 'text' ? m.kind : undefined, base: m.provider === 'custom' ? cleanBase(m.base) : '' })).filter(m => m.provider !== 'custom' || m.base);
        P.setModels(s, list, now); await this.save(); return J({ ok: true, count: list.length });
      }
      case 'settings': {
        const pm = {}; for (const [k, v] of Object.entries(q.probeMinutes || {})) if (isProvider(k) && Number(v) >= 1 && Number(v) <= 1440) pm[k] = Number(v);
        s.settings.probeMinutes = pm; await this.save(); return J({ ok: true });
      }
      case 'keyInfo': { const k = s.keys[q.id]; return J(k ? { key: k } : { error: 'nokey' }, k ? 200 : 404); }
      case 'firstKey': {
        const base = q.provider === 'custom' ? cleanBase(q.base) : '';
        const g = P.groupOf(q.provider, base);
        // адрес не указан/не совпал — берём любой сохранённый ключ этого провайдера, а не падаем с nokey
        const k = Object.values(s.keys).find(x => x.group === g && x.status !== 'invalid')
          || Object.values(s.keys).find(x => x.provider === q.provider && x.status !== 'invalid');
        return J(k ? { key: k } : { error: 'nokey', message: 'Сначала добавьте ключ этого API' }, k ? 200 : 404);
      }
      case 'resolve': {
        const m = s.models[q.model];
        if (!m || !m.enabled) return J({ error: 'model_unavailable' }, 404);
        if (!q.probe && !P.visible(s, m, now)) return J({ error: 'model_unavailable', why: P.explain(s, m.group, m.model, now) }, 404);   // скрытую модель всё равно можно проверять
        return J({ model: m });
      }
      case 'lease': {
        const u = P.userAllowed(this.buckets, q.user || 'anon', now, Number(this.env.USER_PER_MIN) || 20, Number(this.env.USER_PER_DAY) || 1000);
        if (!u.ok && !q.skipLimit) return J({ error: 'rate', retry: u.retry }, 429);
        const k = P.lease(s, this.hits, q.group, now, q.exclude || [], q.model || '');
        return J(k ? { key: k } : { error: 'no_key', why: P.explain(s, q.group, q.model || '', now) }, k ? 200 : 503);
      }
      case 'report': {
        P.applyResult(s, q.keyId, q.cls, now, q.upstream || '');
        // Любая ошибка живого запроса сразу прячет модель (см. markModelResult в pool.js):
        // текстовый custom — до успешной проверки, image и известные провайдеры — на HIDE_MS
        // или до успешного запроса. Успешная ротация на другой ключ следом сбросит скрытие.
        if (q.model) P.markModelResult(s, q.model, q.cls, now, q.note || '');
        if (q.cls.kind !== 'ok') await this.save();   // сохраняем только смену состояния
        else if (q.cls.kind === 'ok' && (this.dirty = (this.dirty || 0) + 1) % 25 === 0) await this.save();
        return J({ ok: true });
      }
      case 'due': return J({ models: P.dueProbes(s, now, q.limit || 30).map(m => m.id) });
      case 'dueWakes': return J({ models: P.dueWakes(s, now, q.limit || 10).map(m => m.id) });
      case 'wakeDone': P.applyWake(s, q.id, now, !!q.ok, q.note || ''); await this.save(); return J({ ok: true });
      case 'probeDone': P.applyProbe(s, q.id, !!q.ok, now, { ms: q.ms, note: q.note }); await this.save(); return J({ ok: true });
      case 'needModels': return J({ need: P.needModels(s) });
      case 'addModels': P.addModels(s, q.provider, q.provider === 'custom' ? cleanBase(q.base) : '', Array.isArray(q.models) ? q.models : []); await this.save(); return J({ ok: true });
      case 'refresh': { const a = P.syncEnv(s, this.env, now), b = P.refresh(s, now); if (a || b) await this.save(); } return J({ ok: true });
    }
    return J({ error: 'op' }, 400);
  }
}

export class News {
  constructor(state) { this.storage = state.storage; }
  async fetch(req) {
    const q = await req.json().catch(() => ({}));
    if (q.op === 'list') {
      const all = [...(await this.storage.list({ prefix: 'post:' })).values()].sort((a, b) => b.ts - a.ts).slice(0, 50);
      return J(all);
    }
    if (q.op === 'put') { await this.storage.put('post:' + q.post.id, q.post); return J(q.post); }
    if (q.op === 'del') { await this.storage.delete('post:' + q.id); return J({ ok: true }); }
    return J({ error: 'op' }, 400);
  }
}
