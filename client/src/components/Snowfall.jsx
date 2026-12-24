import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import SnowToggle, { useSnow } from './SnowToggle';
import './snowfall.css';
import { createSnow } from '../lib/snow';

/** Portals carry the on/off button in their top bar, so the floating one is left out there. */
const PORTAL = /^\/(student|teacher|parent|assistant)-dashboard/;

/** Site-wide snow layer, with a floating on/off button on the public pages. */
export default function Snowfall() {
  const [on] = useSnow();
  const { pathname } = useLocation();
  const canvasRef = useRef(null);

  // the canvas outlives the switch being turned off, so the snow can melt away first
  const [alive, setAlive] = useState(on);
  const snowRef = useRef(null);
  if (on && !alive) setAlive(true);

  useEffect(() => {
    if (!alive || !canvasRef.current) return undefined;
    const snow = createSnow(canvasRef.current);
    snowRef.current = snow;
    return () => { snow.stop(); snowRef.current = null; };
  }, [alive]);

  useEffect(() => {
    if (on) snowRef.current?.unmelt();
    else snowRef.current?.melt(() => setAlive(false));
  }, [on]);

  // the logo hat is drawn by CSS wherever a logo appears
  useEffect(() => {
    document.body.classList.toggle('festive', on);
    return () => document.body.classList.remove('festive');
  }, [on]);

  // tell people once what they can do with the snow
  const [tip, setTip] = useState(false);
  useEffect(() => {
    if (!on) { setTip(false); return undefined; }
    try {
      if (window.localStorage.getItem('atict.snow.tip')) return undefined;
    } catch { return undefined; }
    const show = setTimeout(() => {
      setTip(true);
      try { window.localStorage.setItem('atict.snow.tip', '1'); } catch { /* storage blocked */ }
    }, 9000);
    const hide = setTimeout(() => setTip(false), 18000);
    return () => { clearTimeout(show); clearTimeout(hide); };
  }, [on]);

  return (
    <>
      {alive && <div className={`snow-lights${on ? '' : ' off'}`} aria-hidden="true" />}
      {alive && <canvas ref={canvasRef} className="snow-canvas" aria-hidden="true" />}
      {on && tip && <div className="snow-tip" role="status">{window.matchMedia?.('(hover: hover)').matches
        ? 'Let it snow: move sideways along the snow to roll a snowball, then click and drag to stack two or three for a snowman.'
        : 'Let it snow: drag snow to make a snowball, then stack two or three for a snowman.'}</div>}
      {!PORTAL.test(pathname) && <SnowToggle className="snow-toggle" />}
    </>
  );
}
