// Один общий индикатор прокрутки для всего приложения: тонкая стеклянная полоска у правого края
// того контейнера, который сейчас листают. Появляется при прокрутке, плавно гаснет через секунду.
// Системные полосы скрыты (CSS), поэтому нигде не торчат «серые палки».
(() => {
  const O = window.OCM;
  const rail = document.createElement('i');
  rail.className = 'lc-rail';
  rail.setAttribute('aria-hidden', 'true');
  rail.append(document.createElement('b'));
  const thumb = rail.firstChild;
  let hideT = 0, raf = 0, cur = null;
  const mount = () => { if (!rail.isConnected) document.body.append(rail); };
  function draw() {
    raf = 0;
    const el = cur; if (!el || !el.isConnected) return;
    const vh = el.clientHeight, sh = el.scrollHeight;
    if (sh <= vh + 4) { rail.classList.remove('on'); return; }
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    // отступы контейнера уходят под шапку и панель ввода: ползунок туда не заезжает
    const top = Math.max(r.top + (parseFloat(cs.paddingTop) || 0), 0) + 6;
    const bottom = Math.min(r.bottom - (parseFloat(cs.paddingBottom) || 0), innerHeight) - 6;
    const track = Math.max(40, bottom - top);
    const th = Math.max(34, Math.min(track, track * vh / sh));
    const p = Math.min(1, Math.max(0, el.scrollTop / (sh - vh)));
    thumb.style.height = th + 'px';
    rail.style.transform = 'translate3d(' + (Math.min(r.right, innerWidth) - 7) + 'px,' + (top + (track - th) * p) + 'px,0)';
    rail.classList.add('on');
    clearTimeout(hideT);
    hideT = setTimeout(() => rail.classList.remove('on'), 900);
  }
  document.addEventListener('scroll', e => {
    const t = e.target;
    if (!(t instanceof Element) || t === document.documentElement) return;
    if (t.scrollHeight <= t.clientHeight + 4) return;
    if (t.classList && (t.classList.contains('no-rail') || t.matches('textarea,input'))) return;
    mount(); cur = t;
    if (!raf) raf = requestAnimationFrame(draw);
  }, { capture: true, passive: true });
  O.rail = draw;
})();
