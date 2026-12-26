import React, { useLayoutEffect, useRef, useState } from 'react';

/** Puts a branch of choices under the button that opened it, kept inside the width of the picker. */
export default function Under({ at, children }) {
  const ref = useRef(null);
  const [place, setPlace] = useState({ shift: 0, stem: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!at || !el) return;
    const frame = el.parentElement.getBoundingClientRect();
    const button = at.getBoundingClientRect();
    const want = button.left + button.width / 2 - (frame.left + frame.width / 2);
    const room = Math.max(0, (frame.width - el.offsetWidth) / 2);
    const shift = Math.round(Math.max(-room, Math.min(room, want)));
    const stem = Math.round(want - shift);
    setPlace(p => (p.shift === shift && p.stem === stem ? p : { shift, stem }));
  });
  return <div ref={ref} className="cm-under" style={{ transform: `translateX(${place.shift}px)`, '--stem': `calc(50% + ${place.stem}px)` }}>{children}</div>;
}
