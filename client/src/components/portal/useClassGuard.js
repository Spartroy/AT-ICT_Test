import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { API_ENDPOINTS } from '../../config/api';

const BEAT_MS = 8000; // how often the server hears from us
const GRACE_MS = 1500; // a loss of focus shorter than this is ignored (clicking into the video, a permission prompt)
const ARM_MS = 3000; // the first seconds after opening the room are not judged (full screen is still settling)

const newId = () => window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
/** One id per browser tab: a second tab or device gets a different one and is refused. */
function clientId() {
  try {
    let id = sessionStorage.getItem('liveClientId');
    if (!id) { id = newId(); sessionStorage.setItem('liveClientId', id); }
    return id;
  } catch { return newId(); }
}

const fsSupported = () => !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);
const screenState = () => ({ hidden: document.hidden, focused: document.hasFocus(), fullscreen: fsSupported() ? !!document.fullscreenElement : null });
const isOk = (s) => !s.hidden && s.focused && s.fullscreen !== false;
const causeOf = (s) => (s.hidden ? 'tab_hidden' : s.fullscreen === false ? 'fullscreen_exit' : 'window_blur');

/**
 * Keeps a student on the class screen. While the room is open it
 *  - tells the server where they are every few seconds (and refuses a second tab/device),
 *  - spots the tab being hidden, the window losing focus, or full screen being left,
 *  - records each of those as a foul, with how long they were away, and exposes `blocked` so the room can cover the class,
 *  - lets the room log changes inside the meeting (camera, mic…) with `log`.
 */
export default function useClassGuard({ sessionId, enabled, inRoom, initialFouls = 0 }) {
  const base = `${API_ENDPOINTS.LIVE.BASE}/${sessionId}`;
  const id = useRef(clientId()).current;
  const [fouls, setFouls] = useState(initialFouls);
  const [blocked, setBlocked] = useState(null); // { cause } while off the class screen
  const [gate, setGate] = useState(enabled ? 'checking' : 'open'); // checking | open | duplicate
  const [ended, setEnded] = useState(false);
  const queue = useRef([]);
  const flushTimer = useRef(null);
  const episode = useRef(null);
  const graceTimer = useRef(null);
  const armed = useRef(false);
  const inRoomRef = useRef(inRoom);
  inRoomRef.current = inRoom;

  const flush = useCallback(async () => {
    flushTimer.current = null;
    if (!queue.current.length) return;
    const events = queue.current.splice(0, 30);
    try {
      const res = await api.post(`${base}/events`, { clientId: id, events });
      setFouls(n => Math.max(n, res.data?.fouls || 0));
    } catch {
      queue.current = [...events, ...queue.current].slice(0, 100); // keep them for the next try
    }
    if (queue.current.length) flushTimer.current = setTimeout(flush, 5000);
  }, [base, id]);

  const log = useCallback((type, detail = '', durationMs = 0) => {
    queue.current.push({ type, at: new Date().toISOString(), detail, durationMs });
    if (!flushTimer.current) flushTimer.current = setTimeout(flush, 400);
  }, [flush]);

  const beat = useCallback(async () => {
    try {
      const res = await api.post(`${base}/heartbeat`, { clientId: id, inRoom: inRoomRef.current, ...screenState() });
      const d = res.data || {};
      if (d.ended) setEnded(true);
      setGate(d.duplicate ? 'duplicate' : 'open');
      setFouls(n => Math.max(n, d.fouls || 0));
    } catch { /* a network blip: the next beat tries again */ }
  }, [base, id]);

  const evaluate = useCallback(() => {
    if (!enabled || !armed.current) return;
    const s = screenState();
    if (isOk(s)) {
      clearTimeout(graceTimer.current);
      graceTimer.current = null;
      if (episode.current) {
        const e = episode.current;
        episode.current = null;
        setBlocked(null);
        log('returned', e.cause, Date.now() - e.at);
        beat();
      }
      return;
    }
    if (episode.current) return;
    const open = (cause) => {
      episode.current = { cause, at: Date.now() };
      setBlocked({ cause });
      setFouls(n => n + 1);
      log(cause);
      beat();
    };
    if (s.hidden || s.fullscreen === false) { open(causeOf(s)); return; }
    if (!graceTimer.current) {
      graceTimer.current = setTimeout(() => {
        graceTimer.current = null;
        const t = screenState();
        if (!episode.current && !isOk(t)) open(causeOf(t));
      }, GRACE_MS);
    }
  }, [enabled, log, beat]);

  // Watch the screen
  useEffect(() => {
    if (!enabled) return undefined;
    armed.current = false;
    const arm = setTimeout(() => { armed.current = true; evaluate(); }, ARM_MS);
    const on = () => { evaluate(); beat(); };
    document.addEventListener('visibilitychange', on);
    document.addEventListener('fullscreenchange', on);
    window.addEventListener('blur', evaluate);
    window.addEventListener('focus', on);
    const poll = setInterval(evaluate, 1000); // focus inside the video frame does not fire window events, so also look
    return () => {
      clearTimeout(arm); clearTimeout(graceTimer.current); graceTimer.current = null;
      clearInterval(poll);
      document.removeEventListener('visibilitychange', on);
      document.removeEventListener('fullscreenchange', on);
      window.removeEventListener('blur', evaluate);
      window.removeEventListener('focus', on);
    };
  }, [enabled, evaluate, beat]);

  // Tell the server we are here, now and every few seconds
  useEffect(() => {
    if (!enabled) return undefined;
    beat();
    const t = setInterval(beat, BEAT_MS);
    return () => clearInterval(t);
  }, [enabled, beat, inRoom]);

  // Make Esc harder to hit by accident while in full screen (Chromium only)
  useEffect(() => {
    if (!enabled) return undefined;
    const lock = () => { if (document.fullscreenElement) navigator.keyboard?.lock?.(['Escape']).catch(() => {}); };
    document.addEventListener('fullscreenchange', lock);
    lock();
    return () => { document.removeEventListener('fullscreenchange', lock); try { navigator.keyboard?.unlock?.(); } catch { /* not supported */ } };
  }, [enabled]);

  // Send what is left when the room closes
  useEffect(() => () => { clearTimeout(flushTimer.current); if (queue.current.length) flush(); }, [flush]);

  /** Needs a click: browsers only allow full screen from one. */
  const returnToClass = useCallback(async () => {
    if (fsSupported() && !document.fullscreenElement) {
      try { await document.documentElement.requestFullscreen(); } catch { /* denied: the cover stays */ }
    }
    window.focus();
    evaluate();
  }, [evaluate]);

  /** Closing the room: say so, flush, and tell the server we are out. */
  const leave = useCallback(async () => {
    log('left_room');
    inRoomRef.current = false;
    await flush();
    await beat();
  }, [log, flush, beat]);

  return { fouls, blocked, gate, ended, log, returnToClass, leave, fullscreenSupported: fsSupported() };
}
