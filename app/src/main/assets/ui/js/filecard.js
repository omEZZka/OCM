// File card for the chat: the first lines of a text file are visible, a tap opens the full viewer at that line.
// Images keep using O.renderMediaCard; everything else comes here.
(function () {
const O = window.OCM, h = O.h;
const IMG = /\.(png|jpe?g|webp|gif|bmp|avif|ico)$/i;
O.isImagePath = s => IMG.test(String(s || '').split(/[?#]/)[0]);

const toAbs = raw => {
  let p = String(raw || '').trim().replace(/^file:\/\//i, '');
  try { p = decodeURIComponent(p); } catch (_) {}
  p = p.split(/[?#]/)[0];
  if (!p) return '';
  if (!p.startsWith('/')) p = ((O.S && O.S.dir) || '/root').replace(/\/+$/, '') + '/' + p.replace(/^\.\//, '');
  return p;
};
const shortDir = p => O.dirname(p).replace(/^\/storage\/emulated\/0/, '/sdcard').replace(/^\/root/, '~');
const plural = n => {
  const a = n % 10, b = n % 100;
  return n + (a === 1 && b !== 11 ? ' строка' : (a >= 2 && a <= 4 && (b < 10 || b >= 20)) ? ' строки' : ' строк');
};

// Open the full viewer and scroll to a line (1-based).
O.openFileAt = (abs, line) => {
  O.openFile(abs);
  if (!line || line < 2) return;
  let tries = 0;
  const iv = setInterval(() => {
    tries++;
    const rows = document.querySelectorAll('.code-view .ln');
    if (rows.length >= line) {
      clearInterval(iv);
      const r = rows[line - 1];
      r.classList.add('hit');
      r.scrollIntoView({ block: 'center' });
    } else if (tries > 40) clearInterval(iv);
  }, 60);
};

O.renderFileCard = opts => {
  opts = opts || {};
  const abs = toAbs(opts.path || opts.rawSrc);
  const name = opts.filename || O.basename(abs) || 'file';
  const maxLines = opts.compact ? 5 : 8;
  const meta = h('span', null, shortDir(abs));
  const body = h('div', { class: 'fcard-b' });
  const card = h('div', { class: 'fcard' + (opts.compact ? ' compact' : ''), title: abs },
    h('button', { class: 'fcard-h', onclick: () => O.openFileAt(abs) },
      O.fileBadge ? O.fileBadge(name, false) : O.fileIcon(name),
      h('span', { class: 'fcard-t' }, h('b', null, name), meta),
      O.icon('chevR')),
    body);

  const fill = () => {
    let r;
    try { r = O.native.readText(abs); } catch (_) { r = { ok: false }; }
    if (!r || !r.ok) {
      body.append(h('div', { class: 'fcard-note' }, r && r.err === 'File is too large' ? 'Файл больше 2 МБ, откроется целиком по нажатию' : 'Файл недоступен: ' + ((r && r.err) || 'не найден')));
      return;
    }
    const text = r.text || '';
    if (text.indexOf('\u0000') >= 0) { body.append(h('div', { class: 'fcard-note' }, 'Бинарный файл')); return; }
    const all = text.split('\n');
    if (all.length && all[all.length - 1] === '') all.pop();
    meta.textContent = plural(all.length) + '  ·  ' + shortDir(abs);
    if (!all.length) { body.append(h('div', { class: 'fcard-note' }, 'Файл пустой')); return; }
    const shown = all.slice(0, maxLines);
    let hl;
    try { hl = O.codeLines(shown.join('\n'), O.langOf(abs)); } catch (_) { hl = shown.map(O.esc); }
    hl.forEach((l, i) => body.append(h('button', { class: 'fcard-l', onclick: () => O.openFileAt(abs, i + 1) },
      h('i', null, i + 1), h('span', { html: l || ' ' }))));
    if (all.length > shown.length) body.append(h('button', { class: 'fcard-more', onclick: () => O.openFileAt(abs, shown.length + 1) },
      'Ещё ' + plural(all.length - shown.length) + ', открыть файл целиком'));
  };
  setTimeout(fill, 0);
  return card;
};
})();
