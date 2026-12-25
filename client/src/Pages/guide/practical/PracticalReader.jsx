import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, Flag, ListTree, Lock, Play } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { useLearnPreview } from '../../../lib/learnPreview';
import { Dialog, usePortalUI } from '../../../components/portal/PortalUI';
import { GuideCtx, stepKey } from '../GuideBlocks';
import { SectionView } from '../GuideChapter';
import { plainText, sectionNum } from '../guideLogic';
import useShrinkNav from '../useShrinkNav';
import TaskTimer from './TaskTimer';
import { HandIn, Leaderboard, Struggles } from './HandIn';
import { flatten, forGulf, guideId, isTimed, programName } from './practicalItems';

const Icon = ({ as: I }) => <I className="sg-i" aria-hidden="true" />;
// What stands for each program when the list is shrunk to a rail
const ICON_LETTERS = { word: 'W', powerpoint: 'P', access: 'A', excel: 'X' };
const URL = '/api/student/practical-times';
const IDLE = { state: 'idle', seconds: 0, pausesLeft: 2 };
const stamp = (timer) => ({ ...timer, at: Date.now() });

const readSummary = (body) => ({
  gulf: !!body.data?.gulf,
  pending: body.data?.pending || [],
  lock: !!body.data?.lock,
  times: Object.fromEntries(Object.entries(body.data?.times || {}).map(([k, v]) => [k, { ...v, timer: stamp(v.timer) }]))
});

