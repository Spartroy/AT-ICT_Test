import React, { useEffect, useRef } from 'react';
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

  useEffect(() => (on && canvasRef.current ? createSnow(canvasRef.current) : undefined), [on]);

  return (
    <>
      {on && <canvas ref={canvasRef} className="snow-canvas" aria-hidden="true" />}
      {!PORTAL.test(pathname) && <SnowToggle className="snow-toggle" />}
    </>
  );
}
