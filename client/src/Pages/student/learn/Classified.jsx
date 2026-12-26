import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, ListTree, RotateCcw } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { Empty, ErrorNote, Ic, Loading } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import GuideScreen from '../../guide/GuideScreen';
import useShrinkNav from '../../guide/useShrinkNav';
import PhaseGroup, { useOpenPhase } from '../../guide/PhaseGroup';
import { groupChapters } from '../../guide/guideLogic';
import ClassifiedQuestion from './ClassifiedQuestion';
import { InkProvider, InkToolbar } from './handwriting';
import useAutosave from './useAutosave';
import { sheets } from './classifiedShared';
import '../../../styles/quizgen.css';

const URL = '/api/theory-quiz/student/classified';

/**
 * The work is kept on the server. This device holds only what has not got there yet (offline, or the tab closed
 * too soon), which is sent the next time the chapter opens.
 */
const storeKey = () => {
  try { return `classified:${JSON.parse(localStorage.getItem('user'))?.id || 'me'}`; } catch { return 'classified:me'; }
};
const readLocal = () => {
  try { return JSON.parse(localStorage.getItem(storeKey())) || {}; } catch { return {}; }
};
const keepLocal = (uid, entry) => {
  const next = readLocal();
  if (entry) next[uid] = entry; else delete next[uid];
  try { localStorage.setItem(storeKey(), JSON.stringify(next)); } catch { /* storage full: the server copy is on its way */ }
};

const isEmpty = (v) => (v && typeof v === 'object' ? Object.values(v).every(isEmpty) : !v);

/** The mark, what was right, and the mark scheme. */
function Result({ result }) {
  const { grade, model, tip } = result;
  if (grade.handwritten) {
    return (
      <div className="cls-result" role="status">
        <b>{grade.max} mark{grade.max === 1 ? '' : 's'}</b>
        <small>You wrote this by hand: compare it with the mark scheme below.</small>
        <div className="qz-model"><small>Mark scheme</small>{String(model).split('\n').map((line, i) => <p key={i}>{line}</p>)}</div>
        {tip && <small>Tip: {tip}</small>}
      </div>
    );
  }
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
  const groups = groupChapters(chapters);
  const [shown, toggle] = useOpenPhase(groups, current);
  return (
    <nav className={`sg-nav ${open ? 'open' : ''} ${rail.mini ? 'mini' : ''}`} aria-label="Chapters" {...rail.props}>
      <button type="button" className="sg-nav-toggle" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <Ic as={ListTree} />
        <span><small>Contents</small><b>Chapter {ch.n} · {ch.title}</b></span>
        <Ic as={ChevronDown} />
      </button>
      <div className="sg-nav-body">
        {groups.map(group => (
          <PhaseGroup key={group.title} title={group.title} open={shown === group.title} onToggle={() => toggle(group.title)}>
            {group.items.map(({ ch: c, index: i }) => (
              <button type="button" key={c.key} className={`sg-nav-ch ${i === current ? 'on' : ''}`} aria-current={i === current ? 'page' : undefined} onClick={() => { onSelect(i); setOpen(false); }}>
                <i><span className="sg-nav-mini" aria-hidden="true">CH </span>{c.key}</i>
                <span>{c.title}</span>
                {solved(c.key) >= c.count
                  ? <em className="sg-nav-act done" title="All questions solved"><Ic as={Check} /></em>
                  : solved(c.key) > 0 && <em className="cls-count">{solved(c.key)}/{c.count}</em>}
              </button>
            ))}
          </PhaseGroup>
        ))}
      </div>
    </nav>
  );
}

