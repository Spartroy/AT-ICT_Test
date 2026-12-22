import { useLayoutEffect } from 'react';
import '../styles/liquid.css';

// The pill's leading edge springs ahead (a touch of overshoot) while the trailing edge lags and settles smoothly,
// so it stretches and then pulls together like a drop of liquid.
const LEAD = '0.42s cubic-bezier(0.3, 1.35, 0.5, 1)';
const TRAIL = '0.78s cubic-bezier(0.22, 1, 0.36, 1)';
const MID = '0.55s cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Liquid "tap pill" for any row of items. The host's direct children are the items; the one matching `selector`
 * is the active item. One pill element is added to the host and slides to the active item.
 *
 *   const ref = useRef(null);
 *   useLiquidPill(ref, '.on', [value]);
 *
 * opts.line: draw a thin underline instead of a filled pill (site header links).
 */
export default function useLiquidPill(ref, selector, deps = [], opts = {}) {
  const { line = false } = opts;
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return undefined;
    let pill = host.querySelector(':scope > .lq-pill');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'lq-pill';
      pill.setAttribute('aria-hidden', 'true');
      host.insertBefore(pill, host.firstChild);
    }
    host.classList.add('lq-host');
    if (line) host.classList.add('lq-line');
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const place = () => {
      const on = [...host.children].find(c => c !== pill && c.matches(selector));
      if (!on || !on.offsetWidth) {
        pill.style.opacity = '0';
        pill._rect = null;
        host.classList.remove('lq-ready');
        return;
      }
      let x = on.offsetLeft;
      let y = on.offsetTop;
      let w = on.offsetWidth;
      let h = on.offsetHeight;
      const cs = getComputedStyle(on);
      if (line) { x += 14; w -= 28; y += h - 5; h = 2; }
      const rect = { x, y, w, h };
      const prev = pill._rect;
      if (prev && !reduce) {
        const dx = x + w / 2 - (prev.x + prev.w / 2);
        const dy = y + h / 2 - (prev.y + prev.h / 2);
        const horiz = Math.abs(dx) > 1;
        const vert = Math.abs(dy) > 1;
        const left = !horiz ? MID : dx < 0 ? LEAD : TRAIL;
        const right = !horiz ? MID : dx > 0 ? LEAD : TRAIL;
        const top = !vert ? MID : dy < 0 ? LEAD : TRAIL;
        const bottom = !vert ? MID : dy > 0 ? LEAD : TRAIL;
        pill.style.transition = `left ${left}, right ${right}, top ${top}, bottom ${bottom}, opacity 0.2s`;
      } else {
        pill.style.transition = 'none';
      }
      pill.style.left = `${x}px`;
      pill.style.right = `${host.clientWidth - (x + w)}px`;
      pill.style.top = `${y}px`;
      pill.style.bottom = `${host.clientHeight - (y + h)}px`;
      pill.style.opacity = '1';
      if (!line) pill.style.borderRadius = cs.borderRadius;
      const accent = cs.getPropertyValue('--pc').trim();
      if (accent) pill.style.setProperty('--lq-bg', accent);
      pill._rect = rect;
      host.classList.add('lq-ready');
    };

    place();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    if (ro) { ro.observe(host); [...host.children].forEach(c => { if (c !== pill) ro.observe(c); }); }
    window.addEventListener('resize', place);
    if (document.fonts?.ready) document.fonts.ready.then(place);
    return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', place); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
