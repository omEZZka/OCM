// Connectors: catalog of popular MCP services, custom connectors, and in-chat
// connection proposals emitted by the agent as ```ocm-connector blocks.
// Pure helpers (catalog, parser, validation) are exported for node unit tests.
(function () {
'use strict';
const hasDom = typeof window !== 'undefined' && typeof document !== 'undefined';
const O = hasDom ? (window.OCM = window.OCM || {}) : {};

// ---------- logo marks: detailed inline SVG, monochrome (currentColor) ----------
// Each mark is drawn in a 24x24 box; opacity layers give the silver/gray depth.
const LOGOS = {
  github: '<path fill="currentColor" d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3z"/>',
  magnific: '<path fill="currentColor" d="M3.6 20.4 7.2 3.6h3.1l1.7 6.1 1.7-6.1h3.1l3.6 16.8h-3.5l-1.7-8.2-2.1 6.4h-2.2l-2.1-6.4-1.7 8.2z"/><path fill="currentColor" opacity=".45" d="M12 9.7 10.3 3.6h3.4z"/>',
  meshy: '<path fill="currentColor" opacity=".38" d="M12 2.4 21 7.6v8.8l-9 5.2-9-5.2V7.6z"/><path fill="currentColor" opacity=".72" d="M12 2.4 21 7.6 12 12.8 3 7.6z"/><path fill="currentColor" d="M12 12.8v8.8l9-5.2V7.6z"/><path fill="none" stroke="currentColor" stroke-width="1.1" opacity=".9" d="M7.6 15.2 12 12.7l4.4 2.5M12 12.7v5"/>',
  'creative-claw': '<path fill="currentColor" d="M7.8 2.6c.6 6.2-.7 12.4-3.9 18.2-.5.9-1.9.6-2-.4C1.3 14.6 3.4 7.6 7.8 2.6z"/><path fill="currentColor" opacity=".75" d="M14.2 2.2c.7 6.8-.7 13.6-4.2 20-.5.9-1.9.6-2-.4-.7-6.4 1.5-13.7 6.2-19.6z"/><path fill="currentColor" opacity=".48" d="M20.4 3c.6 6-.6 12-3.7 17.6-.5.9-1.9.6-2-.4-.6-5.9 1.4-12.4 5.7-17.2z"/>',
  context7: '<path fill="currentColor" opacity=".4" d="M12 3.2 22 8l-10 4.8L2 8z"/><path fill="currentColor" opacity=".68" d="m2 12.4 10 4.8 10-4.8 1.8.9L12 19.1.2 13.3z" transform="translate(-.2 -1)"/><path fill="currentColor" d="m2.2 16.6 9.8 4.7 9.8-4.7 1.6.8L12 22.7.6 17.4z" transform="translate(0 -1.4)"/>',
  notion: '<path fill="currentColor" d="M5.4 3h13.2c.9 0 1.6.7 1.6 1.6v14.8c0 .9-.7 1.6-1.6 1.6H5.4c-.9 0-1.6-.7-1.6-1.6V4.6C3.8 3.7 4.5 3 5.4 3z"/><path fill="var(--conn-tile-fg,#fff)" d="M16.9 7.2v9.6c0 .5-.4.8-.9.7l-6.6-7v6.3H7.1V7.2h2.3l6.6 7V7.2z" opacity=".92"/>',
  figma: '<path fill="currentColor" d="M8.5 2.5h3.5v7H8.5a3.5 3.5 0 0 1 0-7z"/><path fill="currentColor" opacity=".55" d="M12 2.5h3.5a3.5 3.5 0 0 1 0 7H12z"/><path fill="currentColor" opacity=".8" d="M8.5 9.5H12v7H8.5a3.5 3.5 0 0 1 0-7z"/><circle cx="15.5" cy="13" r="3.5" fill="currentColor" opacity=".65"/><path fill="currentColor" d="M8.5 16.5H12v3.2a3.5 3.5 0 1 1-3.5-3.2z"/>',
  linear: '<circle cx="12" cy="12" r="9.4" fill="none" stroke="currentColor" stroke-width="2.1"/><path fill="currentColor" d="M5.1 15.9a9.4 9.4 0 0 0 13.8 2.9L5.7 5.6A9.4 9.4 0 0 0 5.1 15.9z" opacity=".92"/><path stroke="var(--conn-tile-fg,#fff)" stroke-width="1.5" d="m7.2 16.8 9.6-9.6M10 18.6l8.6-8.6M5.6 14.4l8.8-8.8" opacity=".85"/>',
  supabase: '<path fill="currentColor" d="M13.9 2.2 4.6 13.6c-.4.5 0 1.2.6 1.2h6.1l-1.9 6.6c-.2.7.8 1.2 1.3.6l8.7-11.2c.4-.5 0-1.2-.6-1.2h-6l2.4-6.8c.2-.7-.8-1.1-1.3-.6z"/><path fill="currentColor" opacity=".45" d="M13.9 2.2 4.6 13.6c-.4.5 0 1.2.6 1.2h6.1l1.3-5.2H8.4z"/>',
  vercel: '<path fill="currentColor" d="M12 4.2 22.4 20H1.6z"/><path fill="currentColor" opacity=".4" d="M12 4.2 22.4 20h-6.2L12 11.4z"/>',
  stripe: '<path fill="currentColor" d="M17.9 7.6c-.7-1-2-1.6-3.6-1.6-2.9 0-4.8 1.8-4.8 4.3 0 2.1 1.5 3.2 3.9 3.9l1.7.5c1.1.3 1.6.8 1.6 1.6 0 1.1-1 1.8-2.6 1.8-1.7 0-3-.7-4.1-1.9l-2.4 2.6c1.4 1.6 3.6 2.5 6.1 2.5 3.2 0 5.3-1.9 5.3-4.7 0-2.3-1.5-3.5-4-4.2l-1.6-.4c-1.1-.3-1.6-.7-1.6-1.5 0-1 .8-1.6 2.3-1.6 1.3 0 2.4.5 3.3 1.5z"/>',
  sentry: '<path fill="currentColor" d="M12 3.4a8.6 8.6 0 1 1-8.6 8.6h3.1a5.5 5.5 0 1 0 5.5-5.5z"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path fill="currentColor" opacity=".55" d="M12 3.4v3.1A5.5 5.5 0 0 1 17.5 12h3.1A8.6 8.6 0 0 0 12 3.4z"/>',
  cloudflare: '<path fill="currentColor" d="M7.4 19.6a4.9 4.9 0 0 1-.7-9.7A6.4 6.4 0 0 1 19.2 8a4.6 4.6 0 0 1 1.9 3.6h-8.4a1 1 0 0 0-.8 1.6l1 1.4H9.6a.9.9 0 0 0-.9 1.2l.4 1.1H6.9a.9.9 0 0 0-.8 1.3l.5 1.4z"/><path fill="currentColor" opacity=".5" d="M15.2 14.6h6.1l-1.7 5h-6.1z"/>',
  slack: '<g fill="currentColor"><rect x="3.4" y="9.7" width="7.2" height="4.6" rx="2.3"/><rect x="13.4" y="9.7" width="7.2" height="4.6" rx="2.3" opacity=".55"/><rect x="9.7" y="3.4" width="4.6" height="7.2" rx="2.3" opacity=".8"/><rect x="9.7" y="13.4" width="4.6" height="7.2" rx="2.3" opacity=".38"/><circle cx="6.2" cy="6.2" r="2.3"/><circle cx="17.8" cy="17.8" r="2.3" opacity=".7"/><circle cx="17.8" cy="6.2" r="2.3" opacity=".45"/><circle cx="6.2" cy="17.8" r="2.3" opacity=".85"/></g>',
  atlassian: '<path fill="currentColor" d="M12.6 3.4c.3-.6 1.1-.6 1.5 0l7 15.4c.3.6-.2 1.3-.9 1.3h-3.4c-.4 0-.7-.2-.9-.5l-2.2-5c-.2-.5-.9-.5-1.1 0l-2.2 5c-.2.3-.5.5-.9.5H6c-.7 0-1.2-.7-.9-1.3z"/><path fill="currentColor" opacity=".45" d="M8.8 20.1c-.5 0-.9-.5-.7-1l3.2-7.6c.3-.7 1.3-.7 1.6 0l3.2 7.6c.2.5-.2 1-.7 1z"/>',
  huggingface: '<circle cx="12" cy="12.6" r="8.2" fill="currentColor" opacity=".92"/><circle cx="8.8" cy="11.2" r="1.25" fill="var(--conn-tile-fg,#fff)"/><circle cx="15.2" cy="11.2" r="1.25" fill="var(--conn-tile-fg,#fff)"/><path fill="none" stroke="var(--conn-tile-fg,#fff)" stroke-width="1.7" stroke-linecap="round" d="M8.4 15.2c1 1.4 2.2 2.1 3.6 2.1s2.6-.7 3.6-2.1"/><path fill="currentColor" d="M4.6 6.4c1.8-2.3 4.4-3.4 7.4-3.4s5.6 1.1 7.4 3.4c.5.6-.1 1.5-.9 1.3-2-.5-4.2-.8-6.5-.8s-4.5.3-6.5.8c-.8.2-1.4-.7-.9-1.3z"/>',
  elevenlabs: '<rect x="6.2" y="3.4" width="3.6" height="17.2" rx="1.8" fill="currentColor"/><rect x="14.2" y="3.4" width="3.6" height="17.2" rx="1.8" fill="currentColor" opacity=".55"/>',
  fal: '<path fill="currentColor" d="M20.8 4.6c-4.9-.7-9.8 1-13.2 4.6L3.4 20.6l4.9-1.2 2.5 1.4.6-3.4c2.6-.4 5-1.8 6.8-3.9l-3.6-.4 2.6-2.4-3.3-.2c1.9-2.2 4.4-3.8 7.3-4.5z"/><circle cx="15.4" cy="8.6" r="1.15" fill="var(--conn-tile-fg,#fff)"/>',
  exa: '<g fill="currentColor"><path d="M12 2.6l1.9 5.8L12 10.2 10.1 8.4z"/><path d="M12 21.4l-1.9-5.8 1.9-1.8 1.9 1.8z" opacity=".55"/><path d="M2.6 12l5.8-1.9 1.8 1.9-1.8 1.9z" opacity=".8"/><path d="M21.4 12l-5.8 1.9-1.8-1.9 1.8-1.9z" opacity=".8"/><path d="m5.2 5.2 5.4 2.7.4 2.5-2.5-.4z" opacity=".65"/><path d="m18.8 18.8-5.4-2.7-.4-2.5 2.5.4z" opacity=".65"/><path d="m18.8 5.2-2.7 5.4-2.5.4.4-2.5z" opacity=".45"/><path d="m5.2 18.8 2.7-5.4 2.5-.4-.4 2.5z" opacity=".45"/></g>',
  tavily: '<path fill="currentColor" d="M4 4.4h16v3.4h-6.2v12.4h-3.6V7.8H4z"/><path fill="currentColor" opacity=".45" d="M13.8 7.8h6.2V4.4h-6.2z"/><circle cx="18.6" cy="17.6" r="2.7" fill="none" stroke="currentColor" stroke-width="1.8"/><path stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="m20.5 19.5 1.8 1.8"/>'
};

// ---------- catalog (official remote MCP endpoints, checked 2026-12-19) ----------
const CATS = ['Код', 'Медиа и 3D', 'Данные', 'Продуктивность', 'Инфраструктура', 'Поиск'];
const CATALOG = [
  { id: 'github', name: 'GitHub', cat: 'Код', url: 'https://api.githubcopilot.com/mcp/', auth: 'oauth-or-key', authLabel: 'OAuth или PAT', keyLabel: 'Personal access token', desc: 'Репозитории, issues, pull request-ы и Actions' },
  { id: 'magnific', name: 'Magnific', cat: 'Медиа и 3D', url: 'https://mcp.magnific.com', auth: 'oauth', authLabel: 'OAuth', desc: 'Создание изображений, видео и аудио' },
  { id: 'meshy', name: 'Meshy', cat: 'Медиа и 3D', url: 'https://mcp.meshy.ai/mcp', auth: 'oauth-or-key', authLabel: 'OAuth или API-ключ', keyLabel: 'API-ключ Meshy', desc: 'Генерация и анимация 3D-моделей' },
  { id: 'creative-claw', name: 'Creative Claw', cat: 'Медиа и 3D', url: 'https://app.creativeclaw.co/mcp', auth: 'oauth', authLabel: 'OAuth', desc: 'Изображения, видео, голос и брендовые ассеты' },
  { id: 'context7', name: 'Context7', cat: 'Код', url: 'https://mcp.context7.com/mcp', auth: 'key-optional', authLabel: 'Без ключа, ключ повышает лимиты', keyLabel: 'API-ключ Context7', desc: 'Актуальная документация библиотек' },
  { id: 'figma', name: 'Figma', cat: 'Медиа и 3D', url: 'https://mcp.figma.com/mcp', auth: 'oauth', authLabel: 'OAuth', desc: 'Макеты Figma в код и обратно' },
  { id: 'notion', name: 'Notion', cat: 'Продуктивность', url: 'https://mcp.notion.com/mcp', auth: 'oauth', authLabel: 'OAuth', desc: 'Страницы, базы данных и поиск в Notion' },
  { id: 'linear', name: 'Linear', cat: 'Продуктивность', url: 'https://mcp.linear.app/mcp', auth: 'oauth-or-key', authLabel: 'OAuth или API-ключ', keyLabel: 'API-ключ Linear', desc: 'Задачи, проекты и циклы Linear' },
  { id: 'atlassian', name: 'Atlassian', cat: 'Продуктивность', url: 'https://mcp.atlassian.com/v2/mcp', auth: 'oauth', authLabel: 'OAuth', desc: 'Jira и Confluence вашей организации' },
  { id: 'slack', name: 'Slack', cat: 'Продуктивность', url: 'https://mcp.slack.com/mcp', auth: 'oauth', authLabel: 'OAuth', desc: 'Каналы, треды и сообщения Slack' },
  { id: 'supabase', name: 'Supabase', cat: 'Данные', url: 'https://mcp.supabase.com/mcp', auth: 'oauth-or-key', authLabel: 'OAuth или PAT', keyLabel: 'Personal access token', desc: 'Postgres, таблицы, миграции и логи' },
  { id: 'stripe', name: 'Stripe', cat: 'Данные', url: 'https://mcp.stripe.com', auth: 'oauth-or-key', authLabel: 'OAuth или agent API key', keyLabel: 'Agent API key', desc: 'Платежи, клиенты и подписки Stripe' },
  { id: 'huggingface', name: 'Hugging Face', cat: 'Данные', url: 'https://huggingface.co/mcp', auth: 'key-optional', authLabel: 'OAuth или токен', keyLabel: 'Токен Hugging Face', desc: 'Модели, датасеты, Spaces и статьи' },
  { id: 'vercel', name: 'Vercel', cat: 'Инфраструктура', url: 'https://mcp.vercel.com', auth: 'oauth', authLabel: 'OAuth', desc: 'Проекты, деплои и аналитика Vercel' },
  { id: 'cloudflare', name: 'Cloudflare', cat: 'Инфраструктура', url: 'https://mcp.cloudflare.com/mcp', auth: 'oauth-or-key', authLabel: 'OAuth или API-токен', keyLabel: 'API-токен Cloudflare', desc: 'Workers, DNS и сервисы Cloudflare' },
  { id: 'sentry', name: 'Sentry', cat: 'Инфраструктура', url: 'https://mcp.sentry.dev/mcp', auth: 'oauth', authLabel: 'OAuth', desc: 'Ошибки, трейсы и разбор инцидентов' },
  { id: 'elevenlabs', name: 'ElevenLabs', cat: 'Медиа и 3D', url: 'https://api.elevenlabs.io/v1/mcp', auth: 'oauth', authLabel: 'OAuth', desc: 'Озвучка, голоса, музыка и звуковые эффекты' },
  { id: 'fal', name: 'fal.ai', cat: 'Медиа и 3D', url: 'https://mcp.fal.ai/mcp-relay', auth: 'oauth', authLabel: 'OAuth', desc: 'Тысячи моделей: фото, видео, аудио, 3D' },
  { id: 'exa', name: 'Exa', cat: 'Поиск', url: 'https://mcp.exa.ai/mcp', auth: 'key-optional', authLabel: 'Без ключа, ключ повышает лимиты', keyLabel: 'API-ключ Exa', desc: 'Веб-поиск и чтение страниц для агента' },
  { id: 'tavily', name: 'Tavily', cat: 'Поиск', url: 'https://mcp.tavily.com/mcp', auth: 'oauth-or-key', authLabel: 'OAuth или API-ключ', keyLabel: 'API-ключ Tavily', desc: 'Поиск, извлечение и карта сайтов' }
];
CATALOG.forEach(c => { c.logo = LOGOS[c.id]; c.kind = 'catalog'; });
const byId = id => CATALOG.find(c => c.id === id) || null;

// ---------- pure helpers ----------
const cleanText = (v, max) => String(v == null ? '' : v).replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, max || 200);
const isLocalHost = host => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
function validRemoteUrl(v) {
  try {
    const u = new URL(String(v || '').trim());
    if (u.username || u.password) return null;
    if (u.protocol === 'https:') return u.href;
    if (u.protocol === 'http:' && isLocalHost(u.hostname)) return u.href;
    return null;
  } catch (_) { return null; }
}
const validLogoUrl = v => { const u = validRemoteUrl(v); return u && /^https:/.test(u) ? u : null; };
const TRANSLIT = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
function slugify(name) {
  const s = String(name || '').toLowerCase().split('').map(ch => TRANSLIT[ch] != null ? TRANSLIT[ch] : ch).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || 'connector';
}
function parseEnvLines(text) {
  const env = {}, errors = [];
  String(text || '').split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
    const i = l.indexOf('=');
    if (i < 1 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(l.slice(0, i).trim())) errors.push('Переменная окружения должна быть вида КЛЮЧ=значение: ' + l.slice(0, 40));
    else env[l.slice(0, i).trim()] = l.slice(i + 1).trim();
  });
  return { env, errors };
}
// ---------- generated SVG icon: prompt, extraction, sanitization ----------
// The model returns raw SVG markup, so it is treated as untrusted input:
// whitelist elements/attributes only, colors forced to currentColor/none,
// no scripts, links, images, styles, event handlers or external references.
// Returns the sanitized INNER markup for a 0 0 24 24 viewBox, or ''.
const SVG_ELEMENTS = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'g']);
const SVG_NUM_ATTRS = new Set(['cx', 'cy', 'r', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'rx', 'ry']);
function sanitizeSvgIcon(input) {
  if (!input || typeof input !== 'string' || input.length > 24000) return '';
  let src = input.trim().replace(/^```(?:svg|xml)?\s*/i, '').replace(/```\s*$/, '');
  let wrap = '';
  const svgM = /<svg\b([^>]*)>([\s\S]*?)<\/svg\s*>/i.exec(src);
  if (svgM) {
    const attrs = svgM[1];
    const vb = /viewBox\s*=\s*["']([^"']+)["']/i.exec(attrs);
    let box = null;
    if (vb) {
      const n = vb[1].trim().split(/[\s,]+/).map(Number);
      if (n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0) box = n;
      else return '';
    } else {
      const w = /\bwidth\s*=\s*["']([\d.]+)/i.exec(attrs), ht = /\bheight\s*=\s*["']([\d.]+)/i.exec(attrs);
      if (w && ht && Number(w[1]) > 0) box = [0, 0, Number(w[1]), Number(ht[1])];
    }
    if (box) {
      if (Math.abs(box[2] - box[3]) > 0.01) return ''; // icon must be square
      const k = 24 / box[2];
      if (Math.abs(k - 1) > 0.001 || box[0] || box[1])
        wrap = 'translate(' + (-box[0] * k).toFixed(3) + ' ' + (-box[1] * k).toFixed(3) + ') scale(' + k.toFixed(4) + ')';
    }
    src = svgM[2];
  } else if (!/<(path|circle|rect|line|polyline|polygon|ellipse)\b/i.test(src)) return '';
  if (/<!|<\?/.test(src)) return '';
  const tokens = src.match(/<[^>]*>|[^<]+/g) || [];
  if (tokens.join('').length !== src.length) return '';
  const num = v => /^-?\d*\.?\d+(?:e-?\d+)?$/i.test(v);
  const clamp01 = v => Math.max(0, Math.min(1, Number(v)));
  const out = [], stack = [];
  let nodes = 0, drawable = 0;
  for (const tok of tokens) {
    if (!tok.startsWith('<')) continue; // text nodes (incl. <text> content) are dropped
    const close = /^<\/\s*([a-zA-Z][\w:-]*)\s*>$/.exec(tok);
    if (close) {
      const name = close[1].toLowerCase();
      if (!SVG_ELEMENTS.has(name)) continue;
      if (stack.pop() !== name) return '';
      out.push('</' + name + '>');
      continue;
    }
    const open = /^<\s*([a-zA-Z][\w:-]*)((?:\s+[^<>]*?)?)(\/?)>$/.exec(tok);
    if (!open) return '';
    const name = open[1].toLowerCase(), attrSrc = open[2] || '', selfClose = open[3] === '/';
    if (!SVG_ELEMENTS.has(name)) continue; // script/foreignObject/image/use/a/text/style/... dropped
    if (++nodes > 90 || stack.length > 6) return '';
    if (name !== 'g') drawable++;
    const attrs = [];
    const attrRe = /([a-zA-Z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let am;
    while ((am = attrRe.exec(attrSrc))) {
      const key = am[1].toLowerCase(), val = (am[2] != null ? am[2] : am[3]).trim();
      if (/url\s*\(|javascript:|data:|expression|&/.test(val)) continue;
      if (key === 'fill' || key === 'stroke') {
        attrs.push(key + '="' + (/^(none|transparent)$/i.test(val) ? 'none' : 'currentColor') + '"');
      } else if (key === 'opacity' || key === 'fill-opacity' || key === 'stroke-opacity') {
        if (num(val)) attrs.push(key + '="' + clamp01(val) + '"');
      } else if (key === 'stroke-width') {
        if (num(val)) attrs.push(key + '="' + Math.max(0.2, Math.min(4, Number(val))) + '"');
      } else if (key === 'stroke-linecap') {
        if (/^(round|square|butt)$/.test(val)) attrs.push(key + '="' + val + '"');
      } else if (key === 'stroke-linejoin') {
        if (/^(round|bevel|miter)$/.test(val)) attrs.push(key + '="' + val + '"');
      } else if (key === 'fill-rule' || key === 'clip-rule') {
        if (/^(evenodd|nonzero)$/.test(val)) attrs.push(key + '="' + val + '"');
      } else if (key === 'stroke-dasharray') {
        if (/^[\d\s.,+-]+$/.test(val) && val.length <= 60) attrs.push(key + '="' + val + '"');
      } else if (key === 'transform') {
        if (val.length <= 160 && /^(\s*(translate|scale|rotate|matrix)\([\d\s.,+-]+\))+$/.test(val)) attrs.push(key + '="' + val + '"');
      } else if (key === 'd') {
        if (val.length > 5000 || !/^[MLHVCSQTAZmlhvcsqtaz0-9\s.,+-]+$/.test(val) || !/[a-zA-Z]/.test(val)) return '';
        attrs.push('d="' + val + '"');
      } else if (key === 'points') {
        if (val.length > 2000 || !/^[\d\s.,+-]+$/.test(val)) return '';
        attrs.push('points="' + val + '"');
      } else if (SVG_NUM_ATTRS.has(key)) {
        if (num(val)) attrs.push(key + '="' + val + '"');
      }
      // every other attribute (id, class, style, href, xlink:href, on*, ...) is dropped
    }
    const tag = '<' + name + (attrs.length ? ' ' + attrs.join(' ') : '');
    if (selfClose) out.push(tag + '/>');
    else { out.push(tag + '>'); stack.push(name); }
  }
  while (stack.length) out.push('</' + stack.pop() + '>');
  if (!drawable) return '';
  const inner = out.join('');
  if (!inner || inner.length > 14000) return '';
  return wrap ? '<g transform="' + wrap + '">' + inner + '</g>' : inner;
}
function iconParams(params) {
  params = params || {};
  return {
    name: cleanText(params.name, 40),
    desc: cleanText(params.desc, 160),
    type: params.type === 'local' ? 'local' : 'remote',
    domain: cleanText(params.domain, 80).toLowerCase()
  };
}
const iconParamsKey = params => JSON.stringify(iconParams(params));
function iconPrompt(params) {
  const p = iconParams(params);
  return [
    'Design a single app icon as inline SVG for a connector (an MCP service integration) in a mobile app.',
    'Service name: ' + JSON.stringify(p.name),
    p.desc ? 'What it does: ' + JSON.stringify(p.desc) : '',
    p.domain ? 'Service domain: ' + JSON.stringify(p.domain) : '',
    'Connection type: ' + (p.type === 'local' ? 'local command-line server' : 'remote web service') + '.',
    '',
    'Requirements:',
    '- Reply with ONLY the SVG markup. No markdown fences, no explanation, no other text.',
    '- Root element: <svg viewBox="0 0 24 24"> with the artwork inside the 2..22 range (about 2 units of padding).',
    '- One color only: use fill="currentColor" and/or stroke="currentColor"; depth comes from opacity layers (0.35 / 0.65 / 1). No other colors, no gradients.',
    '- A detailed, instantly recognizable pictogram metaphor for what this service does (not a generic plug, globe or gear unless that is truly its function). Compose 3-7 shapes: a main silhouette plus inner detail cut-outs or secondary elements.',
    '- No letters, no text, no emoji, no external references, no <image>, no <use>, no scripts, no styles.',
    '- Only these elements: path, circle, rect, line, polyline, polygon, ellipse, g.',
    '- Stroke widths between 1.4 and 2.2 with round linecaps/joins when stroking; filled shapes preferred for the main silhouette.',
    '- It will be shown small (about 30px) in a rounded monochrome tile, so bold shapes and clear negative space; avoid hairlines and tiny details.'
  ].filter(Boolean).join('\n');
}
// Pull the assistant text out of a sync message response ({info, parts})
// or a message list ([{info, parts}, ...]).
function messageText(resp) {
  const fromParts = parts => (Array.isArray(parts) ? parts : [])
    .filter(p => p && p.type === 'text' && typeof p.text === 'string')
    .map(p => p.text).join('\n').trim();
  if (Array.isArray(resp)) {
    for (let i = resp.length - 1; i >= 0; i--) {
      const m = resp[i];
      if (m && m.info && m.info.role === 'assistant') { const t = fromParts(m.parts); if (t) return t; }
    }
    return '';
  }
  if (resp && typeof resp === 'object') return fromParts(resp.parts);
  return '';
}
// Validate a custom connector form / agent proposal. Returns {ok, errors, value}.
function validateCustom(input, takenIds, selfId) {
  input = input || {};
  const errors = [];
  const name = cleanText(input.name, 40);
  if (!name) errors.push('Укажите название');
  const id = slugify(input.id || name);
  if ((takenIds || []).includes(id) && id !== selfId) errors.push('Коннектор с именем «' + id + '» уже есть');
  const desc = cleanText(input.description != null ? input.description : input.desc, 160);
  let logo = '';
  if (input.logo) { logo = validLogoUrl(input.logo) || ''; if (!logo) errors.push('Логотип должен быть https-ссылкой на картинку'); }
  const monogram = cleanText(input.monogram, 2).replace(/[^A-Za-zА-Яа-яЁё0-9]/g, '');
  let logoSvg = '';
  if (input.logoSvg) { logoSvg = sanitizeSvgIcon(input.logoSvg); if (!logoSvg) errors.push('Сгенерированная иконка не прошла проверку безопасности'); }
  const type = input.type === 'local' ? 'local' : 'remote';
  const value = { id, name, desc, logo, logoSvg, monogram, type, cat: 'Мои', kind: 'custom' };
  if (type === 'remote') {
    const url = validRemoteUrl(input.url);
    if (!url) errors.push('URL должен начинаться с https:// (http допустим только для localhost)');
    value.url = url || '';
    const hn = cleanText(input.headerName, 64), hv = String(input.headerValue || '').trim();
    if (hn && !/^[A-Za-z0-9-]+$/.test(hn)) errors.push('Недопустимое имя заголовка авторизации');
    if (hn && !hv) errors.push('Укажите значение заголовка ' + hn);
    if (hn && hv) { value.headerName = hn; value.headerValue = hv; }
  } else {
    const command = String(input.command || '').trim();
    if (!command) errors.push('Укажите команду локального MCP-сервера');
    value.command = command;
    const pe = parseEnvLines(input.envText != null ? input.envText : Object.entries(input.env || {}).map(([k, v]) => k + '=' + v).join('\n'));
    errors.push(...pe.errors);
    value.env = pe.env;
  }
  return { ok: !errors.length, errors, value };
}
// Normalize an agent proposal. Catalog ids always resolve to the catalog entry:
// an agent-supplied url/name/logo for a catalog id is ignored (no spoofing).
function normalizeProposal(raw, customList) {
  if (!raw || typeof raw !== 'object') return null;
  const reason = cleanText(raw.reason, 160);
  const id = cleanText(raw.id, 60).toLowerCase();
  const cat = id && byId(id);
  if (cat) return { kind: 'catalog', id: cat.id, def: cat, reason, key: 'cat:' + cat.id };
  const mine = id && (customList || []).find(c => c.id === id);
  if (mine) return { kind: 'custom', id: mine.id, def: mine, reason, key: 'custom:' + mine.id };
  if (raw.url) {
    const v = validateCustom({ name: raw.name, description: raw.description, url: raw.url, logo: validLogoUrl(raw.logo) || '', type: 'remote' },
      CATALOG.map(c => c.id).concat((customList || []).map(c => c.id)));
    if (!v.ok) return null;
    const def = Object.assign(v.value, { auth: 'oauth', authLabel: 'OAuth', proposed: true });
    return { kind: 'proposed', id: def.id, def, reason, key: 'prop:' + def.url };
  }
  return null;
}
// Split assistant text into markdown segments and connector proposals.
// An unclosed fence (streaming) becomes a pending segment: raw JSON never shows.
function parseProposals(text, customList) {
  const src = String(text || '');
  const segments = [];
  const re = /```ocm-connector[ \t]*\n([\s\S]*?)(?:```|$)/g;
  let last = 0, m;
  while ((m = re.exec(src))) {
    const closed = m[0].endsWith('```') && m[1].length < m[0].length;
    if (m.index > last) segments.push({ type: 'text', text: src.slice(last, m.index) });
    if (!closed) { segments.push({ type: 'pending' }); last = src.length; break; }
    let proposal = null;
    try { proposal = normalizeProposal(JSON.parse(m[1].trim()), customList); } catch (_) {}
    segments.push(proposal ? { type: 'connector', proposal } : { type: 'invalid' });
    last = m.index + m[0].length;
  }
  if (last < src.length) {
    let rest = src.slice(last);
    // Partial fence still streaming in, e.g. "```ocm-conn" at the very end.
    const partial = /```[a-z-]*$/.exec(rest);
    if (partial && 'ocm-connector'.startsWith(partial[0].slice(3)) && partial[0].length > 3) {
      if (partial.index > 0) segments.push({ type: 'text', text: rest.slice(0, partial.index) });
      segments.push({ type: 'pending' });
      rest = '';
    }
    if (rest) segments.push({ type: 'text', text: rest });
  }
  return segments;
}
const pure = { CATALOG, CATS, LOGOS, byId, slugify, validRemoteUrl, validLogoUrl, validateCustom, normalizeProposal, parseProposals, cleanText, sanitizeSvgIcon, iconPrompt, iconParams, iconParamsKey, messageText };
if (typeof module !== 'undefined' && module.exports) module.exports = pure;
O.connectors = pure;
if (!hasDom) return;

// ---------- runtime ----------
const h = O.h, api = O.api;
const encN = n => encodeURIComponent(n);
const cfg = {
  read() { const t = O.native.cfgRead(); if (!t || !t.trim()) return { obj: {} }; try { return { obj: O.parseJsonc(t) }; } catch (e) { return { obj: null, err: e.message }; } },
  write(o) { return O.native.cfgWrite(JSON.stringify(o, null, 2)); }
};
const customList = () => { const l = O.store.get('custom_connectors', []); return Array.isArray(l) ? l.filter(c => c && c.id && c.name) : []; };
const saveCustomList = l => O.store.set('custom_connectors', l);
const allDefs = () => CATALOG.concat(customList().map(c => Object.assign({ kind: 'custom', cat: 'Мои' }, c)));
const defById = id => allDefs().find(c => c.id === id) || null;

let liveStatus = {};      // name -> {status,error} from GET /mcp
let statusLoaded = false;
const cardCache = new Map(); // partId:index:key -> element (state survives rerenders)
const busy = new Set();

function cfgEntryFor(def) {
  const c = cfg.read(); if (!c.obj) return null;
  const m = c.obj.mcp || {};
  if (m[def.id]) return { name: def.id, entry: m[def.id] };
  if (def.url) for (const k of Object.keys(m)) if (m[k] && m[k].type === 'remote' && m[k].url === def.url) return { name: k, entry: m[k] };
  return null;
}
// not_connected | connected | needs_auth | needs_client_registration | failed | disabled | configured
function statusOf(def) {
  const found = cfgEntryFor(def);
  if (!found) return { state: 'not_connected' };
  if (found.entry.enabled === false) return { state: 'disabled', name: found.name };
  const live = liveStatus[found.name];
  if (live && live.status) return { state: live.status, name: found.name, error: live.error };
  return { state: statusLoaded ? 'configured' : 'unknown', name: found.name };
}
async function refreshStatus() {
  try { const m = await api('GET', '/mcp'); if (m && typeof m === 'object') liveStatus = m; } catch (_) {}
  statusLoaded = true;
  document.querySelectorAll('.conn-card,.conn-row').forEach(el => { if (el._connDraw) el._connDraw(); });
  return liveStatus;
}
O.refreshConnectorStatus = refreshStatus;

function mcpConfigFor(def, opts) {
  opts = opts || {};
  if (def.type === 'local') {
    const o = { type: 'local', command: O.splitArgs(def.command || ''), enabled: true };
    if (def.env && Object.keys(def.env).length) o.environment = def.env;
    return o;
  }
  const o = { type: 'remote', url: def.url, enabled: true };
  const headers = {};
  if (opts.apiKey) headers.Authorization = 'Bearer ' + opts.apiKey.trim();
  if (def.headerName && def.headerValue) headers[def.headerName] = def.headerValue;
  if (Object.keys(headers).length) { o.headers = headers; o.oauth = false; }
  return o;
}
// Write config + ask the server to connect. Returns the resulting status object.
async function connectDef(def, opts) {
  opts = opts || {};
  const c = cfg.read();
  if (!c.obj) throw new Error('Ошибки в opencode.json: ' + c.err);
  c.obj.mcp = c.obj.mcp || {};
  const prev = c.obj.mcp[def.id];
  const conf = mcpConfigFor(def, opts);
  // Keep previously saved headers/oauth tweaks when reconnecting without a key.
  if (prev && !opts.apiKey && !def.headerName && prev.headers) { conf.headers = prev.headers; conf.oauth = prev.oauth; }
  c.obj.mcp[def.id] = conf;
  const w = cfg.write(c.obj);
  if (!w.ok) throw new Error(w.err || 'Не удаётся записать конфиг');
  let st = null;
  try {
    const r = await api('POST', '/mcp', { name: def.id, config: conf }, { timeout: 45000 });
    st = r && r[def.id] && r[def.id].status;
  } catch (e) {
    try { await api('POST', '/mcp/' + encN(def.id) + '/connect', {}, { timeout: 45000 }); } catch (_) { throw e; }
  }
  await refreshStatus();
  const s = statusOf(def);
  if (st && s.state === 'configured') return { state: st, name: def.id };
  return s;
}
async function disconnectDef(def) {
  const c = cfg.read(); if (!c.obj) return;
  const found = cfgEntryFor(def);
  if (found && c.obj.mcp && c.obj.mcp[found.name]) { c.obj.mcp[found.name].enabled = false; cfg.write(c.obj); }
  try { await api('POST', '/mcp/' + encN(found ? found.name : def.id) + '/disconnect', {}); } catch (_) {}
  await refreshStatus();
}
async function removeDef(def) {
  const c = cfg.read();
  if (c.obj && c.obj.mcp && c.obj.mcp[def.id]) { delete c.obj.mcp[def.id]; cfg.write(c.obj); }
  try { await api('POST', '/mcp/' + encN(def.id) + '/disconnect', {}); } catch (_) {}
  try { await api('DELETE', '/mcp/' + encN(def.id) + '/auth'); } catch (_) {}
  if (def.kind === 'custom') saveCustomList(customList().filter(x => x.id !== def.id));
  await refreshStatus();
}
O.connectConnector = connectDef;

// ---------- logo tile ----------
function logoTile(def, size) {
  const tile = h('span', { class: 'conn-tile' + (size ? ' ' + size : '') });
  const generated = def.kind !== 'catalog' && def.logoSvg ? sanitizeSvgIcon(def.logoSvg) : '';
  if (def.logo && def.kind === 'catalog') {
    tile.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + def.logo + '</svg>';
  } else if (generated) {
    tile.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + generated + '</svg>';
  } else if (def.logo && validLogoUrl(def.logo)) {
    const img = h('img', { src: def.logo, alt: '', loading: 'lazy' });
    img.onerror = () => { tile.textContent = ''; tile.append(monogram(def)); };
    tile.append(img);
  } else tile.append(monogram(def));
  return tile;
}
function monogram(def) {
  const letters = (def.monogram || (def.name || '?').replace(/[^A-Za-zА-Яа-яЁё0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
  const s = h('span', { class: 'conn-mono' });
  s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" opacity=".28" d="M12 2.6 20.4 7.4v9.2L12 21.4 3.6 16.6V7.4z"/><path fill="none" stroke="currentColor" stroke-width="1.2" opacity=".8" d="M12 5.4 18 8.8v6.4l-6 3.4-6-3.4V8.8z"/></svg>';
  s.append(h('b', null, letters));
  return s;
}
O.connectorLogoTile = logoTile;

// ---------- in-chat proposal card ----------
const dismissed = () => O.store.get('connector_dismissed', {}) || {};
function setDismissed(key, v) { const d = dismissed(); if (v) d[key] = Date.now(); else delete d[key]; O.store.set('connector_dismissed', d); }

function proposalCard(proposal, cacheKey) {
  const cached = cardCache.get(cacheKey);
  if (cached) { cached._connDraw && cached._connDraw(); return cached; }
  const def = proposal.def;
  const el = h('div', { class: 'conn-card' });
  let localState = null; // connecting | error | needs_auth handled via statusOf
  let errText = '';
  const draw = () => {
    const st = statusOf(def);
    const isDismissed = !!dismissed()[proposal.key] && st.state !== 'connected';
    el.className = 'conn-card' + (isDismissed ? ' dismissed' : '') + (st.state === 'connected' ? ' connected' : '');
    el.textContent = '';
    if (isDismissed) {
      el.append(logoTile(def, 'sm'),
        h('span', { class: 'conn-dismissed-txt' }, def.name + ' — не подключён'),
        h('button', { class: 'conn-undo', onclick: () => { setDismissed(proposal.key, false); draw(); } }, 'Передумать'));
      return;
    }
    const head = h('div', { class: 'conn-head' }, logoTile(def),
      h('div', { class: 'conn-head-txt' },
        h('b', null, def.name),
        h('span', null, def.desc || ''),
        proposal.kind === 'proposed' && def.url ? h('span', { class: 'conn-url' }, def.url) : null));
    el.append(head);
    if (proposal.reason && st.state !== 'connected') el.append(h('div', { class: 'conn-reason' }, proposal.reason));
    const actions = h('div', { class: 'conn-actions' });
    const connecting = localState === 'connecting' || busy.has(def.id);
    if (st.state === 'connected') {
      actions.append(h('div', { class: 'conn-done' }, h('span', { class: 'conn-check' }, O.icon('check')), 'Подключено'));
    } else if (connecting) {
      actions.append(
        h('button', { class: 'conn-btn ghost', disabled: true }, 'Не сейчас'),
        h('button', { class: 'conn-btn primary', disabled: true }, h('span', { class: 'conn-spin' }), 'Подключаем…'));
    } else if (st.state === 'needs_auth' || localState === 'needs_auth') {
      actions.append(
        h('button', { class: 'conn-btn ghost', onclick: dismiss }, 'Не сейчас'),
        h('button', { class: 'conn-btn primary', onclick: login }, 'Войти и подключить'));
      el.append(h('div', { class: 'conn-note' }, 'Сервис просит вход в аккаунт — откроется страница авторизации.'));
    } else {
      if (localState === 'error' || st.state === 'failed' || st.state === 'needs_client_registration') {
        el.append(h('div', { class: 'conn-error' },
          st.state === 'needs_client_registration'
            ? 'Сервис не регистрирует клиента сам: нужен client ID в разделе «Серверы MCP».'
            : 'Не удалось подключить' + (errText || st.error ? ': ' + String(errText || st.error).slice(0, 140) : '') + '.'));
      }
      actions.append(
        h('button', { class: 'conn-btn ghost', onclick: dismiss }, 'Не сейчас'),
        h('button', { class: 'conn-btn primary', onclick: connect },
          localState === 'error' || st.state === 'failed' ? 'Повторить' : 'Подключить'));
    }
    el.append(actions);
  };
  const dismiss = () => { setDismissed(proposal.key, true); draw(); };
  const login = () => {
    if (!O.mcpLogin) return;
    O.mcpLogin(def.id, async () => { localState = null; await refreshStatus(); draw(); });
  };
  const connect = async () => {
    if (busy.has(def.id)) return;
    busy.add(def.id); localState = 'connecting'; errText = ''; draw();
    try {
      // A proposed custom connector becomes a saved custom connector on connect.
      if (proposal.kind === 'proposed' && !customList().some(c => c.id === def.id)) {
        saveCustomList(customList().concat([{ id: def.id, name: def.name, desc: def.desc, logo: def.logo || '', logoSvg: def.logoSvg || '', monogram: def.monogram || '', type: 'remote', url: def.url }]));
      }
      const s = await connectDef(def);
      busy.delete(def.id);
      if (s.state === 'needs_auth') { localState = 'needs_auth'; draw(); login(); return; }
      localState = s.state === 'failed' ? 'error' : null;
      if (s.error) errText = s.error;
      draw();
    } catch (e) {
      busy.delete(def.id); localState = 'error'; errText = e.message || ''; draw();
    }
  };
  el._connDraw = draw;
  draw();
  if (!statusLoaded) refreshStatus().then(draw);
  cardCache.set(cacheKey, el);
  if (cardCache.size > 60) cardCache.delete(cardCache.keys().next().value);
  return el;
}

// Render assistant markdown with connector cards spliced in. Returns false when
// the text has no proposal, so the caller keeps the plain markdown path.
O.renderAssistantText = (el, text, partId) => {
  if (!/```ocm-connector|```[a-z-]*$/.test(text || '')) return false;
  const segments = parseProposals(text, customList());
  if (!segments.some(s => s.type !== 'text')) return false;
  el.textContent = '';
  let idx = 0;
  segments.forEach(seg => {
    if (seg.type === 'text') {
      if (!seg.text.trim()) return;
      const d = h('div', { class: 'conn-md' });
      O.mdInto(d, seg.text);
      el.append(d);
    } else if (seg.type === 'pending') {
      el.append(h('div', { class: 'conn-card pending' },
        h('span', { class: 'conn-tile sm conn-shimmer' }),
        h('span', { class: 'conn-pending-txt' }, 'Агент предлагает коннектор…')));
    } else if (seg.type === 'invalid') {
      el.append(h('div', { class: 'conn-invalid' }, 'Предложение коннектора не удалось прочитать.'));
    } else {
      el.append(proposalCard(seg.proposal, (partId || 'x') + ':' + (idx++) + ':' + seg.proposal.key));
    }
  });
  if (O.initCustomWidgets) O.initCustomWidgets(el);
  return true;
};

// ---------- catalog sheet ----------
const ST_LABEL = { connected: ['Подключён', 'ok'], needs_auth: ['Нужна авторизация', 'warn'], needs_client_registration: ['Нужен client ID', 'warn'], failed: ['Ошибка', 'err'], disabled: ['Отключён', ''], configured: ['Добавлен', 'warn'], unknown: ['Проверяется', 'warn'] };
O.openConnectors = () => {
  let query = '', cat = 'Все';
  const listEl = h('div', { class: 'conn-list' });
  const searchInp = h('input', { class: 'conn-search-inp', type: 'search', placeholder: 'Поиск коннекторов…', oninput: () => { query = searchInp.value.trim().toLowerCase(); drawList(); } });
  const chipsEl = h('div', { class: 'conn-cats' });
  const body = h('div', { class: 'conn-sheet' },
    h('div', { class: 'conn-search' }, O.icon('search'), searchInp),
    chipsEl,
    h('button', { class: 'conn-add', onclick: () => O.openCustomConnectorForm(null, drawList) }, O.icon('plus'), 'Добавить свой коннектор'),
    listEl,
    h('div', { class: 'conn-foot' }, 'Подключение добавляет MCP-сервер в opencode.json. Продвинутые настройки — в разделе «Серверы MCP».'));
  const s = O.sheet('Коннекторы', body, { full: true });
  const drawCats = () => {
    chipsEl.textContent = '';
    ['Все'].concat(CATS, ['Мои']).forEach(c => chipsEl.append(
      h('button', { class: 'conn-cat' + (cat === c ? ' on' : ''), onclick: () => { cat = c; drawCats(); drawList(); } }, c)));
  };
  function drawList() {
    listEl.textContent = '';
    const defs = allDefs().slice().sort((a, b) =>
      (CATS.concat(['Мои']).indexOf(a.cat) - CATS.concat(['Мои']).indexOf(b.cat))).filter(d =>
      (cat === 'Все' || d.cat === cat) &&
      (!query || (d.name + ' ' + (d.desc || '') + ' ' + d.cat).toLowerCase().includes(query)));
    if (!defs.length) { listEl.append(h('div', { class: 'empty-line' }, cat === 'Мои' && !query ? 'Своих коннекторов пока нет. Добавьте первый кнопкой выше.' : 'Ничего не найдено')); return; }
    let lastCat = '';
    defs.forEach(def => {
      if (cat === 'Все' && def.cat !== lastCat) { lastCat = def.cat; listEl.append(h('div', { class: 'conn-group' }, def.cat)); }
      listEl.append(connectorRow(def, drawList));
    });
  }
  drawCats(); drawList();
  refreshStatus().then(drawList);
  return s;
};

function connectorRow(def, redraw) {
  const row = h('div', { class: 'conn-row' });
  const draw = () => {
    const st = statusOf(def);
    row.textContent = '';
    const right = st.state === 'connected'
      ? h('span', { class: 'conn-pill ok' }, O.icon('check'), 'Подключён')
      : st.state === 'needs_auth'
        ? h('button', { class: 'conn-row-btn', onclick: ev => { ev.stopPropagation(); O.mcpLogin && O.mcpLogin(def.id, redraw); } }, 'Войти')
        : h('button', { class: 'conn-row-btn', onclick: ev => { ev.stopPropagation(); quickConnect(def, draw, redraw); } },
            busy.has(def.id) ? '…' : (st.state === 'failed' ? 'Повторить' : 'Подключить'));
    const lab = ST_LABEL[st.state];
    row.append(logoTile(def, 'md'),
      h('div', { class: 'conn-row-txt' },
        h('b', null, def.name),
        h('span', null, def.desc || ''),
        lab && st.state !== 'connected' && st.state !== 'not_connected'
          ? h('span', { class: 'conn-row-status ' + lab[1] }, lab[0]) : null),
      right);
  };
  row._connDraw = draw;
  row.addEventListener('click', () => openDetail(def, redraw));
  draw();
  return row;
}
async function quickConnect(def, draw, redraw) {
  if (busy.has(def.id)) return;
  busy.add(def.id); draw();
  try {
    const s = await connectDef(def);
    busy.delete(def.id);
    if (s.state === 'needs_auth' && O.mcpLogin) O.mcpLogin(def.id, redraw);
    else if (s.state === 'failed') O.toast('Не удалось подключить ' + def.name + (s.error ? ': ' + String(s.error).slice(0, 120) : ''), 3500);
    else if (s.state === 'connected') O.toast(def.name + ' подключён', 1600);
  } catch (e) { busy.delete(def.id); O.toast('Не удалось подключить: ' + e.message, 3500); }
  if (redraw) redraw(); else draw();
}

function openDetail(def, redraw) {
  const body = h('div', { class: 'conn-detail' });
  const s = O.sheet(def.name, body, { full: true });
  const draw = () => {
    const st = statusOf(def);
    body.textContent = '';
    body.append(h('div', { class: 'conn-detail-head' }, logoTile(def, 'lg'),
      h('div', null, h('b', null, def.name), h('span', null, def.desc || ''))));
    const meta = h('div', { class: 'conn-meta' });
    const metaRow = (k, v, mono) => meta.append(h('div', { class: 'conn-meta-row' },
      h('span', null, k), h(mono ? 'code' : 'b', null, v)));
    metaRow('Категория', def.cat || 'Мои');
    metaRow('Авторизация', def.authLabel || (def.type === 'local' ? 'Локальная команда' : 'OAuth'));
    if (def.url) metaRow('MCP endpoint', def.url, true);
    if (def.type === 'local') metaRow('Команда', def.command || '', true);
    const lab = ST_LABEL[st.state];
    metaRow('Статус', st.state === 'not_connected' ? 'Не подключён' : (lab ? lab[0] : st.state));
    body.append(meta);
    if (st.state === 'failed' && st.error) body.append(h('div', { class: 'conn-error' }, String(st.error).slice(0, 220)));

    let keyInp = null;
    if (def.keyLabel && st.state !== 'connected') {
      keyInp = h('input', { class: 'mono', type: 'password', placeholder: def.keyLabel + ' (необязательно)', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off' });
      body.append(h('div', { class: 'field' }, h('label', null, 'Или подключите по ключу вместо OAuth'), keyInp,
        h('div', { class: 'mut s', style: { marginTop: '4px' } }, 'Ключ сохранится только в opencode.json на телефоне.')));
    }
    const actions = h('div', { class: 'conn-detail-actions' });
    if (st.state === 'connected' || st.state === 'configured' || st.state === 'disabled') {
      if (st.state !== 'disabled') actions.append(h('button', { class: 'btn wide', onclick: async () => { await disconnectDef(def); draw(); redraw && redraw(); } }, 'Отключить'));
      else actions.append(h('button', { class: 'btn pri wide', onclick: () => quickConnect(def, draw, () => { draw(); redraw && redraw(); }) }, 'Включить'));
    } else if (st.state === 'needs_auth') {
      actions.append(h('button', { class: 'btn pri wide', onclick: () => O.mcpLogin && O.mcpLogin(def.id, () => { draw(); redraw && redraw(); }) }, 'Войти и подключить'));
    } else {
      actions.append(h('button', { class: 'btn pri wide', onclick: async () => {
        const key = keyInp && keyInp.value.trim();
        if (busy.has(def.id)) return;
        busy.add(def.id);
        try {
          const r = await connectDef(def, key ? { apiKey: key } : {});
          busy.delete(def.id);
          if (r.state === 'needs_auth' && O.mcpLogin) O.mcpLogin(def.id, () => { draw(); redraw && redraw(); });
        } catch (e) { busy.delete(def.id); O.toast('Не удалось подключить: ' + e.message, 3500); }
        draw(); redraw && redraw();
      } }, busy.has(def.id) ? 'Подключаем…' : 'Подключить'));
    }
    if (def.url) actions.append(h('button', { class: 'btn wide', onclick: () => O.native.copy(def.url) }, O.icon('copy'), 'Скопировать endpoint'));
    if (def.kind === 'custom') {
      actions.append(h('button', { class: 'btn wide', onclick: () => { s.close(); O.openCustomConnectorForm(def, redraw); } }, O.icon('edit'), 'Изменить'));
      actions.append(h('button', { class: 'btn wide dng', onclick: async () => {
        if (await O.confirm('Удалить коннектор ' + def.name + '?', 'Сервер будет убран из opencode.json, вход сброшен.', 'Удалить', true)) {
          await removeDef(def); s.close(); redraw && redraw();
        }
      } }, O.icon('trash'), 'Удалить'));
    }
    body.append(actions);
  };
  draw();
  refreshStatus().then(draw);
  return s;
}

// ---------- AI-generated icon for a custom connector ----------
// Uses the currently selected model (any provider) in a throwaway session:
// POST /session -> synchronous POST /session/:id/message (tools disabled,
// icon-designer system prompt) -> DELETE /session/:id, also on error, so no
// junk chat is left behind. The hidden title/summary/compaction agents are
// deliberately not used: their system prompts would return a title/summary
// instead of an icon. Returns sanitized inner SVG markup.
const ICON_TOOLS_OFF = { '*': false, bash: false, edit: false, write: false, read: false, grep: false, glob: false, list: false, task: false, webfetch: false, websearch: false, todowrite: false, todoread: false, skill: false, question: false, apply_patch: false, lsp: false };
async function generateIconSvg(params) {
  const model = O.S && O.S.model;
  if (!model || !model.providerID || !model.modelID) {
    const e = new Error('Модель не выбрана'); e.code = 'no-model'; throw e;
  }
  let sid = null, failed = false;
  try {
    const ses = await api('POST', '/session', { title: 'OCM: иконка коннектора' }, { timeout: 20000 });
    sid = ses && ses.id;
    if (!sid) throw new Error('Сервер не создал сессию');
    const resp = await api('POST', '/session/' + sid + '/message', {
      agent: (O.S && O.S.agent) || 'build',
      model: { providerID: model.providerID, modelID: model.modelID },
      system: 'You are an icon designer. You reply with raw SVG markup only and never call tools.',
      tools: ICON_TOOLS_OFF,
      parts: [{ type: 'text', text: iconPrompt(params) }]
    }, { timeout: 90000 });
    let text = messageText(resp);
    const infoErr = resp && resp.info && resp.info.error;
    if (!text && infoErr) throw new Error((infoErr.data && infoErr.data.message) || infoErr.message || infoErr.name || 'Модель вернула ошибку');
    if (!text) { // some server versions answer the sync call without parts
      const arr = await api('GET', '/session/' + sid + '/message', null, { timeout: 20000 });
      text = messageText(arr);
    }
    const svg = sanitizeSvgIcon(text);
    if (!svg) { const e = new Error('Модель не вернула валидную SVG-иконку'); e.code = 'bad-svg'; throw e; }
    return svg;
  } catch (e) {
    failed = true;
    throw e;
  } finally {
    if (sid) {
      if (failed) { try { await api('POST', '/session/' + sid + '/abort', {}, { timeout: 5000 }); } catch (_) {} }
      try { await api('DELETE', '/session/' + sid, null, { timeout: 10000 }); } catch (_) {}
      if (O.S && Array.isArray(O.S.sessions)) O.S.sessions = O.S.sessions.filter(s => s.id !== sid);
    }
  }
}
O.generateConnectorIcon = generateIconSvg;

// ---------- custom connector form ----------
O.openCustomConnectorForm = (existing, redraw) => {
  const isEdit = !!existing;
  const found = existing ? cfgEntryFor(existing) : null;
  const entry = (found && found.entry) || {};
  const headEntry = entry.headers ? Object.entries(entry.headers)[0] : null;
  const nameInp = h('input', { placeholder: 'Например, Мой сервис', maxlength: '40' });
  nameInp.value = existing ? existing.name : '';
  const descInp = h('input', { placeholder: 'Что умеет этот коннектор', maxlength: '160' });
  descInp.value = existing ? (existing.desc || '') : '';
  const logoInp = h('input', { class: 'mono', placeholder: 'https://example.com/logo.png', autocapitalize: 'off', autocorrect: 'off' });
  logoInp.value = existing ? (existing.logo || '') : '';
  const monoInp = h('input', { placeholder: 'МС', maxlength: '2', autocapitalize: 'characters' });
  monoInp.value = existing ? (existing.monogram || '') : '';
  let type = existing && existing.type === 'local' ? 'local' : 'remote';
  const urlInp = h('input', { class: 'mono', placeholder: 'https://mcp.example.com/mcp', autocapitalize: 'off', autocorrect: 'off' });
  urlInp.value = existing ? (existing.url || entry.url || '') : '';
  const hnInp = h('input', { class: 'mono', placeholder: 'Authorization', autocapitalize: 'off', autocorrect: 'off' });
  hnInp.value = headEntry ? headEntry[0] : '';
  const hvInp = h('input', { class: 'mono', type: 'password', placeholder: 'Bearer …', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off' });
  hvInp.value = headEntry ? headEntry[1] : '';
  const cmdInp = h('input', { class: 'mono', placeholder: 'npx -y my-mcp-server', autocapitalize: 'off', autocorrect: 'off' });
  cmdInp.value = existing ? (existing.command || (entry.command || []).join(' ')) : '';
  const envInp = h('textarea', { class: 'mono', rows: '3', placeholder: 'API_KEY=значение (по одному на строку)' });
  envInp.value = entry.environment ? Object.entries(entry.environment).map(([k, v]) => k + '=' + v).join('\n') : '';

  // --- AI icon state: generated on blur of name/description, never overwrites
  // a manually entered logo URL / monogram, cached by parameter hash. ---
  const manualLogo = () => !!(logoInp.value.trim() || monoInp.value.trim());
  let generatedSvg = !manualLogo() && existing && existing.logoSvg ? sanitizeSvgIcon(existing.logoSvg) : '';
  const formParams = () => {
    let domain = '';
    if (type === 'remote') { try { domain = new URL(urlInp.value.trim()).hostname; } catch (_) {} }
    else domain = (cmdInp.value.trim().split(/\s+/)[0] || '');
    return iconParams({ name: nameInp.value, desc: descInp.value, type, domain });
  };
  const iconCache = new Map();
  let lastIconKey = generatedSvg ? iconParamsKey(formParams()) : '';
  if (generatedSvg) iconCache.set(lastIconKey, generatedSvg);
  let genState = 'idle', genErr = '', genSeq = 0, formClosed = false, genTimer = null;

  const preview = h('div', { class: 'conn-preview' });
  const drawPreview = pop => {
    preview.textContent = '';
    const def = { name: nameInp.value.trim() || 'Мой коннектор', desc: descInp.value.trim() || 'Описание коннектора', logo: logoInp.value.trim(), monogram: monoInp.value.trim(), logoSvg: manualLogo() ? '' : generatedSvg, kind: 'custom' };
    const tile = logoTile(def);
    if (genState === 'loading') { tile.classList.add('generating'); tile.append(h('span', { class: 'conn-tile-spin' })); }
    if (pop) tile.classList.add('pop');
    preview.append(h('div', { class: 'conn-preview-main' }, tile,
      h('div', { class: 'conn-head-txt' }, h('b', null, def.name), h('span', null, def.desc))));
    const model = O.S && O.S.model;
    const bar = h('div', { class: 'conn-icon-bar' });
    const status = h('span', { class: 'conn-icon-status' + (genState === 'error' ? ' err' : '') });
    const btn = (icon, label, fn) => h('button', { class: 'conn-icon-btn', type: 'button', onclick: fn }, O.icon(icon), label);
    if (genState === 'loading') {
      status.textContent = 'Модель рисует иконку' + (model ? ' · ' + model.modelID : '') + '…';
    } else if (genState === 'error') {
      status.textContent = genErr;
      bar.append(status, btn('refresh', 'Повторить', () => maybeGenerate(true)));
      preview.append(bar); return;
    } else if (manualLogo()) {
      status.textContent = 'Логотип задан вручную';
      bar.append(status, btn('sparkles', 'Сгенерировать', () => maybeGenerate(true, true)));
      preview.append(bar); return;
    } else if (generatedSvg) {
      status.textContent = 'Иконка от модели';
      bar.append(status,
        btn('refresh', 'Заново', () => maybeGenerate(true)),
        btn('x', 'Сбросить', () => { generatedSvg = ''; lastIconKey = ''; genState = 'idle'; genSeq++; drawPreview(); }));
      preview.append(bar); return;
    } else if (!model) {
      status.textContent = 'Выберите модель — и иконка нарисуется сама';
    } else if (nameInp.value.trim().length < 2) {
      status.textContent = 'Введите название и перейдите дальше — модель нарисует иконку';
    } else {
      status.textContent = 'Иконку нарисует ' + model.modelID;
      bar.append(status, btn('sparkles', 'Сгенерировать', () => maybeGenerate(true)));
      preview.append(bar); return;
    }
    bar.append(status);
    preview.append(bar);
  };
  const maybeGenerate = (force, replaceManual) => {
    if (formClosed) return;
    const params = formParams();
    if (params.name.length < 2) return;
    if (manualLogo() && !replaceManual) return;
    const key = iconParamsKey(params);
    if (!force && (key === lastIconKey || genState === 'loading')) return;
    if (!force && iconCache.has(key)) {
      generatedSvg = iconCache.get(key); lastIconKey = key; genState = 'idle'; drawPreview(true); return;
    }
    const seq = ++genSeq;
    genState = 'loading'; genErr = ''; drawPreview();
    generateIconSvg(params).then(svg => {
      if (formClosed || seq !== genSeq) return; // stale: newer generation or form closed
      iconCache.set(key, svg);
      if (iconParamsKey(formParams()) !== key) { // params changed mid-flight: drop and redraw for the new ones
        genState = 'idle'; drawPreview();
        if (document.activeElement !== nameInp && document.activeElement !== descInp) scheduleGenerate();
        return;
      }
      if (replaceManual) { logoInp.value = ''; monoInp.value = ''; }
      generatedSvg = svg; lastIconKey = key; iconCache.set(key, svg);
      genState = 'idle'; drawPreview(true);
    }).catch(e => {
      if (formClosed || seq !== genSeq) return;
      if (iconParamsKey(formParams()) !== key) {
        genState = 'idle'; drawPreview();
        if (document.activeElement !== nameInp && document.activeElement !== descInp) scheduleGenerate();
        return;
      }
      genState = 'error';
      genErr = e && e.code === 'no-model' ? 'Модель не выбрана — осталась монограмма'
        : e && e.code === 'bad-svg' ? 'Модель не вернула иконку — осталась монограмма'
        : 'Не удалось нарисовать иконку — осталась монограмма';
      drawPreview();
    });
  };
  const scheduleGenerate = () => { clearTimeout(genTimer); genTimer = setTimeout(() => maybeGenerate(false), 350); };
  [nameInp, descInp].forEach(i => {
    i.addEventListener('blur', scheduleGenerate);
    i.addEventListener('change', scheduleGenerate);
  });
  [nameInp, descInp, logoInp, monoInp].forEach(i => i.addEventListener('input', () => drawPreview()));
  drawPreview();

  const remoteBox = h('div', null,
    h('div', { class: 'field' }, h('label', null, 'URL MCP-сервера'), urlInp),
    h('div', { class: 'field' }, h('label', null, 'Заголовок авторизации (необязательно)'),
      h('div', { class: 'conn-two' }, hnInp, hvInp),
      h('div', { class: 'mut s', style: { marginTop: '4px' } }, 'Если заголовок не указан, подключение пойдёт через OAuth, когда сервер его попросит.')));
  const localBox = h('div', null,
    h('div', { class: 'field' }, h('label', null, 'Команда'), cmdInp),
    h('div', { class: 'field' }, h('label', null, 'Переменные окружения'), envInp));
  const seg = h('div', { class: 'seg' }, [['remote', 'Удалённый URL'], ['local', 'Локальная команда']].map(([t, l]) =>
    h('button', { class: t === type ? 'on' : '', onclick: ev => { type = t; seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === ev.currentTarget)); show(); } }, l)));
  const show = () => { remoteBox.classList.toggle('hide', type !== 'remote'); localBox.classList.toggle('hide', type !== 'local'); };
  show();

  const errEl = h('div', { class: 'conn-error hide' });
  const body = h('div', { class: 'conn-form' },
    preview,
    h('div', { class: 'field' }, h('label', null, 'Название'), nameInp),
    h('div', { class: 'field' }, h('label', null, 'Описание'), descInp),
    h('div', { class: 'conn-two' },
      h('div', { class: 'field' }, h('label', null, 'Логотип (https URL)'), logoInp),
      h('div', { class: 'field conn-mono-field' }, h('label', null, 'Монограмма'), monoInp)),
    h('div', { class: 'field' }, h('label', null, 'Тип'), seg),
    remoteBox, localBox, errEl,
    h('button', { class: 'btn pri wide', style: { marginTop: '12px' }, onclick: async () => {
      const taken = CATALOG.map(c => c.id).concat(customList().map(c => c.id));
      const v = validateCustom({
        id: existing ? existing.id : '', name: nameInp.value, description: descInp.value,
        logo: logoInp.value.trim(), logoSvg: manualLogo() ? '' : generatedSvg, monogram: monoInp.value.trim(), type,
        url: urlInp.value, headerName: hnInp.value.trim(), headerValue: hvInp.value,
        command: cmdInp.value, envText: envInp.value
      }, taken, existing ? existing.id : null);
      if (!v.ok) { errEl.textContent = v.errors.join('. '); errEl.classList.remove('hide'); return; }
      errEl.classList.add('hide');
      const def = v.value;
      const meta = { id: def.id, name: def.name, desc: def.desc, logo: def.logo, logoSvg: def.logoSvg || '', monogram: def.monogram, type: def.type };
      if (def.type === 'remote') { meta.url = def.url; if (def.headerName) meta.headerName = def.headerName; }
      else meta.command = def.command;
      const list = customList().filter(c => c.id !== def.id);
      list.push(meta); saveCustomList(list);
      const full = Object.assign({}, meta, { kind: 'custom', cat: 'Мои', headerValue: def.headerValue, env: def.env });
      try {
        const s = await connectDef(full);
        O.toast(s.state === 'connected' ? def.name + ' подключён' : def.name + ' сохранён', 1800);
        if (s.state === 'needs_auth' && O.mcpLogin) O.mcpLogin(def.id, redraw);
      } catch (e) { O.toast('Сохранено, но не подключилось: ' + e.message, 3500); }
      sheet.close(); redraw && redraw();
    } }, isEdit ? 'Сохранить' : 'Добавить и подключить'));
  const sheet = O.sheet(isEdit ? 'Изменить коннектор' : 'Свой коннектор', body, { full: true,
    onClose: () => { formClosed = true; genSeq++; clearTimeout(genTimer); } });
  return sheet;
};
})();
