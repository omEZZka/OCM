// Каталог поддерживаемых провайдеров. Все они понимают OpenAI-совместимый /chat/completions.
// Список моделей по умолчанию лишь подсказка: актуальный берётся кнопкой «Найти модели».
export const PROVIDERS = {
  groq:       { name: 'Groq',               base: 'https://api.groq.com/openai/v1',                          models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b'] },
  gemini:     { name: 'Google Gemini',      base: 'https://generativelanguage.googleapis.com/v1beta/openai', models: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'], resetUtcHour: 8 },
  nvidia:     { name: 'NVIDIA NIM',         base: 'https://integrate.api.nvidia.com/v1',                     models: ['meta/llama-3.3-70b-instruct', 'qwen/qwen2.5-coder-32b-instruct'] },
  openrouter: { name: 'OpenRouter',         base: 'https://openrouter.ai/api/v1',                            models: [], freeOnly: true },
  cloudflare: { name: 'Cloudflare Workers AI', base: '',                                                     models: ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/qwen/qwen2.5-coder-32b-instruct'], keyHint: 'ACCOUNT_ID:API_TOKEN' },
  mistral:    { name: 'Mistral AI',         base: 'https://api.mistral.ai/v1',                               models: ['mistral-small-latest', 'codestral-latest', 'open-mistral-nemo'] },
  cohere:     { name: 'Cohere',             base: 'https://api.cohere.ai/compatibility/v1',                  models: ['command-a-03-2025', 'command-r7b-12-2024'] },
  sambanova:  { name: 'SambaNova Cloud',    base: 'https://api.sambanova.ai/v1',                             models: ['Meta-Llama-3.3-70B-Instruct', 'Qwen3-32B'] },
  cerebras:   { name: 'Cerebras',           base: 'https://api.cerebras.ai/v1',                              models: ['llama-3.3-70b', 'qwen-3-32b', 'gpt-oss-120b'] },
  custom:     { name: 'Свой API',           base: '',                                                        probe: 5,   models: [], custom: true }
};

export const isProvider = p => Object.prototype.hasOwnProperty.call(PROVIDERS, p);

/** Адрес и заголовки для обращения к конкретному ключу. */
export function upstream(key, path) {
  const p = PROVIDERS[key.provider];
  let base = key.base || p.base, token = key.secret;
  if (key.provider === 'cloudflare') {
    const i = key.secret.indexOf(':');
    if (i < 1) throw new Error('cloudflare key must be ACCOUNT_ID:API_TOKEN');
    base = `https://api.cloudflare.com/client/v4/accounts/${key.secret.slice(0, i)}/ai/v1`;
    token = key.secret.slice(i + 1);
  }
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  if (key.provider === 'openrouter') { headers['HTTP-Referer'] = 'https://github.com/lovereplit-bit/OCM'; headers['X-Title'] = 'Liry Code'; }
  return { url: base.replace(/\/+$/, '') + path, headers };
}

/** Безопасный https-адрес для своего API. Терпит ввод без https:// и хвосты
 *  /models, /chat/completions, /images/generations — их часто копируют целиком. */
export function cleanBase(u) {
  let s = String(u || '').trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  try {
    const x = new URL(s);
    if (x.protocol !== 'https:' || !x.hostname.includes('.') || x.username || x.password) return '';
    const path = x.pathname.replace(/\/+$/, '').replace(/\/(models|chat\/completions|images\/generations|completions|responses)$/i, '');
    return (x.origin + path).replace(/\/+$/, '');
  } catch { return ''; }
}

/** Картиночные модели: им нужен /images/generations, а не chat/completions. */
export function isImageModelId(id) {
  const s = String(id || '').toLowerCase().split('/').pop();
  if (s === 'nsfw-high' || s === 'nsfw-low' || s === 'liry-photo') return true;
  return /(^|[-_])(image|img|t2i|txt2img|text-to-image|flux|stable-diffusion|sdxl|sd15|sd-1\.5|dall-e|imagen|hassaku|grapefruit|pony-diffusion|illustrious)([-_]|$)/.test(s);
}
export const modelKind = (model, kind) => kind === 'image' || kind === 'text' ? kind : (isImageModelId(model) ? 'image' : 'text');

/** Достаёт идентификаторы моделей из ответа /models разных провайдеров. */
export function parseModelList(provider, json) {
  const arr = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : [];
  const out = [];
  for (const m of arr) {
    let id = typeof m === 'string' ? m : m?.id || m?.name;
    if (!id || typeof id !== 'string') continue;
    id = id.replace(/^models\//, '');
    if (PROVIDERS[provider]?.freeOnly && !(m?.pricing && Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0)) continue;
    if (/embed|whisper|tts|guard|moderation|rerank|vision-preview|speech/i.test(id)) continue;   // картиночные не режем: у них kind=image
    out.push(id);
  }
  return [...new Set(out)].slice(0, 200);
}
