import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export const FLIGHT = 850;

/** Whether books move at all: not for people who ask for less motion (or where the browser can't say). */
export const canFly = () => !!window.matchMedia && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A book lifting off its table to the middle of the screen and opening its cover, or the same in reverse.
 * `from` is where the book lies on the table.
 */
export default function BookFlight({ from, chapter, name, closing }) {
  const [open, setOpen] = useState(closing);
  useEffect(() => {
    // Two frames, so the starting place is painted before it moves
    let next = 0;
    const first = requestAnimationFrame(() => { next = requestAnimationFrame(() => setOpen(!closing)); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(next); };
  }, [closing]);

  const style = {
    '--x': `${from.left + from.width / 2 - window.innerWidth / 2}px`,
    '--y': `${from.top + from.height / 2 - window.innerHeight / 2}px`,
    '--from': from.width / 260 || 0.3
  };
  return createPortal(
    <div className={`cm-flight ${open ? 'open' : ''} ${closing ? 'closing' : ''}`} style={style} aria-hidden="true">
      <div className="cm-3d">
        <div className="cm-leaf"><i /><i /><i /><i /><i /><i /></div>
        <div className="cm-lid">
          <div className="cm-lid-front"><b>Classified</b><small>CH {chapter}</small><em>{name}</em></div>
          <div className="cm-lid-back" />
        </div>
      </div>
    </div>,
    document.body
  );
}
