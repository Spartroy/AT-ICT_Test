import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronRight, RotateCcw } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { Empty, ErrorNote, Ic, Loading } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import ClassifiedQuestion from './ClassifiedQuestion';
import '../../../styles/quizgen.css';

const URL = '/api/theory-quiz/student/classified';

/** What the student has answered and checked, kept on this device. */
const storeKey = () => {
  try { return `classified:${JSON.parse(localStorage.getItem('user'))?.id || 'me'}`; } catch { return 'classified:me'; }
};
const readSaved = () => {
  try { return JSON.parse(localStorage.getItem(storeKey())) || {}; } catch { return {}; }
};

const isEmpty = (v) => (v && typeof v === 'object' ? Object.values(v).every(isEmpty) : !v);

/** The mark, what was right, and the mark scheme. */
function Result({ result }) {
  const { grade, model, tip } = result;
  const full = grade.awarded >= grade.max;
  return (
    <div className={`cls-result ${full ? 'full' : ''}`} role="status">
      <b>{grade.final ? `${grade.awarded} / ${grade.max}` : `About ${grade.awarded} / ${grade.max}`}</b>
      {!grade.final && <small>A written answer: compare yours with the mark scheme below.</small>}
      {grade.note && <small>{grade.note}</small>}
      {grade.rows && (
        <ul>{grade.rows.map((r, i) => <li key={i} className={r.correct ? 'ok' : 'no'}>{r.label !== r.expected && <span>{r.label}</span>}<em>{r.correct ? '✓' : '✗'} {r.expected}</em></li>)}</ul>
      )}
      {!grade.rows && <div className="qz-model"><small>Mark scheme</small>{String(model).split('\n').map((line, i) => <p key={i}>{line}</p>)}</div>}
      {tip && <small>Tip: {tip}</small>}
    </div>
  );
}

function Chapter({ chapter, saved, onSave, onBack }) {
  const toast = useToast();
  const state = useApi(`${URL}/${chapter.key}`, b => b.data?.items || []);
  const [busy, setBusy] = useState('');

  const check = async (item) => {
    const answer = saved[item.uid]?.answer;
    if (isEmpty(answer)) return toast('Answer the question first.');
    setBusy(item.uid);
    try {
      const res = await api.post(`${URL}/check`, { id: item.uid, answer });
      onSave(item.uid, { answer, result: res.data, chapter: chapter.key });
    } catch (err) {
      toast(err.message || "Couldn't check that. Please try again.");
    } finally {
      setBusy('');
    }
    return undefined;
  };

  return (
    <div>
      <button type="button" className="btn o sm" onClick={onBack}><Ic as={ArrowLeft} />All chapters</button>
      <h3 className="cls-title">Chapter {chapter.n} · {chapter.title}</h3>
      {state.loading && !state.data && <Loading label="Opening the chapter…" />}
      {state.error && <ErrorNote error={state.error} onRetry={state.reload} />}
      {/* A white sheet, like the printed book and the quiz paper */}
      <div className="qz-sheet cls-sheet">
      {(state.data || []).map(item => {
        const mine = saved[item.uid];
        return (
          <article className="qz-q cls-q" key={item.uid} aria-label={`Question ${item.number}`}>
            <header><i>{item.number}</i></header>
            <div className="cls-body" inert={mine?.result ? '' : undefined}>
              <ClassifiedQuestion item={item} value={mine?.answer} onChange={answer => onSave(item.uid, { answer, chapter: chapter.key })} />
              {!item.blocks.some(b => b.t === 'm') && item.marks > 0 && <span className="cls-marks">{item.marks} mark{item.marks === 1 ? '' : 's'}</span>}
            </div>
            {mine?.result
              ? <><Result result={mine.result} /><button type="button" className="btn o sm" onClick={() => onSave(item.uid, null)}><Ic as={RotateCcw} />Try again</button></>
              : <button type="button" className="btn p sm" disabled={busy === item.uid} onClick={() => check(item)}><Ic as={CheckCircle2} />{busy === item.uid ? 'Checking…' : 'Check my answer'}</button>}
          </article>
        );
      })}
      </div>
    </div>
  );
}

/** Labs › Classified: the question book, solved on screen. */
export default function Classified({ onBack }) {
  const state = useApi(URL, b => b.data?.chapters || []);
  const [open, setOpen] = useState(null);
  const [saved, setSaved] = useState(readSaved);

  const save = (id, value) => setSaved(old => {
    const next = { ...old };
    if (value) next[id] = value; else delete next[id];
    try { localStorage.setItem(storeKey(), JSON.stringify(next)); } catch { /* storage full: keep it for this visit */ }
    return next;
  });
  const solved = (key) => Object.values(saved).filter(x => x.chapter === key && x.result).length;

  if (open) return <Chapter chapter={open} saved={saved} onSave={save} onBack={() => setOpen(null)} />;
  return (
    <div>
      <button type="button" className="btn o sm" onClick={onBack}><Ic as={ArrowLeft} />Back to Labs</button>
      <h3 className="cls-title">Classified</h3>
      {state.loading && !state.data && <Loading label="Opening the book…" />}
      {state.error && <ErrorNote error={state.error} onRetry={state.reload} />}
      {state.data && !state.data.length && <Empty>The question book is empty.</Empty>}
      <ul className="cls-list">
        {(state.data || []).map(c => (
          <li key={c.key}>
            <button type="button" className="card" onClick={() => { setOpen(c); window.scrollTo?.({ top: 0 }); }}>
              <i>{c.n}</i>
              <span><b>{c.title}</b><small>{solved(c.key)} of {c.count} solved</small><em><u style={{ width: `${(solved(c.key) / c.count) * 100}%` }} /></em></span>
              <Ic as={solved(c.key) ? ChevronRight : ArrowRight} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