function Chapter({ chapter, onSolved }) {
  const toast = useToast();
  const state = useApi(`${URL}/${chapter.key}`, b => ({ items: b.data?.items || [], saved: b.data?.saved || {} }));
  const [mineNow, setMineNow] = useState({}); // changes made on this visit; null = cleared
  const [busy, setBusy] = useState('');
  const { saving, queue, flush, settle } = useAutosave(async (uid, answer) => {
    await api.put(`${URL}/${chapter.key}`, { id: uid, answer });
    if (JSON.stringify(readLocal()[uid]?.answer ?? null) === JSON.stringify(answer)) keepLocal(uid, null);
  });

  // What this device still holds goes over the server's copy, and is sent to it.
  const [unsent] = useState(() => Object.fromEntries(Object.entries(readLocal()).filter(([, x]) => x?.chapter === chapter.key)));
  useEffect(() => { Object.entries(unsent).forEach(([uid, x]) => queue(uid, x.answer)); }, [unsent, queue]);

  const saved = { ...state.data?.saved, ...unsent, ...mineNow };
  const solvedNow = Object.values(saved).filter(x => x?.result).length;
  useEffect(() => { if (state.data) onSolved(chapter.key, solvedNow); }, [state.data, solvedNow, chapter.key, onSolved]);

  const write = (uid, answer) => {
    setMineNow(m => ({ ...m, [uid]: { answer } }));
    keepLocal(uid, { answer, chapter: chapter.key });
    queue(uid, answer);
  };
  const retry = (uid) => {
    setMineNow(m => ({ ...m, [uid]: null }));
    keepLocal(uid, { answer: null, chapter: chapter.key });
    queue(uid, null);
  };

  const items = state.data?.items || [];
  const answered = items.filter(i => !saved[i.uid]?.result && !isEmpty(saved[i.uid]?.answer));
  const blank = items.filter(i => !saved[i.uid]?.result).length - answered.length;

  /** Marks every answer not checked yet, one after another; what is still empty stays open. */
  const checkAll = async () => {
    if (!answered.length) return toast('Answer a question first.');
    let done = 0;
    try {
      for (const { uid } of answered) {
        const { answer } = saved[uid];
        setBusy(`Checking ${done + 1} of ${answered.length}…`);
        await settle(uid);
        try {
          const res = await api.post(`${URL}/check`, { id: uid, answer });
          keepLocal(uid, null);
          setMineNow(m => ({ ...m, [uid]: { answer, result: res.data } }));
          done += 1;
        } catch (err) {
          queue(uid, answer);
          throw err;
        }
      }
      toast(`Checked ${done} answer${done === 1 ? '' : 's'}. The marks are under each question.`);
    } catch (err) {
      toast(err.message || "Couldn't check your answers. Please try again.");
    } finally {
      setBusy('');
    }
    return undefined;
  };

  if (state.loading && !state.data) return <Loading label="Opening the chapter…" />;
  if (state.error) return <ErrorNote error={state.error} onRetry={state.reload} />;
  const notSaved = saving === 'failed' && <p className="cls-offline" role="alert">Not saved yet. Your work is kept on this device. <button type="button" className="btn o sm" onClick={flush}>Try again</button></p>;
  const pages = sheets(state.data?.items || []).map(sheet => (
    <section className="cls-sheet" key={sheet.page}>
      {sheet.items.map(item => {
        const mine = saved[item.uid];
        return (
          <article className="cls-q" key={item.uid} aria-label={`Question ${item.number}`}>
            <header><i>{item.number}</i></header>
            <div className="cls-answer">
              <div inert={mine?.result || busy ? '' : undefined}>
                <ClassifiedQuestion item={item} value={mine?.answer} onChange={answer => write(item.uid, answer)} />
              </div>
              {!item.blocks.some(b => b.t === 'm') && item.marks > 0 && <span className="cls-marks">{item.marks} mark{item.marks === 1 ? '' : 's'}</span>}
              {mine?.result && <><Result result={mine.result} /><button type="button" className="btn o sm" onClick={() => retry(item.uid)}><Ic as={RotateCcw} />Try again</button></>}
            </div>
          </article>
        );
      })}
      <span className="cls-page">{sheet.page}</span>
    </section>
  ));
  return (
    <>
      {notSaved}
      {pages}
      {(answered.length > 0 || blank > 0) && (
        <div className="sg-pager cls-handin">
          <span>{answered.length} answer{answered.length === 1 ? '' : 's'} to check{blank ? `, ${blank} still empty` : ''}</span>
          <button type="button" className="sg-btn pri" disabled={!!busy} onClick={checkAll}><Ic as={CheckCircle2} />{busy || 'Check my answers'}</button>
        </div>
      )}
    </>
  );
}

/** Labs › Classified: the question book solved on screen, full screen like the guides: `?lab=classified&ch=1`. */
export default function Classified({ onBack }) {
  const state = useApi(URL, b => b.data?.chapters || []);
  const [params, setParams] = useSearchParams();
  const [counts, setCounts] = useState({}); // chapter -> solved, as seen on this visit
  const count = useCallback((key, n) => setCounts(c => (c[key] === n ? c : { ...c, [key]: n })), []);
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

  const solved = (key) => counts[key] ?? chapters.find(c => c.key === key)?.solved ?? 0;

  const screen = (children) => <GuideScreen title="Classified" pdf backLabel="Back to Labs" onClose={onBack}>{children}</GuideScreen>;
  if (state.loading && !state.data) return screen(<Loading label="Opening the book…" />);
  if (state.error) return screen(<ErrorNote error={state.error} onRetry={state.reload} />);
  if (!ch) return screen(<Empty>The question book is empty.</Empty>);

  const prev = chapters[current - 1];
  const next = chapters[current + 1];
  return screen(
    <InkProvider>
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
          <Chapter key={ch.key} chapter={ch} onSolved={count} />
          <div className="sg-pager">
            {prev ? <button type="button" className="sg-btn" onClick={() => select(current - 1)}><Ic as={ArrowLeft} /><span><small>Previous</small>Chapter {prev.n} · {prev.title}</span></button> : <span />}
            {next ? <button type="button" className="sg-btn pri" onClick={() => select(current + 1)}><span><small>Next chapter</small>Chapter {next.n} · {next.title}</span><Ic as={ArrowRight} /></button> : <span />}
          </div>
        </main>
      </div>
      <InkToolbar />
    </div>
    </InkProvider>
  );
}
