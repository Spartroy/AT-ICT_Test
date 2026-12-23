import React, { useEffect, useRef, useState } from 'react';
import { Snowflake } from 'lucide-react';
import './snowfall.css';
import { createSnow } from '../lib/snow';

const KEY = 'atict.snow';

/** Saved choice wins; otherwise it snows, unless the visitor asked their device for less motion. */
const initial = () => {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved) return saved === 'on';
  } catch { /* storage blocked */ }
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
};

/** Site-wide snow with an on/off button. */
export default function Snowfall() {
  const [on, setOn] = useState(initial);
  const canvasRef = useRef(null);

  useEffect(() => (on && canvasRef.current ? createSnow(canvasRef.current) : undefined), [on]);

  const toggle = () => setOn(v => {
    try { window.localStorage.setItem(KEY, v ? 'off' : 'on'); } catch { /* storage blocked */ }
    return !v;
  });

  return (
    <>
      {on && <canvas ref={canvasRef} className="snow-canvas" aria-hidden="true" />}
      <button type="button" className={`snow-toggle${on ? ' on' : ''}`} onClick={toggle} aria-pressed={on} aria-label={on ? 'Turn snow off' : 'Turn snow on'} title={on ? 'Turn snow off' : 'Turn snow on'}>
        <Snowflake size={20} aria-hidden="true" />
      </button>
    </>
  );
}
