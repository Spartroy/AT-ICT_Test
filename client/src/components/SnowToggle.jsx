import React, { useEffect, useState } from 'react';
import { Snowflake } from 'lucide-react';

const KEY = 'atict.snow';
const EVENT = 'atict:snow';

/** Saved choice wins; otherwise it snows, unless the visitor asked their device for less motion. */
const read = () => {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved) return saved === 'on';
  } catch { /* storage blocked */ }
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
};

/** The snow on/off setting, shared by the snow layer and every toggle button. */
export function useSnow() {
  const [on, setOn] = useState(read);
  useEffect(() => {
    const sync = (e) => setOn(e.detail);
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const toggle = () => {
    try { window.localStorage.setItem(KEY, on ? 'off' : 'on'); } catch { /* storage blocked */ }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: !on }));
  };
  return [on, toggle];
}

export default function SnowToggle({ className }) {
  const [on, toggle] = useSnow();
  const label = on ? 'Turn snow off' : 'Turn snow on';
  return (
    <button type="button" className={`${className}${on ? ' snow-on' : ''}`} onClick={toggle} aria-pressed={on} aria-label={label} title={label}>
      <Snowflake className="i" size={20} aria-hidden="true" />
    </button>
  );
}
