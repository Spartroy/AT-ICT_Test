import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

const CLOSE_MS = 150;

/**
 * "⋯" button with an origin-aware menu: the panel grows out of the button (its transform-origin is the corner nearest the
 * trigger) and flips above the button when there is no room below. Items: [{ label, onClick, danger?, hidden? }].
 */
export default function OriginMenu({ label, items, className = '' }) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [up, setUp] = useState(false);
  const wrap = useRef(null);
  const panel = useRef(null);
  const btn = useRef(null);
  const visible = items.filter(i => i && !i.hidden);

  const close = useCallback((refocus = false) => {
    setClosing(true);
    setTimeout(() => { setOpen(false); setClosing(false); }, CLOSE_MS);
    if (refocus) btn.current?.focus();
  }, []);

  // Decide above/below from the space around the button, then focus the first item.
  useLayoutEffect(() => {
    if (!open || !wrap.current || !panel.current) return;
    const r = wrap.current.getBoundingClientRect();
    const h = panel.current.offsetHeight;
    const below = window.innerHeight - r.bottom;
    setUp(below < h + 16 && r.top > below);
  }, [open]);
  useEffect(() => {
    if (open) panel.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!wrap.current?.contains(e.target)) close(); };
    const key = (e) => { if (e.key === 'Escape') close(true); };
    document.addEventListener('mousedown', away);
    document.addEventListener('touchstart', away, { passive: true });
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('touchstart', away); document.removeEventListener('keydown', key); };
  }, [open, close]);

  const onPanelKey = (e) => {
    const els = [...panel.current.querySelectorAll('button')];
    const i = els.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length].focus(); }
    if (e.key === 'Tab') close();
  };

  if (!visible.length) return null;
  return (
    <div className={`om-wrap ${className}`} ref={wrap}>
      <button ref={btn} type="button" className="ib sm" aria-label={label} aria-haspopup="menu" aria-expanded={open && !closing} onClick={() => (open ? close() : setOpen(true))}>
        <MoreHorizontal className="i" aria-hidden="true" />
      </button>
      {open && (
        <div ref={panel} className={`om-menu ${up ? 'om-up' : 'om-down'} ${closing ? 'om-closing' : ''}`} role="menu" onKeyDown={onPanelKey}>
          {visible.map((it, i) => (
            <button key={it.label} type="button" role="menuitem" className={it.danger ? 'dng' : ''} style={{ '--i': i }} onClick={() => { close(); it.onClick(); }}>{it.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
