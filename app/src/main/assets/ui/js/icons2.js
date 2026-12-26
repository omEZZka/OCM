// Extra SVG icons and the file-type badge used by the attachment panel.
(function () {
const O = window.OCM;
const X = {
  filePlus: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M12 11.5v5M9.5 14h5"/>',
  upDir: '<path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/>',
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z"/>',
  card: '<rect x="3.5" y="6" width="17" height="12" rx="2.2"/><path d="M7 10h5M7 14h3"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  slash: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  link: '<path d="M9.5 14.5a3.5 3.5 0 005 0l3-3a3.5 3.5 0 00-5-5l-1 1M14.5 9.5a3.5 3.5 0 00-5 0l-3 3a3.5 3.5 0 005 5l1-1"/>',
  wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3"/>',
  micOff: '<rect x="9" y="3.5" width="6" height="10.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0010.2 5.3M18.5 11.5a6.4 6.4 0 01-.4 2.2M12 18v3M4 4l16 16"/>',
  unlink: '<path d="M10 14a4 4 0 005.6 0l2.8-2.8a4 4 0 00-5.6-5.6L11.5 6.9M14 10a4 4 0 00-5.6 0l-2.8 2.8a4 4 0 005.6 5.6l1.3-1.3"/>'
};
const base = O.icon;
O.icon = (n, c) => {
  if (!X[n]) return base(n, c);
  const s = document.createElement('span');
  s.className = 'ic' + (c ? ' ' + c : '');
  s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + X[n] + '</svg>';
  return s;
};

const CATS = {
  arc: 'zip rar 7z tar gz tgz bz2 xz zst apk aab jar war',
  code: 'js mjs cjs jsx ts tsx py pyw go rs c h cc cpp hpp cs java kt kts rb php sh bash zsh lua swift sql dart vue svelte html htm css scss gradle',
  data: 'json jsonc yaml yml toml xml csv tsv ini env db sqlite lock',
  doc: 'md mdx txt pdf doc docx rtf log odt epub',
  img: 'png jpg jpeg gif webp svg bmp ico heic avif tiff',
  aud: 'mp3 wav ogg flac m4a aac opus',
  vid: 'mp4 mkv mov webm avi 3gp',
  bin: 'exe dll so bin dat o a obj dex iso img'
};
const EXT2CAT = {};
for (const k in CATS) CATS[k].split(' ').forEach(e => { EXT2CAT[e] = k; });
O.fileCat = name => EXT2CAT[O.ext(name)] || 'misc';

// Detailed monochrome file badge: folded document with a per-type glyph
// (code brackets, image mountains, waveform, zipper, braces...) in the UI palette.
const FB_GLYPH = {
  code: '<path d="M12.5 12.5 9 15.5l3.5 3M19.5 12.5l3.5 3-3.5 3M17.4 11l-2.8 9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  img: '<circle cx="12.4" cy="13.4" r="1.7" fill="currentColor"/><path d="M7.5 21.5 12 16l2.6 2.8 2-2.1 4.4 4.8z" fill="currentColor" opacity=".85"/>',
  aud: '<path d="M9 14.5v3M12.5 12v8M16 13.8v4.4M19.5 15.2v1.6M23 14.2v3.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  vid: '<rect x="8" y="12.4" width="16" height="9.6" rx="2.2" fill="currentColor" opacity=".28"/><path d="M14.6 14.8v4.8l4.2-2.4z" fill="currentColor"/>',
  arc: '<path d="M14.6 8.6h2.8M14.6 11.4h2.8M14.6 14.2h2.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="14.2" y="16.4" width="3.6" height="5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  data: '<path d="M13.4 11.8c-1.8 0-2 .9-2 2.2v1.4c0 1-.5 1.6-1.6 1.6 1.1 0 1.6.6 1.6 1.6V20c0 1.3.2 2.2 2 2.2M18.6 11.8c1.8 0 2 .9 2 2.2v1.4c0 1 .5 1.6 1.6 1.6-1.1 0-1.6.6-1.6 1.6V20c0 1.3-.2 2.2-2 2.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  doc: '<path d="M10 13.4h12M10 16.8h12M10 20.2h7.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity=".85"/>',
  bin: '<rect x="11" y="12.4" width="10" height="9" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="14.2" y="15.4" width="3.6" height="3" rx="0.8" fill="currentColor"/><path d="M13.4 12.4V10M18.6 12.4V10M13.4 23.8v-2.4M18.6 23.8v-2.4M11 15H8.6M11 18.8H8.6M23.4 15H21M23.4 18.8H21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  misc: '<path d="M10 13.4h12M10 16.8h12M10 20.2h7.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity=".85"/>'
};
O.fileBadge = (name, isDir) => {
  const s = document.createElement('span');
  if (isDir) {
    s.className = 'fb fb-dir';
    s.innerHTML = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 9a2 2 0 012-2h6l3 3h11a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2z" fill="currentColor" fill-opacity=".12"/><path d="M4 13h24" stroke-opacity=".45"/></svg>';
    return s;
  }
  const ext = O.ext(name);
  const label = (ext || 'file').slice(0, 4).toUpperCase();
  const cat = O.fileCat(name);
  s.className = 'fb fb-' + cat;
  s.innerHTML = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">' +
    '<path d="M8 3h10.5L26 10.5V27a2 2 0 01-2 2H8a2 2 0 01-2-2V5a2 2 0 012-2z" fill="currentColor" fill-opacity=".08"/>' +
    '<path d="M18.5 3v6a1.5 1.5 0 001.5 1.5h6" fill="currentColor" fill-opacity=".18"/>' +
    (FB_GLYPH[cat] || FB_GLYPH.misc) +
    '<text x="16" y="27.6" text-anchor="middle" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="' + (label.length > 3 ? 5.2 : 6) + '" font-weight="700" letter-spacing=".6" fill="currentColor" stroke="none" opacity=".75">' + label.replace(/[<>&]/g, '') + '</text></svg>';
  return s;
};
})();
