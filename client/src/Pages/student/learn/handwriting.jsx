// Writing on the questions by hand (Apple Pencil, finger or mouse): the tools, the layer drawn over a question and
// the toolbar. A question's strokes are kept with its answer as `ink`: [{ t, c, w, p: [[x, y], …] }], with points
// as fractions of the question so they sit in the same place on any screen.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Highlighter, Keyboard, Pencil, PenTool, Pointer, Undo2 } from 'lucide-react';

const TOOLS = [
  { id: 'type', label: 'Type', icon: Keyboard },
  { id: 'pen', label: 'Pen', icon: PenTool, colors: ['#1d3a6b', '#111111', '#15803d'], sizes: [1.5, 2.5, 4] },
  { id: 'pencil', label: 'Pencil', icon: Pencil, colors: ['#4b4b52', '#1d3a6b', '#111111'], sizes: [1, 1.8, 3] },
  { id: 'hl', label: 'Highlighter', icon: Highlighter, colors: ['#ffe02e', '#4ade80', '#f472b6'], sizes: [10, 18, 28] },
  { id: 'eraser', label: 'Eraser', icon: Eraser, sizes: [6, 14, 28] }
];
const SIZE_NAMES = ['Thin', 'Medium', 'Thick'];
const COLOR_NAMES = { '#1d3a6b': 'Blue', '#111111': 'Black', '#15803d': 'Green', '#4b4b52': 'Grey', '#ffe02e': 'Yellow', '#4ade80': 'Green', '#f472b6': 'Pink' };
const STORE = 'classified:tools';
const MAX_STROKES = 600;
const MAX_POINTS = 1200;

const readPrefs = () => {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
};

const InkContext = createContext(null);

export function InkProvider({ children }) {
  const [tool, setTool] = useState('type');
  const [prefs, setPrefs] = useState(readPrefs);
  const [history, setHistory] = useState([]); // newest last: { uid, ink } as it was before a change
  const boards = useRef(new Map()); // question id -> puts its ink back

  const save = (change) => setPrefs(old => {
    const next = { ...old, ...change };
    try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* not remembered next time */ }
    return next;
  });
  const remember = useCallback((uid, ink) => setHistory(h => [...h.slice(-49), { uid, ink }]), []);
  const register = useCallback((uid, restore) => {
    boards.current.set(uid, restore);
    return () => boards.current.delete(uid);
  }, []);

  const spec = TOOLS.find(t => t.id === tool);
  const picked = prefs[tool] || {};
  const value = {
    tool,
    setTool,
    spec,
    color: picked.color || spec.colors?.[0],
    size: spec.sizes?.[picked.size ?? 1],
    sizeAt: picked.size ?? 1,
    setColor: (color) => save({ [tool]: { ...picked, color } }),
    setSize: (size) => save({ [tool]: { ...picked, size } }),
    // A finger draws until an Apple Pencil is used; then it scrolls, so a resting hand leaves no marks.
    finger: prefs.finger ?? !prefs.pencilSeen,
    pencilSeen: !!prefs.pencilSeen,
    sawPencil: () => { if (!prefs.pencilSeen) save({ pencilSeen: true }); },
    setFinger: (finger) => save({ finger }),
    remember,
    register,
    canUndo: history.length > 0,
    undo: () => {
      const last = [...history].reverse().find(x => boards.current.has(x.uid));
      if (!last) return;
      boards.current.get(last.uid)(last.ink);
      setHistory(h => h.filter(x => x !== last));
    }
  };
  return <InkContext.Provider value={value}>{children}</InkContext.Provider>;
}

/** How far point p is from the line a-b, all in pixels. */
const distance = (p, a, b) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

/** The strokes the eraser at `at` does not touch. `w`, `h` turn the stored fractions back into pixels. */
export const erase = (ink, at, radius, w, h) => ink.filter(stroke => {
  const pts = stroke.p.map(([x, y]) => [x * w, y * h]);
  return !pts.some((a, i) => distance(at, a, pts[i + 1] || a) <= radius + stroke.w / 2);
});

const Stroke = ({ s }) => (
  <polyline className={s.t} points={(s.p.length > 1 ? s.p : [s.p[0], s.p[0]]).map(p => p.join(',')).join(' ')} style={{ stroke: s.c, strokeWidth: s.w }} />
);