/** Programs, and under the open one its guides and its tasks. */
export function Nav({ chapters, items, item, gulf, times, onOpen }) {
  const [open, setOpen] = useState(false);
  const rail = useShrinkNav();
  const go = (next) => { onOpen(next); setOpen(false); };
  // One of Guides / Tasks is open at a time; moving to another page opens the list it is in.
  const kind = item.task ? 'task' : 'guide';
  const [shown, setShown] = useState({ id: item.sec.id, kind });
  if (shown.id !== item.sec.id) setShown({ id: item.sec.id, kind });
  const group = (ci, title, cls) => {
    const list = items.filter(i => i.ci === ci && (i.task ? 'task' : 'guide') === cls);
    const expanded = shown.kind === cls;
    return list.length > 0 && (
      <div className={`sg-pn-group ${cls} ${expanded ? 'open' : ''}`}>
        <button type="button" className="sg-pn-h" aria-expanded={expanded} onClick={() => setShown(v => ({ ...v, kind: expanded ? null : cls }))}>
          <Icon as={cls === 'task' ? Flag : BookOpen} />{title}<Icon as={ChevronDown} />
        </button>
        <div className="sg-fold">
          <ul>
            {list.map(i => {
              const t = times[guideId(i.sec)];
              return (
                <li key={i.sec.id}>
                  <button type="button" className={i.sec.id === item.sec.id ? 'on' : ''} aria-current={i.sec.id === item.sec.id ? 'page' : undefined} onClick={() => go(i)}>
                    <i>{sectionNum(i.sec)}</i><span>{plainText(i.sec.title)}</span>
                    {t?.grade && <em title={`Your grade: ${t.grade}`}>{t.grade}</em>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
  };
  return (
    <nav className={`sg-nav sg-pn ${open ? 'open' : ''} ${rail.mini ? 'mini' : ''}`} aria-label="Guides and tasks" {...rail.props}>
      <button type="button" className="sg-nav-toggle" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <Icon as={ListTree} />
        <span><small>{programName(item.ch, gulf)}</small><b>{plainText(item.sec.title)}</b></span>
        <Icon as={ChevronDown} />
      </button>
      <div className="sg-nav-body">
        {chapters.map((ch, ci) => (
          <div key={ch.id} className={`sg-app-${ch.key}`}>
            <button type="button" className={`sg-nav-ch ${ci === item.ci ? 'on' : ''}`} aria-expanded={ci === item.ci} onClick={() => go(items.find(i => i.ci === ci))}>
              <i className="sg-nav-mini" aria-hidden="true">{ICON_LETTERS[ch.key] || 'WE'}</i>
              <span>{programName(ch, gulf)}</span>
            </button>
            <div className={`sg-fold sg-prog ${ci === item.ci ? 'open' : ''}`}>
              <div>{group(ci, 'Guides', 'guide')}{group(ci, 'Tasks', 'task')}</div>
            </div>
          </div>
        ))}
      </div>
    </nav>
  );
}

/** One guide or task on its own page: the timer on its title card, the upload and the leaderboard under it. */
function Item({ item, summary, preview, fromHomework }) {
  const { toast } = usePortalUI();
  const guide = guideId(item.sec);
  const timed = isTimed(item.sec);
  const minutes = item.sec.blocks.find(b => b.t === 'ptask')?.minutes;
  const board = useApi(!timed || preview ? null : `${URL}/${guide}/board`);
  const [busy, setBusy] = useState(false);
  const [nudge, setNudge] = useState(0); // hand-in pressed while still solving
  const timer = summary.data?.times[guide]?.timer || IDLE;

  const patch = (change) => summary.setData(d => ({ ...d, times: { ...d?.times, [guide]: { ...d?.times?.[guide], ...change } } }));

  const act = async (action) => {
    if (preview) return toast('You are previewing as a student, so the timer is off.');
    setBusy(true);
    try {
      const res = await api.post(`${URL}/${guide}/${action}`, {});
      patch({ timer: stamp(res.data.timer) });
    } catch (err) {
      toast(err?.message || "Couldn't reach the timer. Please try again.");
      summary.reload();
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const submit = async (files, slots, note, onProgress) => {
    const fd = new FormData();
    files.forEach(f => fd.append('homework', f));
    fd.append('slots', JSON.stringify(slots));
    fd.append('note', note);
    const res = await api.upload(`${URL}/${guide}/submit`, fd, onProgress);
    board.setData(res.data.board);
    patch({
      ...(res.data.result && !res.data.result.incomplete ? { timer: stamp(IDLE) } : {}),
      grade: res.data.board.grade, best: res.data.board.best,
      submission: { files: res.data.files || [], missing: res.data.missing || [], review: null }
    });
    return res.data;
  };

  // Ticks and the comment are saved as the student goes; a teacher's preview keeps them on screen only.
  const [mine, setMine] = useState({ done: null, hard: null });
  const saved = summary.data?.times[guide];
  const done = new Set(mine.done || saved?.done || []);
  const hard = mine.hard ?? saved?.hard ?? '';
  const save = async (change) => {
    setMine(m => ({ ...m, ...change }));
    if (preview) return true;
    try {
      await api.put(`${URL}/${guide}/notes`, change);
      patch(change);
      return true;
    } catch {
      return false;
    }
  };
  const ticks = {
    has: (k) => done.has(k),
    toggle: async (k) => {
      const next = new Set(done);
      if (next.has(k)) next.delete(k); else next.add(k);
      if (!(await save({ done: [...next] }))) toast("Couldn't save your tick. Please try again.");
    }
  };
  const keys = item.sec.blocks.filter(b => b.t === 'psteps').flatMap(b => b.items.map(s => stepKey(b.id, s[0])));
  const ticked = keys.filter(k => done.has(k)).length;
  const ready = preview || !summary.loading;

  // With the lock on (the teacher's switch), the steps are only on screen while the clock runs, so working time is
  // collected for every guide and task. Work sent back to redo stays open. With the lock off, opening homework starts the clock.
  const homework = !!summary.data?.pending?.includes(guide);
  const untouched = timed && !preview && timer.state === 'idle' && !saved?.submission && homework;
  const locked = timed && !preview && !!summary.data?.lock && timer.state !== 'running' && saved?.submission?.review?.status !== 'redo';
  const covered = locked || (timed && !preview && summary.loading && !summary.data);
  const [asking, setAsking] = useState(true);
  const started = useRef(false);
  useEffect(() => {
    if (!fromHomework || !untouched || locked || started.current) return;
    started.current = true;
    act('start');
    toast('Your timer has started. Press Finish when you are done.');
  });

  const review = saved?.submission?.review;
  const flags = review?.status === 'redo' ? new Set(review.steps) : undefined;
  const listed = item.sec.blocks.find(b => b.t === 'ptask')?.files?.filter(Boolean);
  const required = listed?.length ? listed : ['Evidence document'];
  const ctx = { editing: false, ticks: ready ? ticks : undefined, flags };
  return (
    <>
      {review && (
        <div className={`sg-review ${review.status}`} role="status">
          <b>{review.status === 'accepted' ? 'Your teacher accepted this work.' : 'Your teacher sent this back to redo.'}</b>
          {review.status === 'redo' && review.steps.length > 0 && <span>Check step {review.steps.join(', ')} again.</span>}
          {review.comment && <span>“{review.comment}”</span>}
        </div>
      )}
      {timed && <div className="sg-dock"><TaskTimer minutes={minutes} timer={timer} onAction={act} busy={busy || summary.loading} nudge={nudge} /></div>}
      {locked && (
        <div className="sg-lock">
          <Icon as={Lock} />
          <b>{timer.state === 'paused' ? 'Paused. Resume to see the steps again.'
            : timer.state === 'finished' ? 'You pressed Finish. Hand in your work below.'
              : `${plainText(item.sec.title)}${homework ? ' is homework' : ''}. Press Start to see the steps.`}</b>
          {timer.state === 'paused' && <button type="button" className="sg-btn pri" disabled={busy} onClick={() => act('resume')}><Icon as={Play} />Resume</button>}
          {timer.state === 'idle' && <button type="button" className="sg-btn pri" disabled={busy} onClick={() => act('start')}><Icon as={Play} />Start the timer</button>}
        </div>
      )}
      <Dialog open={locked && timer.state === 'idle' && asking} onClose={() => setAsking(false)} label="Start the timer first">
        <div className="sg-lockask">
          <Icon as={Lock} />
          <h3>Start the timer first</h3>
          <p>The steps of this task stay covered until you press Start.{minutes ? ` The book time is ${minutes} minutes.` : ''} Press Finish when you are done, then hand in.</p>
          <div>
            <button type="button" className="btn o" onClick={() => setAsking(false)}>Not now</button>
            <button type="button" className="btn p" disabled={busy} onClick={() => { setAsking(false); act('start'); }}><Icon as={Play} />Start the timer</button>
          </div>
        </div>
      </Dialog>
      <div className={covered ? 'sg-veil' : undefined} inert={covered ? '' : undefined}>
        <GuideCtx.Provider value={ctx}>
          <div className="sg-chapter">
            <SectionView sec={item.sec} path={['chapters', item.ci, 'secs', item.si]} index={item.si} />
          </div>
        </GuideCtx.Provider>
      </div>
      {!covered && keys.length > 0 && (
        <div className="sg-progress" role="status">
          <i><em style={{ width: `${(ticked / keys.length) * 100}%` }} /></i>
          <span>{ticked === keys.length ? 'All steps ticked. Nice work!' : `${ticked} of ${keys.length} steps done`}</span>
        </div>
      )}
      {!covered && <div className="sg-end"><span>End of {plainText(item.sec.title)}</span></div>}
      {timed && (!covered || timer.state === 'finished' || !!saved?.submission) && (
        <div className="sg-finish">
          {ready && <Struggles value={hard} onSave={(text) => save({ hard: text })} preview={preview} />}
          <HandIn timer={timer} onSubmit={submit} onBlocked={() => setNudge(n => n + 1)} preview={preview} note={hard} required={required} submission={saved?.submission} />
          <Leaderboard board={board.data} />
        </div>
      )}
    </>
  );
}

/** The practical guidance as students use it: `?ch=word&s=word-cg1`. */
export default function PracticalReader({ content }) {
  const preview = useLearnPreview();
  const summary = useApi(preview ? null : URL, readSummary);
  const gulf = !!summary.data?.gulf;
  const chapters = useMemo(() => (gulf ? forGulf(content.chapters) : content.chapters), [content, gulf]);
  const items = useMemo(() => flatten(chapters), [chapters]);
  const [params, setParams] = useSearchParams();
  const top = useRef(null);

  const s = params.get('s');
  let at = items.findIndex(i => guideId(i.sec) === s);
  if (at === -1) at = Math.max(0, items.findIndex(i => i.ch.key === params.get('ch')));
  const item = items[at];

  const open = (target) => {
    const next = new URLSearchParams(params);
    next.set('ch', target.ch.key);
    next.set('s', guideId(target.sec));
    next.delete('hw');
    setParams(next, { replace: true });
  };

  // A new page starts at the top.
  useEffect(() => {
    if (params.get('s')) top.current?.scrollIntoView?.({ block: 'start' });
    // Only when the page changes, not on every param change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get('s')]);

  // Pages slide in from the side they are on in the list.
  const [trail, setTrail] = useState({ at, dir: '' });
  if (trail.at !== at) setTrail({ at, dir: at > trail.at ? 'from-right' : 'from-left' });

  if (!item) return null;
  const prev = items[at - 1];
  const next = items[at + 1];
  const kindOf = (i) => (i.ci !== item.ci ? programName(i.ch, gulf) : i.task ? 'task' : 'guide');

  return (
    <div ref={top}>
      <div className="sg-layout">
        <Nav chapters={chapters} items={items} item={item} gulf={gulf} times={summary.data?.times || {}} onOpen={open} />
        <main className={`sg-paper sg-app-${item.ch.key} sg-kind-${item.task ? 'task' : 'guide'}`}>
          <div key={item.sec.id} className={`sg-slide ${trail.dir}`}>
            <div className="sg-crumb"><b>{programName(item.ch, gulf)}</b><span>{item.task ? 'Task' : 'Guide'}</span></div>
            <Item item={item} summary={summary} preview={preview} fromHomework={params.get('hw') === '1'} />
          </div>
          <div className="sg-pager">
            {prev ? <button type="button" className="sg-btn" onClick={() => open(prev)}><Icon as={ArrowLeft} /><span><small>Previous {kindOf(prev)}</small>{plainText(prev.sec.title)}</span></button> : <span />}
            {next ? <button type="button" className="sg-btn pri" onClick={() => open(next)}><span><small>Next {kindOf(next)}</small>{plainText(next.sec.title)}</span><Icon as={ArrowRight} /></button> : <span />}
          </div>
        </main>
      </div>
    </div>
  );
}
