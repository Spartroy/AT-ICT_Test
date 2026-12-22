import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import '../../styles/tabpanel.css';

/**
 * Animated content swap for a row of tabs.
 *  1. Direction-aware slide + fade: content enters from the side of the tab you tapped (order = the tab ids in order).
 *  2. Staggered cascade: the first rows / cards of the new content rise in one after another.
 *  3. Keep previous content: the old tab stays on screen, dimmed, while the new one loads (anything that renders the
 *     portal <Loading/> holds the swap), so the area never flashes empty.
 *
 *   <TabPanel value={tab} order={tabs.map(t => t.id)}>{...content for the tab...}</TabPanel>
 */
const HoldContext = createContext(null);

/** Call from a loading state: while mounted, the surrounding TabPanel keeps showing the previous tab. */
export function useTabHold(active = true) {
  const ctx = useContext(HoldContext);
  useLayoutEffect(() => {
    if (!ctx || !active) return undefined;
    ctx.hold();
    return ctx.unhold;
  }, [ctx, active]);
}

const ROWS = '.lrow, tbody tr, li, .tn, .srow, .qrow, .row';
const CARDS = '.card, .stat, .st';
const MAX_STAGGER = 14;
const MAX_WAIT = 1500;
const EXIT_MS = 240;

function tagStagger(layer) {
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!layer || reduce) return;
  let i = 0;
  layer.querySelectorAll(`${ROWS}, ${CARDS}`).forEach(el => {
    if (i >= MAX_STAGGER) return;
    if (el.matches(CARDS) && el.querySelector(ROWS)) return; // its rows animate instead
    if (el.parentElement && el.parentElement.closest(`${ROWS}`) && layer.contains(el.parentElement.closest(ROWS))) return; // nested row
    el.style.setProperty('--tpl-i', i);
    el.classList.add('tpl-s');
    i += 1;
  });
}

export default function TabPanel({ value, order = [], className = '', children }) {
  const [cur, setCur] = useState({ key: value, dir: 1 });
  const [old, setOld] = useState(null);
  const [phase, setPhase] = useState('still'); // still | held | enter
  const nodeRef = useRef(children);
  const layerRef = useRef(null);
  const holds = useRef(0);
  const waiting = useRef(false);
  const timers = useRef([]);

  // Tab changed: keep the old content on screen and mount the new content hidden next to it.
  if (value !== cur.key) {
    const a = order.indexOf(cur.key);
    const b = order.indexOf(value);
    const dir = a >= 0 && b >= 0 && b < a ? -1 : 1;
    setOld({ key: cur.key, node: nodeRef.current });
    setCur({ key: value, dir });
    setPhase('held');
  }
  useEffect(() => { nodeRef.current = children; });

  const release = useCallback(() => {
    waiting.current = false;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    tagStagger(layerRef.current);
    setPhase('enter');
    timers.current.push(setTimeout(() => setOld(null), EXIT_MS));
  }, []);

  const ctx = useMemo(() => ({
    hold: () => { holds.current += 1; },
    unhold: () => { holds.current = Math.max(0, holds.current - 1); if (waiting.current && holds.current === 0) release(); }
  }), [release]);

  // Once the new content has mounted, swap right away unless something in it is still loading.
  useLayoutEffect(() => {
    if (phase !== 'held') return undefined;
    const raf = requestAnimationFrame(() => {
      if (holds.current === 0) { release(); return; }
      waiting.current = true;
      timers.current.push(setTimeout(release, MAX_WAIT));
    });
    return () => cancelAnimationFrame(raf);
  }, [cur.key, phase, release]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const holdingOld = old && phase === 'held';
  return (
    <div className={`tpl ${className}`} style={{ '--tpl-d': cur.dir }}>
      {old && (
        <div
          key={`old-${old.key}`}
          className={`tpl-layer tpl-old ${holdingOld ? 'tpl-dim' : 'tpl-exit'}`}
          aria-hidden="true"
          ref={el => { if (el) el.setAttribute('inert', ''); }}
        >
          {old.node}
        </div>
      )}
      <div key={`cur-${cur.key}`} ref={layerRef} className={`tpl-layer tpl-new ${phase === 'held' ? 'tpl-held' : phase === 'enter' ? 'tpl-enter' : ''}`}>
        <HoldContext.Provider value={ctx}>{children}</HoldContext.Provider>
      </div>
    </div>
  );
}
