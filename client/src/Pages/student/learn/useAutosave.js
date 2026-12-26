import { useCallback, useEffect, useRef, useState } from 'react';

const SAVE_AFTER = 800;

/**
 * Saves what a student writes a moment after they stop, one question at a time and in order. Whatever is still
 * waiting is also sent when they leave the page or switch apps (an iPad may close a tab left in the background).
 * `send(key, value)` does the request; `queue` notes a change, `flush` sends everything now (false if any failed).
 */
export default function useAutosave(send) {
  const [saving, setSaving] = useState('saved');
  const waiting = useRef(new Map()); // key -> what still has to reach the server
  const timer = useRef(null);
  const chain = useRef(Promise.resolve(true));
  const sender = useRef(send);
  sender.current = send;

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    chain.current = chain.current.then(async () => {
      let ok = true;
      for (const [key, value] of [...waiting.current]) {
        try {
          await sender.current(key, value);
          if (waiting.current.get(key) === value) waiting.current.delete(key);
        } catch {
          ok = false;
        }
      }
      setSaving(!ok ? 'failed' : waiting.current.size ? 'saving' : 'saved');
      return ok;
    });
    return chain.current;
  }, []);

  const queue = useCallback((key, value) => {
    waiting.current.set(key, value);
    setSaving('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_AFTER);
  }, [flush]);

  /** Forgets a change not sent yet and waits for the one on its way, so it cannot land after what comes next. */
  const settle = useCallback((key) => {
    waiting.current.delete(key);
    return chain.current;
  }, []);

  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden' && waiting.current.size) flush(); };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      if (waiting.current.size) flush();
    };
  }, [flush]);

  return { saving, queue, flush, settle };
}
