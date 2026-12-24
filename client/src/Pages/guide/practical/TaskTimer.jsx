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

/** Top right of a task: the book's time, then Start / Pause (twice only) / Finish. */
export default function TaskTimer({ minutes, timer, onAction, busy }) {
  const seconds = useClock(timer);
  const { state, pausesLeft } = timer;
  return (
    <div className={`sg-timer ${state}`} role="group" aria-label="Task timer">
      <small><Icon as={Timer} />{state === 'idle' ? 'Book time' : state === 'paused' ? 'Paused' : state === 'finished' ? 'Your time' : 'Solving'}</small>
      <b>{state === 'idle' ? `${minutes} min` : fmtClock(seconds)}</b>
      <div>
        {state === 'idle' && <button type="button" className="go" disabled={busy} onClick={() => onAction('start')}><Icon as={Play} />Start</button>}
        {state === 'running' && <button type="button" disabled={busy || !pausesLeft} onClick={() => onAction('pause')}><Icon as={Pause} />Pause ({pausesLeft} left)</button>}
        {state === 'paused' && <button type="button" disabled={busy} onClick={() => onAction('resume')}><Icon as={Play} />Resume</button>}
        {(state === 'running' || state === 'paused') && <button type="button" className="go" disabled={busy} onClick={() => onAction('finish')}><Icon as={Flag} />Finish</button>}
        {state !== 'idle' && <button type="button" className="ghost" disabled={busy} title="Throw this attempt away" aria-label="Throw this attempt away" onClick={() => onAction('reset')}><Icon as={RotateCcw} /></button>}
      </div>
    </div>
  );
}
