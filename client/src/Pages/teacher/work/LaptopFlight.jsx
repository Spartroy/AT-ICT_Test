import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const MOVE = 560;
export const ZOOM_FLIGHT = 1500;

/**
 * A laptop leaving its table: it comes to the middle while the rest fade, then the lid lifts as we zoom into the
 * screen. `closing` plays it backwards, home to `from`.
 */
export default function LaptopFlight({ from, program, label, name, closing }) {
  const [stage, setStage] = useState(closing ? 'zoom' : 'table');
  useEffect(() => {
    let next = 0;
    let timer = 0;
    // Two frames, so the starting place is painted before it moves
    const first = requestAnimationFrame(() => { next = requestAnimationFrame(() => {
      setStage('centre');
      timer = setTimeout(() => setStage(closing ? 'table' : 'zoom'), closing ? ZOOM_FLIGHT - MOVE - 100 : MOVE);
    }); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(next); clearTimeout(timer); };
  }, [closing]);

  const style = {
    '--x': `${from.left + from.width / 2 - window.innerWidth / 2}px`,
    '--y': `${from.top + from.height / 2 - window.innerHeight / 2}px`,
    '--from': from.width / 300 || 0.35,
    '--c': `var(--prog-${program})`,
    // sized from this window: comfortably in the middle, then the 270×180 screen covers all of it
    '--mid': Math.min(window.innerWidth * 0.55 / 300, window.innerHeight * 0.6 / 210),
    '--fill': Math.max(window.innerWidth / 270, window.innerHeight / 180) * 1.12
  };
  return createPortal(
    <div className={`cm-zoom ${stage}`} style={style} aria-hidden="true">
      <div className="cm-rig">
        <div className="cm-rig-lid"><b>{label}</b><small>{name}</small></div>
        <div className="cm-rig-deck" />
      </div>
    </div>,
    document.body
  );
}
