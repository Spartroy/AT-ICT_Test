import React, { useEffect, useState } from 'react';
import { Flag, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { fmtClock } from './practicalItems';

const Icon = ({ as: I }) => <I className="sg-i" aria-hidden="true" />;

/** Seconds on the clock right now: the server's figure plus the time since we received it. */
function useClock(timer) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (timer.state !== 'running') return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer]);
  return timer.seconds + (timer.state === 'running' ? Math.max(0, (now - (timer.at || now)) / 1000) : 0);
}

/**
 * Start sits at the top right of the page. Once solving it floats there as a small pill; hovering, tapping or
 * tabbing to it opens it to show the round Pause and Finish buttons.
 */
export default function TaskTimer({ minutes, timer, onAction, busy, nudge = 0 }) {
  const seconds = useClock(timer);
  const [open, setOpen] = useState(false);
  const { state, pausesLeft } = timer;
  const [warned, setWarned] = useState(0);
  // Shows the warning each time `nudge` goes up, then puts it away
  useEffect(() => {
    if (!nudge) return undefined;
    setWarned(nudge);
    setOpen(true);
    const id = setTimeout(() => { setWarned(0); setOpen(false); }, 4500);
    return () => clearTimeout(id);
  }, [nudge]);
  const warning = warned && (state === 'running' || state === 'paused') ? warned : 0;
  const round = (label, icon, action, extra = {}) => (
    <button type="button" className={`sg-round ${action}`} aria-label={label} title={label} disabled={busy} onClick={() => { setOpen(false); onAction(action); }} {...extra}><Icon as={icon} /></button>
  );

  if (state === 'idle') {
    return (
      <div className="sg-island idle" role="group" aria-label="Task timer">
        <button type="button" className="sg-go" disabled={busy} title={`Book time ${minutes} min`} onClick={() => onAction('start')}><Icon as={Play} />Start</button>
      </div>
    );
  }
  const label = state === 'paused' ? 'Paused' : state === 'finished' ? 'Your time' : 'Solving';
  return (
    <div className={`sg-island ${state} ${open ? 'open' : ''} ${warning ? 'nudged' : ''}`} role="group" aria-label="Task timer">
      {warning > 0 && <p className="sg-nudge" role="alert">Your timer is still running. Press Finish, then hand in.</p>}
      <button type="button" className="sg-face" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <i aria-hidden="true" />
        <span><small>{state === 'running' && open ? `${pausesLeft} ${pausesLeft === 1 ? 'pause' : 'pauses'} left` : label}</small><b>{fmtClock(seconds)}</b></span>
      </button>
      <div className="sg-tacts">
        {state === 'running' && round(`Pause (${pausesLeft} left)`, Pause, 'pause', { disabled: busy || !pausesLeft })}
        {state === 'paused' && round('Resume', Play, 'resume')}
        {state !== 'finished' && round('Finish', Flag, 'finish')}
        {state === 'finished' && round('Throw this attempt away', RotateCcw, 'reset')}
      </div>
    </div>
  );
}
