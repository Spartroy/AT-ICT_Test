import { useEffect, useRef, useState } from 'react';

export const NAV_IDLE_MS = 3000;

/**
 * The contents list beside a book shrinks to a slim rail to leave the page more room. It opens while the pointer
 * (or keyboard focus) is on it, and shrinks again 3 seconds after leaving. Spread `props` on the <nav>.
 * The shrinking itself is CSS (`.sg-pdf .sg-nav.mini`), so it only happens beside the page on wide screens.
 */
export default function useShrinkNav() {
  const [mini, setMini] = useState(false);
  const timer = useRef(null);
  const tappedShut = useRef(false);

  const open = () => { clearTimeout(timer.current); setMini(false); };
  const shutLater = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMini(true), NAV_IDLE_MS);
  };
  useEffect(() => {
    shutLater();
    return () => clearTimeout(timer.current);
  }, []);

  return {
    mini,
    props: {
      onMouseEnter: open,
      onMouseLeave: shutLater,
      // only the keyboard holds it open: a clicked button keeps focus long after the pointer has gone
      onFocus: (e) => { if (e.target.matches?.(':focus-visible')) open(); },
      onBlur: shutLater,
      // a finger's first tap on the rail only opens it, so nothing is chosen blind
      onPointerDownCapture: (e) => { tappedShut.current = mini && e.pointerType === 'touch'; },
      onClickCapture: (e) => {
        if (!tappedShut.current) return;
        tappedShut.current = false;
        e.stopPropagation();
        e.preventDefault();
        open();
        shutLater();
      }
    }
  };
}
