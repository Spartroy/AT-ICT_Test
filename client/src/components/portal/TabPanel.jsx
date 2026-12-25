import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import '../../styles/tabpanel.css';

/**
 * Content swap for a row of tabs, one step after the other:
 *  1. The old tab stays on screen while the new one mounts hidden and loads (anything that renders the portal
 *     <Loading/> holds the swap), so the area never flashes empty.
 *  2. The old tab fades out.
 *  3. The new tab fades in. The two are never visible together.
 *
 *   <TabPanel value={tab}>{...content for the tab...}</TabPanel>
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

const MAX_WAIT = 1500;
const OUT_MS = 130; // the same as --mo-out

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function TabPanel({ value, className = '', children }) {
  const [cur, setCur] = useState(value);
  const [old, setOld] = useState(null);
  const [phase, setPhase] = useState('still'); // still | wait (old on screen) | out (old fading) | in
  const nodeRef = useRef(children);
  const holds = useRef(0);
  const waiting = useRef(false);
  const timers = useRef([]);

  if (value !== cur) {
    // If the last pick never made it on screen, the tab still showing stays as the old one
    const unseen = old && (phase === 'wait' || phase === 'out');
    const showing = unseen ? old : { key: cur, node: nodeRef.current };
    const back = showing.key === value;
    setOld(back ? null : showing);
    setCur(value);
    setPhase(back ? 'still' : 'wait');
  }
  useEffect(() => { nodeRef.current = children; });

  const clear = () => { waiting.current = false; timers.current.forEach(clearTimeout); timers.current = []; };
  const release = useCallback(() => {
    clear();
    setPhase('out');
    timers.current.push(setTimeout(() => { setOld(null); setPhase('in'); }, reducedMotion() ? 0 : OUT_MS));
  }, []);

  const ctx = useMemo(() => ({
    hold: () => { holds.current += 1; },
    unhold: () => { holds.current = Math.max(0, holds.current - 1); if (waiting.current && holds.current === 0) release(); }
  }), [release]);

  // Once the new content has mounted, swap right away unless something in it is still loading.
  useLayoutEffect(() => {
    if (phase !== 'wait') return undefined;
    clear();
    const raf = requestAnimationFrame(() => {
      if (holds.current === 0) { release(); return; }
      waiting.current = true;
      timers.current.push(setTimeout(release, MAX_WAIT));
    });
    return () => cancelAnimationFrame(raf);
  }, [cur, phase, release]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Both layers are keyed by their tab and built the same way, so the old one stays the very same component:
  // it is not mounted again, does not reload and keeps what was on screen.
  const layer = (key, node, isOld) => (
    <div
      key={`tab-${key}`}
      className={`tpl-layer ${isOld ? (phase === 'out' ? 'tpl-old tpl-exit' : 'tpl-old') : phase === 'wait' || phase === 'out' ? 'tpl-held' : phase === 'in' ? 'tpl-enter' : ''}`}
      aria-hidden={isOld || undefined}
      ref={el => { if (el) el.toggleAttribute('inert', isOld); }}
    >
      <HoldContext.Provider value={isOld ? null : ctx}>{node}</HoldContext.Provider>
    </div>
  );
  return (
    <div className={`tpl ${className}`}>
      {old && layer(old.key, old.node, true)}
      {layer(cur, children, false)}
    </div>
  );
}
