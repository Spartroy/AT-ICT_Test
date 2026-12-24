import React, { useRef, useState } from 'react';
import { Crown, FileUp, Medal, MessageSquare, Trophy, Upload } from 'lucide-react';
import { fireConfetti } from '../../../components/auth/confetti';
import { fmtClock } from './practicalItems';

const Icon = ({ as: I }) => <I className="sg-i" aria-hidden="true" />;
const ACCEPT = '.doc,.docx,.pdf,.ppt,.pptx,.xls,.xlsx,.csv,.zip,.txt,.png,.jpg,.jpeg,.gif,.webp';

export const GRADE_WORDS = { 'A*': 'Legendary speed', A: 'Brilliant', B: 'Solid work', C: 'Getting there', D: 'Keep practising' };

/** Upload right under the task: it also hands in the matching homework and records the time. */
export function HandIn({ timer, onSubmit, preview, note = '' }) {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const card = useRef(null);
  const input = useRef(null);
  const solving = timer.state === 'running' || timer.state === 'paused';

  const send = async () => {
    setBusy(true);
    setError('');
    setSent(0);
    try {
      const res = await onSubmit(files, note, setSent);
      setDone(res);
      setFiles([]);
      if (input.current) input.current.value = '';
      if (res.result?.counted) fireConfetti(card.current?.getBoundingClientRect(), { scale: res.result.record ? 1 : 0.5 });
    } catch (err) {
      setError(err?.message || "Couldn't upload that. Check the files and try again.");
    } finally {
      setBusy(false);
    }
  };

  const grade = done?.board?.grade;
  return (
    <section ref={card} className="sg-handin" aria-label="Hand in your work">
      <h3><Icon as={FileUp} />Hand in your work</h3>
      <p className="sg-muted">{solving ? 'Press Finish on the timer first.' : timer.state === 'finished' ? `Upload your files to record your time of ${fmtClock(timer.seconds)}.` : 'Upload your evidence document and output files. Start the timer before solving to get a grade.'}</p>
      {done && (
        <div className="sg-result" role="status">
          {done.result?.counted && grade && <span className={`sg-grade g-${grade.replace('*', 's')}`}>{grade}</span>}
          <div>
            <b>{done.result?.counted ? `${done.result.record ? 'New personal best! ' : ''}${fmtClock(done.result.seconds)}${grade ? ` · ${GRADE_WORDS[grade]}` : ''}` : 'Handed in'}</b>
            {done.result && !done.result.counted && <p>That was too quick to count, so it is not on the leaderboard.</p>}
            {done.result?.counted && done.board?.rank && <p>Your best puts you number {done.board.rank} of {done.board.total}.</p>}
            {done.homework?.length > 0 && <p>Also submitted to your homework: {done.homework.join(', ')}.</p>}
          </div>
        </div>
      )}
      <label className="sg-filebox"><Icon as={Upload} /><span>{files.length ? files.map(f => f.name).join(', ') : 'Choose your files (up to 5)'}</span>
        <input ref={input} type="file" multiple accept={ACCEPT} disabled={solving || preview} onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} />
      </label>
      {error && <p className="sg-handin-err" role="alert">{error}</p>}
      {preview && <p className="sg-muted">You are previewing as a student, so nothing can be uploaded.</p>}
      <button type="button" className={`sg-btn pri sg-send ${busy ? 'busy' : ''}`} style={{ '--sent': busy ? Math.min(0.95, sent) : 0 }} disabled={busy || solving || preview || !files.length} onClick={send}>
        <span><Icon as={Upload} />{busy ? (sent < 1 ? `Uploading ${Math.round(sent * 100)}%` : 'Saving…') : 'Hand in'}</span>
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