/** The ink on one question, and, when a drawing tool is picked, the surface it is drawn on. */
export function InkLayer({ uid, ink, onInk }) {
  const tools = useContext(InkContext);
  const pad = useRef(null);
  const active = useRef(null); // the stroke or rubbing in progress
  const [live, setLive] = useState(null);
  const drawing = !!tools && tools.tool !== 'type';

  const latest = useRef({ ink, onInk });
  latest.current = { ink, onInk };
  const register = tools?.register;
  useEffect(() => register?.(uid, old => latest.current.onInk(old)), [register, uid]);

  // Safari scrolls under an Apple Pencil unless the touch itself is refused; a finger is left to scroll.
  useEffect(() => {
    const el = pad.current;
    if (!el || !drawing) return undefined;
    const hold = (e) => { if ([...e.changedTouches].some(t => t.touchType === 'stylus')) e.preventDefault(); };
    el.addEventListener('touchstart', hold, { passive: false });
    el.addEventListener('touchmove', hold, { passive: false });
    return () => { el.removeEventListener('touchstart', hold); el.removeEventListener('touchmove', hold); };
  }, [drawing]);

  const spot = (e) => {
    const box = pad.current.getBoundingClientRect();
    const w = box.width || 1;
    const h = box.height || 1;
    const x = Math.min(w, Math.max(0, e.clientX - box.left));
    const y = Math.min(h, Math.max(0, e.clientY - box.top));
    return { px: [x, y], at: [Math.round((x / w) * 10000) / 10000, Math.round((y / h) * 10000) / 10000], w, h };
  };
  const rub = (e) => {
    const { px, w, h } = spot(e);
    const now = active.current;
    now.ink = erase(now.ink, px, tools.size, w, h);
    setLive({ erased: now.ink });
  };

  const down = (e) => {
    if (!drawing || e.button > 0 || active.current) return;
    if (e.pointerType === 'pen') tools.sawPencil();
    else if (e.pointerType === 'touch' && !tools.finger) return;
    pad.current.setPointerCapture?.(e.pointerId);
    const before = latest.current.ink || [];
    if (tools.tool === 'eraser') {
      active.current = { id: e.pointerId, before, ink: before };
      rub(e);
      return;
    }
    const { px, at } = spot(e);
    active.current = { id: e.pointerId, before, last: px, stroke: { t: tools.tool, c: tools.color, w: tools.size, p: [at] } };
    setLive({ stroke: active.current.stroke });
  };
  const move = (e) => {
    const now = active.current;
    if (!now || e.pointerId !== now.id) return;
    if (!now.stroke) { rub(e); return; }
    const { px, at } = spot(e);
    if (Math.hypot(px[0] - now.last[0], px[1] - now.last[1]) < 1.5 || now.stroke.p.length >= MAX_POINTS) return;
    now.last = px;
    now.stroke = { ...now.stroke, p: [...now.stroke.p, at] };
    setLive({ stroke: now.stroke });
  };
  const up = (e) => {
    const now = active.current;
    if (!now || e.pointerId !== now.id) return;
    active.current = null;
    setLive(null);
    const next = now.stroke ? [...now.before, now.stroke].slice(-MAX_STROKES) : now.ink;
    if (!now.stroke && next.length === now.before.length) return;
    tools.remember(uid, now.before);
    onInk(next);
  };

  const shown = live?.erased || ink || [];
  if (!drawing && !shown.length) return null;
  return (
    <svg ref={pad} className={`cls-pad ${drawing ? `draw ${tools.tool}` : ''} ${drawing && tools.finger ? 'finger' : ''}`} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true" data-testid={`pad-${uid}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {shown.map((s, i) => <Stroke key={i} s={s} />)}
      {live?.stroke && <Stroke s={live.stroke} />}
    </svg>
  );
}

/** The pencil case along the bottom of the book. */
export function InkToolbar() {
  const tools = useContext(InkContext);
  if (!tools) return null;
  const { tool, spec } = tools;
  return (
    <div className="cls-tools" role="toolbar" aria-label="Writing tools">
      <div>
        {TOOLS.map(t => (
          <button key={t.id} type="button" className={tool === t.id ? 'on' : ''} aria-pressed={tool === t.id} aria-label={t.label} title={t.label} onClick={() => tools.setTool(t.id)}>
            <t.icon aria-hidden="true" />
          </button>
        ))}
        <button type="button" aria-label="Undo" title="Undo" disabled={!tools.canUndo} onClick={tools.undo}><Undo2 aria-hidden="true" /></button>
      </div>
      {tool !== 'type' && (
        <div>
          {spec.sizes.map((s, i) => (
            <button key={s} type="button" className={tools.sizeAt === i ? 'on' : ''} aria-pressed={tools.sizeAt === i} aria-label={`${SIZE_NAMES[i]} ${spec.label.toLowerCase()}`} title={SIZE_NAMES[i]} onClick={() => tools.setSize(i)}>
              <i className="size" style={{ width: 6 + i * 6, height: 6 + i * 6, background: tools.color }} />
            </button>
          ))}
          {spec.colors?.map(c => (
            <button key={c} type="button" className={tools.color === c ? 'on' : ''} aria-pressed={tools.color === c} aria-label={`${COLOR_NAMES[c]} ${spec.label.toLowerCase()}`} title={COLOR_NAMES[c]} onClick={() => tools.setColor(c)}>
              <i className="ink" style={{ background: c }} />
            </button>
          ))}
          <button type="button" className={tools.finger ? 'on' : ''} aria-pressed={tools.finger} aria-label="Draw with a finger" title={tools.finger ? 'A finger draws. Turn off to scroll with it.' : 'A finger scrolls. Turn on to draw with it.'} onClick={() => tools.setFinger(!tools.finger)}>
            <Pointer aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

/** A fixed page width, shrunk to fit, keeps words and ink where they were on every device. */
const PAGE = 660;
export function useFittedPage(hasInk) {
  const frame = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!frame.current || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watch.observe(frame.current);
    return () => watch.disconnect();
  }, []);
  // A phone with nothing written on the question keeps the print at full size.
  const fitted = width > 0 && (width >= 520 || hasInk);
  const style = useMemo(() => (fitted ? { width: PAGE, zoom: Math.min(1, width / PAGE) } : undefined), [fitted, width]);
  return { frame, style };
}
