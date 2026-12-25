import React, { useRef, useState } from 'react';
import { ChevronDown, Eraser, Minus, MousePointer2, PenLine, Plus, RotateCcw, Save, Send, Undo2 } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { ErrorNote, Ic, Loading, fmtDateTime } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import GuideScreen from '../../guide/GuideScreen';
import FloatingToolbox from '../../guide/FloatingToolbox';
import ClassifiedQuestion from '../../student/learn/ClassifiedQuestion';
import { Ink, STICKERS, sheets } from '../../student/learn/classifiedShared';
import '../../../styles/quizgen.css';

export const MARKING_URL = '/api/theory-quiz/teacher/classified-homework';

const TOOLS = [
  { id: '', label: 'Read', icon: MousePointer2 },
  { id: 'pen', label: 'Red pen', icon: PenLine },
  { id: 'question', label: 'Question mark sticker', sticker: 'question' },
  { id: 'tick', label: 'Tick sticker', sticker: 'tick' },
  { id: 'cross', label: 'Cross sticker', sticker: 'cross' },
  { id: 'star', label: 'Star sticker', sticker: 'star' },
  { id: 'erase', label: 'Rubber', icon: Eraser }
];
const half = (n) => Math.round(n * 2) / 2;

/** How far a point is from a pen line or sticker, in fractions of the question. */
const distance = (note, [x, y]) => Math.min(...(note.points || [[note.x, note.y]]).map(([a, b]) => Math.hypot(a - x, b - y)));

/** One question as the student left it, with the teacher's ink over it and the grader beside it. */
function Marked({ item, answer, result, notes, tool, mark, redo, canEdit, onNotes, onMark, onRedo }) {
  const [scheme, setScheme] = useState(false);
  const [live, setLive] = useState(null);
  const drawing = useRef(null);
  const at = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - box.left) / (box.width || 1), (e.clientY - box.top) / (box.height || 1)];
  };

  const down = (e) => {
    if (!tool || !canEdit || e.button) return;
    e.preventDefault();
    const p = at(e);
    if (tool === 'pen') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      drawing.current = [p];
      setLive({ points: drawing.current });
    } else if (tool === 'erase') {
      const near = notes.reduce((best, n, i) => (distance(n, p) < (best.d ?? 0.08) ? { i, d: distance(n, p) } : best), {});
      if (near.i !== undefined) onNotes(notes.filter((_, i) => i !== near.i));
    } else {
      onNotes([...notes, { q: item.uid, type: tool, x: p[0], y: p[1] }]);
    }
  };
  const move = (e) => {
    if (!drawing.current) return;
    drawing.current = [...drawing.current, at(e)];
    setLive({ points: drawing.current });
  };
  const up = () => {
    const points = drawing.current;
    drawing.current = null;
    setLive(null);
    if (points?.length > 1) onNotes([...notes, { q: item.uid, type: 'pen', points }]);
  };

  const score = mark ?? result.auto;
  const set = (v) => onMark(v === '' ? undefined : half(Math.min(result.max, Math.max(0, Number(v) || 0))));

  return (
    <article className={`cls-q ${redo ? 'redo' : ''}`} aria-label={`Question ${item.number}`}>
      <header><i>{item.number}</i></header>
      <div className="cls-answer">
        <div className="cls-print">
          <div inert=""><ClassifiedQuestion item={item} value={answer} onChange={() => {}} /></div>
          <Ink notes={notes} live={live} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid={`ink-${item.number}`} data-tool={tool || undefined} />
        </div>
        <div className="cm-grade" role="group" aria-label={`Grade question ${item.number}`}>
          <button type="button" aria-label="Half a mark less" disabled={!canEdit || score <= 0} onClick={() => set(score - 0.5)}><Ic as={Minus} /></button>
          <input type="number" min="0" max={result.max} step="0.5" aria-label={`Mark for question ${item.number}`} disabled={!canEdit} value={score} onChange={e => set(e.target.value)} />
          <span>/ {result.max}</span>
          <button type="button" aria-label="Half a mark more" disabled={!canEdit || score >= result.max} onClick={() => set(score + 0.5)}><Ic as={Plus} /></button>
          <button type="button" className="txt" disabled={!canEdit} onClick={() => set(result.max)}>Full</button>
          {score !== result.auto
            ? <button type="button" className="txt changed" onClick={() => onMark(undefined)}><Ic as={RotateCcw} />Mark scheme said {result.auto}</button>
            : <small>from the mark scheme</small>}
          <button type="button" className="txt" aria-expanded={scheme} onClick={() => setScheme(s => !s)}><Ic as={ChevronDown} />Mark scheme</button>
          <label><input type="checkbox" checked={redo} disabled={!canEdit} onChange={onRedo} />Redo</label>
        </div>
        {scheme && <div className="cls-result"><div className="qz-model">{String(result.model).split('\n').map((line, i) => <p key={i}>{line}</p>)}</div>{result.tip && <small>Tip: {result.tip}</small>}</div>}
      </div>
    </article>
  );
}

