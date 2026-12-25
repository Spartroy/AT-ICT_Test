import React, { useRef, useState } from 'react';
import { Crown, FileUp, Medal, MessageSquare, Trophy, Upload } from 'lucide-react';
import { fireConfetti } from '../../../components/auth/confetti';
import { fmtClock } from './practicalItems';

const Icon = ({ as: I }) => <I className="sg-i" aria-hidden="true" />;
const ACCEPT = '.doc,.docx,.pdf,.ppt,.pptx,.xls,.xlsx,.csv,.zip,.txt,.png,.jpg,.jpeg,.gif,.webp';

export const GRADE_WORDS = { 'A*': 'Legendary speed', A: 'Brilliant', B: 'Solid work', C: 'Getting there', D: 'Keep practising' };

/** One box for each thing the guide asks for, right under it. It also hands in the matching homework. */
export function HandIn({ timer, onSubmit, onBlocked, preview, note = '', required, submission }) {
  const [picked, setPicked] = useState({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const card = useRef(null);
  const solving = timer.state === 'running' || timer.state === 'paused';
  const uploaded = Object.fromEntries((submission?.files || []).filter(f => f.slot).map(f => [f.slot, f.name]));
  const chosen = required.filter(r => picked[r]);
  const filled = required.filter(r => picked[r] || uploaded[r]).length;

  const send = async () => {
    if (solving) { onBlocked?.(); return; }
    setBusy(true);
    setError('');
    setSent(0);
    try {
      const res = await onSubmit(chosen.map(r => picked[r]), chosen, note, setSent);
      setDone(res);
      setPicked({});
      if (res.result?.counted) fireConfetti(card.current?.getBoundingClientRect(), { scale: res.result.record ? 1 : 0.5 });
    } catch (err) {
      setError(err?.message || "Couldn't upload that. Check the files and try again.");
    } finally {
      setBusy(false);
    }
  };

  const grade = done?.board?.grade;
  const headline = () => {
    if (done.result?.counted) return `${done.result.record ? 'New personal best! ' : ''}${fmtClock(done.result.seconds)}${grade ? ` · ${GRADE_WORDS[grade]}` : ''}`;
    return done.missing?.length ? `Handed in, ${done.missing.length} still missing` : 'Handed in';
  };
  return (
    <section ref={card} className="sg-handin" aria-label="Hand in your work">
      <h3><Icon as={FileUp} />Hand in your work</h3>
      <p className="sg-muted">{solving ? 'Press Finish on the timer first.' : timer.state === 'finished' ? `Fill every box to record your time of ${fmtClock(timer.seconds)}.` : 'Add a file to each box. Start the timer before solving to get a grade.'}</p>
      {done && (
        <div className="sg-result" role="status">
          {done.result?.counted && grade && <span className={`sg-grade g-${grade.replace('*', 's')}`}>{grade}</span>}
          <div>
            <b>{headline()}</b>
            {done.result?.incomplete && <p>Your time of {fmtClock(done.result.seconds)} is kept. It counts once every box is filled.</p>}
            {done.result && !done.result.counted && !done.result.incomplete && <p>That was too quick to count, so it is not on the leaderboard.</p>}
            {done.result?.counted && done.board?.rank && <p>Your best puts you number {done.board.rank} of {done.board.total}.</p>}
            {done.homework?.length > 0 && <p>Also submitted to your homework: {done.homework.join(', ')}.</p>}
          </div>
        </div>
      )}
      <ul className="sg-slots">
        {required.map(r => (
          <li key={r} className={picked[r] ? 'picked' : uploaded[r] ? 'in' : ''}>
            <label>
              <span><b>{r}</b><small>{picked[r]?.name || uploaded[r] || (submission ? 'Missing' : 'No file yet')}</small></span>
              <em><Icon as={Upload} />{picked[r] || uploaded[r] ? 'Change' : 'Choose file'}</em>
              <input type="file" accept={ACCEPT} aria-label={r} disabled={preview} onChange={(e) => { const file = e.target.files?.[0]; setPicked(p => ({ ...p, [r]: file })); e.target.value = ''; }} />
            </label>
          </li>
        ))}
      </ul>
      {error && <p className="sg-handin-err" role="alert">{error}</p>}
      {preview && <p className="sg-muted">You are previewing as a student, so nothing can be uploaded.</p>}
      <button type="button" className={`sg-btn pri sg-send ${busy ? 'busy' : ''}`} style={{ '--sent': busy ? Math.min(0.95, sent) : 0 }} disabled={busy || preview || (!solving && !chosen.length)} onClick={send}>
        <span><Icon as={Upload} />{busy ? (sent < 1 ? `Uploading ${Math.round(sent * 100)}%` : 'Saving…') : `Hand in ${filled} of ${required.length}`}</span>
      </button>
    </section>
  );
}

/** What the student found hard. It saves by itself and the teacher reads it. */
export function Struggles({ value, onSave, preview }) {
  const [text, setText] = useState(value);
  const [state, setState] = useState('');
  const save = async () => {
    if (text.trim() === value.trim()) return;
    setState('Saving…');
    setState((await onSave(text.trim())) ? (preview ? 'Preview only, not saved.' : 'Saved. Your teacher can read this.') : "Couldn't save. Try again.");
  };
  return (
    <section className="sg-handin" aria-label="What I found hard">
      <h3><Icon as={MessageSquare} />What did you find hard?</h3>
      <textarea rows={3} maxLength={1000} value={text} onChange={(e) => { setText(e.target.value); setState(''); }} onBlur={save} placeholder="A step that confused you, a tool you couldn't find…" aria-label="What did you find hard?" />
      <div className="sg-hard-foot">
        <button type="button" className="sg-btn" disabled={text.trim() === value.trim()} onClick={save}>Save comment</button>
        <span className="sg-muted" role="status">{state}</span>
      </div>
    </section>
  );
}

const PLACE = [Crown, Medal, Medal];

/** Fastest times for this task. */
export function Leaderboard({ board }) {
  if (!board) return null;
  return (
    <section className="sg-board" aria-label="Fastest times">
      <h3><Icon as={Trophy} />Fastest times</h3>
      {!board.top.length ? <p className="sg-muted">No times yet. Be the first on the board.</p> : (
        <ol>
          {board.top.map(r => (
            <li key={`${r.rank}-${r.name}`} className={`${r.you ? 'you' : ''} p${r.rank}`}>
              <i>{r.rank <= 3 ? <Icon as={PLACE[r.rank - 1]} /> : null}{r.rank}</i>
              <span>{r.name}{r.you ? ' (you)' : ''}</span>
              <b>{fmtClock(r.seconds)}</b>
            </li>
          ))}
        </ol>
      )}
      {board.grade && <p className="sg-board-me">Your best: <b>{fmtClock(board.best)}</b> · grade <b>{board.grade}</b> · {board.rank} of {board.total}</p>}
    </section>
  );
}
