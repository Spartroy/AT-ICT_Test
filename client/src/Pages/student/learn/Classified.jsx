import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, ListTree, RotateCcw } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { Empty, ErrorNote, Ic, Loading } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import GuideScreen from '../../guide/GuideScreen';
import useShrinkNav from '../../guide/useShrinkNav';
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

/** Questions grouped by the page of the printed book they start on. */
const sheets = (items) => items.reduce((out, item) => {
  const last = out[out.length - 1];
  if (last && last.page === item.page) last.items.push(item);
  else out.push({ page: item.page, items: [item] });
  return out;
}, []);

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

/** The chapters of the book, down the side; a "Contents" bar on a phone. */
function Contents({ chapters, current, solved, onSelect }) {
  const [open, setOpen] = useState(false);
  const rail = useShrinkNav();
  const ch = chapters[current];
  return (
    <nav className={`sg-nav ${open ? 'open' : ''} ${rail.mini ? 'mini' : ''}`} aria-label="Chapters" {...rail.props}>
      <button type="button" className="sg-nav-toggle" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <Ic as={ListTree} />
        <span><small>Contents</small><b>Chapter {ch.n} · {ch.title}</b></span>
        <Ic as={ChevronDown} />
      </button>
      <div className="sg-nav-body">
        <div className="sg-nav-phase">Chapters</div>
        {chapters.map((c, i) => (
          <button type="button" key={c.key} className={`sg-nav-ch ${i === current ? 'on' : ''}`} aria-current={i === current ? 'page' : undefined} onClick={() => { onSelect(i); setOpen(false); }}>
            <i>{c.key}</i>
            <span>{c.title}</span>
            {solved(c.key) >= c.count
              ? <em className="sg-nav-act done" title="All questions solved"><Ic as={Check} /></em>
              : solved(c.key) > 0 && <em className="cls-count">{solved(c.key)}/{c.count}</em>}
          </button>
        ))}
      </div>
    </nav>
  );
}

function Chapter({ chapter, saved, onSave }) {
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

  if (state.loading && !state.data) return <Loading label="Opening the chapter…" />;
  if (state.error) return <ErrorNote error={state.error} onRetry={state.reload} />;
  return sheets(state.data || []).map(sheet => (
    <section className="cls-sheet" key={sheet.page}>
      {sheet.items.map(item => {
        const mine = saved[item.uid];
        return (
          <article className="cls-q" key={item.uid} aria-label={`Question ${item.number}`}>
            <header><i>{item.number}</i></header>
            <div className="cls-answer">
              <div inert={mine?.result ? '' : undefined}>
                <ClassifiedQuestion item={item} value={mine?.answer} onChange={answer => onSave(item.uid, { answer, chapter: chapter.key })} />
              </div>
              {!item.blocks.some(b => b.t === 'm') && item.marks > 0 && <span className="cls-marks">{item.marks} mark{item.marks === 1 ? '' : 's'}</span>}
              {mine?.result
                ? <><Result result={mine.result} /><button type="button" className="btn o sm" onClick={() => onSave(item.uid, null)}><Ic as={RotateCcw} />Try again</button></>
                : <button type="button" className="btn p sm" disabled={busy === item.uid} onClick={() => check(item)}><Ic as={CheckCircle2} />{busy === item.uid ? 'Checking…' : 'Check my answer'}</button>}
            </div>
          </article>
        );
      })}
      <span className="cls-page">{sheet.page}</span>
    </section>
  ));
}

/** Labs › Classified: the question book solved on screen, full screen like the guides: `?lab=classified&ch=1`. */
export default function Classified({ onBack }) {
  const state = useApi(URL, b => b.data?.chapters || []);
  const [params, setParams] = useSearchParams();
  const [saved, setSaved] = useState(readSaved);
  const top = useRef(null);

  const chapters = state.data || [];
  const current = Math.max(0, chapters.findIndex(c => c.key === params.get('ch')));
  const ch = chapters[current];

  const select = (index) => {
    const next = new URLSearchParams(params);
    next.set('ch', chapters[index].key);
    setParams(next, { replace: true });
  };
  // A new chapter starts at the top.
  useEffect(() => {
    if (params.get('ch')) top.current?.scrollIntoView?.({ block: 'start' });
    // Only when the chapter changes, not on every param change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get('ch')]);

  const save = (id, value) => setSaved(old => {
    const next = { ...old };
    if (value) next[id] = value; else delete next[id];
    try { localStorage.setItem(storeKey(), JSON.stringify(next)); } catch { /* storage full: keep it for this visit */ }
    return next;
  });
  const solved = (key) => Object.values(saved).filter(x => x.chapter === key && x.result).length;

  const screen = (children) => <GuideScreen title="Classified" pdf backLabel="Back to Labs" onClose={onBack}>{children}</GuideScreen>;
  if (state.loading && !state.data) return screen(<Loading label="Opening the book…" />);
  if (state.error) return screen(<ErrorNote error={state.error} onRetry={state.reload} />);
  if (!ch) return screen(<Empty>The question book is empty.</Empty>);

  const prev = chapters[current - 1];
  const next = chapters[current + 1];
  return screen(
    <div ref={top}>
      <div className="sg-layout">
        <Contents chapters={chapters} current={current} solved={solved} onSelect={select} />
        <main className="sg-paper">
          <header className="cls-sheet cls-cover">
            <small>Chapter {ch.n}</small>
            <h1>{ch.title}</h1>
            <p>{solved(ch.key)} of {ch.count} questions solved</p>
            <i><em style={{ width: `${(solved(ch.key) / ch.count) * 100}%` }} /></i>
          </header>
          <Chapter key={ch.key} chapter={ch} saved={saved} onSave={save} />
          <div className="sg-pager">
            {prev ? <button type="button" className="sg-btn" onClick={() => select(current - 1)}><Ic as={ArrowLeft} /><span><small>Previous</small>Chapter {prev.n} · {prev.title}</span></button> : <span />}
            {next ? <button type="button" className="sg-btn pri" onClick={() => select(current + 1)}><span><small>Next chapter</small>Chapter {next.n} · {next.title}</span><Ic as={ArrowRight} /></button> : <span />}
          </div>
        </main>
      </div>
    </div>
  );
}