function Desk({ assignment, student, data, canEdit, onClose }) {
  const toast = useToast();
  const [tool, setTool] = useState('');
  const [marks, setMarks] = useState(() => Object.fromEntries(Object.entries(data.results).filter(([, r]) => r.score !== r.auto).map(([id, r]) => [id, r.score])));
  const [notes, setNotes] = useState(data.annotations || []);
  const [history, setHistory] = useState([]);
  const [redo, setRedo] = useState(data.redo || []);
  const [comment, setComment] = useState(data.comment || '');
  const [busy, setBusy] = useState('');
  const dirty = useRef(false);

  const touch = () => { dirty.current = true; };
  const change = (next) => { setHistory(h => [...h.slice(-40), notes]); setNotes(next); touch(); };
  const undo = () => { if (!history.length) return; setNotes(history[history.length - 1]); setHistory(h => h.slice(0, -1)); touch(); };

  const send = async (action) => {
    if (action === 'redo' && !redo.length) return toast('Tick “Redo” on the questions to send back.');
    setBusy(action);
    try {
      await api.put(`${MARKING_URL}/${assignment}/${student.id}`, { marks, annotations: notes, comment, redo, action });
      dirty.current = false;
      if (action === 'return') toast(`Returned to ${student.name}`);
      else if (action === 'redo') toast(`Sent back to ${student.name}`);
      else toast('Marking saved');
      if (action !== 'save') onClose();
    } catch (err) {
      toast(err.message || "Couldn't save your marking.");
      return false;
    } finally {
      setBusy('');
    }
    return true;
  };
  // Back never loses marking: it is saved first
  const leave = async () => { if (!canEdit || !dirty.current || await send('save')) onClose(); };

  const results = Object.entries(data.results);
  const total = results.reduce((n, [id, r]) => n + (marks[id] ?? r.auto), 0);
  const out = results.reduce((n, [, r]) => n + r.max, 0);

  // Folds into a round button while the book scrolls, like the guide editor's. Buttons don't take focus, or it would stay open.
  const keep = (e) => e.preventDefault();
  const toolbar = canEdit && (
    <FloatingToolbox label="Marking tools">
      <div className="cm-tools" role="toolbar" aria-label="Marking tools">
        {TOOLS.map(t => (
          <button type="button" key={t.id} title={t.label} aria-label={t.label} aria-pressed={tool === t.id} onMouseDown={keep} onClick={() => setTool(t.id)}>
            {t.sticker ? <span className={`cls-sticker ${t.sticker}`}>{STICKERS[t.sticker]}</span> : <Ic as={t.icon} />}
          </button>
        ))}
        <button type="button" title="Undo" aria-label="Undo" disabled={!history.length} onMouseDown={keep} onClick={undo}><Ic as={Undo2} /></button>
      </div>
    </FloatingToolbox>
  );

  return (
    <GuideScreen title={`${student.name}'s book`} pdf escCloses={false} backLabel="Back to the tables" onClose={leave} actions={<b className="cm-total">{total} / {out}</b>}>
      <div className="sg-layout cls-solo">
        <main className="sg-paper">
          {toolbar}
          <header className="cls-sheet cls-cover">
            <small>{student.group ? `Group ${student.group}` : 'Classified'}</small>
            <h1>{data.homework.title}</h1>
            <p>{student.name}{data.submittedAt ? ` · handed in ${fmtDateTime(data.submittedAt)}` : ''}</p>
            {data.status === 'redo' && <p className="cls-state redo">Sent back and waiting for the student.</p>}
          </header>
          {sheets(data.items).map(sheet => (
            <section className="cls-sheet" key={sheet.page}>
              {sheet.items.map(item => (
                <Marked key={item.uid} item={item} answer={data.answers[item.uid]} result={data.results[item.uid]} tool={tool} canEdit={canEdit}
                  notes={notes.filter(n => n.q === item.uid)} mark={marks[item.uid]} redo={redo.includes(item.uid)}
                  onNotes={mine => change([...notes.filter(n => n.q !== item.uid), ...mine])}
                  onMark={v => { touch(); setMarks(m => { const next = { ...m }; if (v === undefined) delete next[item.uid]; else next[item.uid] = v; return next; }); }}
                  onRedo={() => { touch(); setRedo(r => (r.includes(item.uid) ? r.filter(x => x !== item.uid) : [...r, item.uid])); }} />
              ))}
              <span className="cls-page">{sheet.page}</span>
            </section>
          ))}
          {canEdit && (
            <div className="sg-pager cm-end">
              <label>Comment for {student.name}
                <textarea rows={3} maxLength={2000} value={comment} onChange={e => { setComment(e.target.value); touch(); }} />
              </label>
              <div>
                <b>{total} / {out}</b>
                <button type="button" className="sg-btn" disabled={!!busy} onClick={() => send('save')}><Ic as={Save} />Save</button>
                <button type="button" className="sg-btn" disabled={!!busy || !redo.length} onClick={() => send('redo')}><Ic as={RotateCcw} />Send back {redo.length || ''}</button>
                <button type="button" className="sg-btn pri" disabled={!!busy} onClick={() => send('return')}><Ic as={Send} />Return marked</button>
              </div>
            </div>
          )}
        </main>
      </div>
    </GuideScreen>
  );
}

/** One student's handed-in book, opened from the table. */
export default function ClassifiedMarker({ assignment, student, canEdit, onClose }) {
  const state = useApi(`${MARKING_URL}/${assignment}/${student.id}`, b => b.data);
  if (state.data) return <Desk assignment={assignment} student={student} data={state.data} canEdit={canEdit} onClose={onClose} />;
  return (
    <GuideScreen title={`${student.name}'s book`} pdf backLabel="Back to the tables" onClose={onClose}>
      {state.error ? <ErrorNote error={state.error} onRetry={state.reload} /> : <Loading label="Opening the book…" />}
    </GuideScreen>
  );
}
