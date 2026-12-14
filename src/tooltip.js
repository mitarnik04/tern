'use strict';

// Tooltips in Tern's own look instead of the native Windows ones. Elements keep using `title`, set in
// markup or later from code; on hover it moves to data-tip, so the native tooltip never shows. The
// first tooltip waits a moment, the next ones follow right away while you move along a toolbar.
(() => {
  const tip = document.createElement('div');
  tip.id = 'tooltip';
  tip.setAttribute('role', 'tooltip');
  document.body.appendChild(tip);

  const DELAY = 450;
  let target = null;
  let timer = 0;
  let warmUntil = 0;

  function hide() {
    clearTimeout(timer);
    target = null;
    if (tip.classList.contains('show')) {
      tip.classList.remove('show');
      warmUntil = performance.now() + 400;
    }
  }

  function show() {
    if (!target?.isConnected || !target.dataset.tip) return;
    tip.textContent = target.dataset.tip;
    tip.style.left = '0px';
    tip.style.top = '0px';
    const r = target.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const below = r.bottom + 6 + h <= innerHeight - 8;
    tip.dataset.side = below ? 'below' : 'above';
    tip.style.left = `${Math.round(Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8))}px`;
    tip.style.top = `${Math.round(below ? r.bottom + 6 : r.top - 6 - h)}px`;
    tip.classList.add('show');
  }

  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest?.('[title], [data-tip]');
    if (el === target) return;
    if (el?.hasAttribute('title')) {
      const text = el.getAttribute('title');
      el.removeAttribute('title');
      if (text) el.dataset.tip = text;
      else delete el.dataset.tip;
      // icon-only buttons were named by their title
      if (text && !el.hasAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', text);
    }
    hide();
    if (!el?.dataset.tip) return;
    target = el;
    timer = setTimeout(show, performance.now() < warmUntil ? 0 : DELAY);
  });
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) hide(); });
  for (const ev of ['mousedown', 'wheel', 'keydown']) document.addEventListener(ev, hide, true);
  window.addEventListener('blur', hide);
})();
