import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GripVertical, Minus, PenTool } from 'lucide-react';

const Icon = ({ as: I }) => <I className="sg-i" aria-hidden="true" />;
const STORE = 'sg-toolbox-spot';

const savedSpot = () => {
  const spot = window.localStorage?.getItem(STORE) || '';
  return /^(top|bottom)-(left|center|right)$/.test(spot) ? spot : 'bottom-center';
};

/** Which corner or edge the toolbox snaps to when it is let go at (x, y). */
export const spotAt = (x, y, width, height) => `${y < height / 2 ? 'top' : 'bottom'}-${x < width / 3 ? 'left' : x > (width * 2) / 3 ? 'right' : 'center'}`;

/**
 * The editing tools as a floating palette, like the Apple Pencil's on an iPad: it folds into a round button
 * while the page scrolls, opens again on tap or hover, and can be dragged to any side of the screen.
 */
export default function FloatingToolbox({ children, label = 'Editing tools' }) {
  const [open, setOpen] = useState(true);
  const [spot, setSpot] = useState(savedSpot);
  const [drag, setDrag] = useState(null);
  const box = useRef(null);
  const from = useRef(null);

  // Scroll events do not bubble, so listen on the way down. It stays open while it is being used.
  useEffect(() => {
    const onScroll = (e) => {
      if (!e.target.classList?.contains('sg-screen-body')) return;
      const el = box.current;
      if (!el || el.contains(document.activeElement) || el.matches(':hover') || el.querySelector('details[open], [aria-expanded="true"].in-menu')) return;
      setOpen(false);
    };
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, []);

  const down = useCallback((e) => {
    e.preventDefault(); // keeps the text selection in the page
    from.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }, []);
  const move = useCallback((e) => {
    if (from.current) setDrag({ x: e.clientX - from.current.x, y: e.clientY - from.current.y });
  }, []);
  const up = useCallback((e) => {
    const start = from.current;
    from.current = null;
    setDrag(null);
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
    const next = spotAt(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    setSpot(next);
    window.localStorage?.setItem(STORE, next);
  }, []);

  const [v, h] = spot.split('-');
  const handle = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up };
  return (
    <div ref={box} className={`sg-pencil y-${v} x-${h} ${open ? 'open' : 'shut'} ${drag ? 'dragging' : ''}`} style={drag ? { translate: `${drag.x}px ${drag.y}px` } : undefined}>
      <button type="button" className="sg-pencil-bubble" aria-label={`Open ${label.toLowerCase()}`} aria-expanded={open} tabIndex={open ? -1 : 0}
        onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(true)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOpen(true); }}>
        <Icon as={PenTool} />
      </button>
      <div className="sg-pencil-panel" role="group" aria-label={label}>
        <button type="button" className="sg-pencil-grip" aria-label="Drag to move the toolbox" title="Drag to move" {...handle}><Icon as={GripVertical} /></button>
        {children}
        <button type="button" className="sg-pencil-close" aria-label="Fold the toolbox away" title="Fold away" onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(false)}><Icon as={Minus} /></button>
      </div>
    </div>
  );
}
