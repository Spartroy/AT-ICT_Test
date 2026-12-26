import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, ListChecks, Maximize2, Minimize2, Minus, Plus, Trophy } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { API_ENDPOINTS } from '../../../config/api';
import { Empty, ErrorNote, Ic, Loading, fmtDateTime } from '../../../components/portal/kit';
import { Dialog, usePortalUI } from '../../../components/portal/PortalUI';
import { cleanHtml, plainText } from '../../guide/guideLogic';
import { PROGRAMS, flatten, guideId, isTimed } from '../../guide/practical/practicalItems';
import FilePreview, { useFullscreen } from './FilePreview';
import guessSkill from './guessSkill';
import { SKILL_BY_ID, skillsOfGuide } from '../../student/learn/skillTreeLogic';
import { announceChange, useTeacherChange } from '../modals/form';
import PracticalPicker from './PracticalPicker';
import Shortcuts from './Shortcuts';
import useDeleteHomework from './useDeleteHomework';
import TableCard from './TableCard';
import LaptopFlight, { ZOOM_FLIGHT } from './LaptopFlight';
import { canFly } from './BookFlight';
import '../../../styles/classified-marking.css';
import '../../../styles/quizgen.css';

const URL = '/api/teacher/practical-submissions';
const WORDS = { accepted: 'Accepted', review: 'To review', redo: 'Sent back', missing: 'Files missing', none: 'Not handed in' };

/** Where one hand-in stands. A verdict wins over missing files. */
export const statusOf = (sub) => (!sub ? 'none' : sub.review?.status === 'accepted' ? 'accepted' : sub.review?.status === 'redo' ? 'redo' : sub.missing?.length ? 'missing' : 'review');
const waiting = (sub) => ['review', 'missing'].includes(statusOf(sub));

/** Marking one hand-in: the file on screen, with the guide's steps in a drawer that slides in from the side. */
function Marker({ student, page, sub, comment: hard, onReviewed, onClose }) {
  const { toast } = usePortalUI();
  const [flags, setFlags] = useState(() => new Set(sub.review?.steps || []));
  const [text, setText] = useState(sub.review?.comment || '');
  const [busy, setBusy] = useState(false);
  const hw = sub.homework; // set when this hand-in also counts for homework
  const [score, setScore] = useState(hw?.score ?? '');
  const [drawer, setDrawer] = useState(false);
  const [zoom, setZoom] = useState(1);
  // Full screen like the books, so the winter decorations stay out of the way of reading
  useEffect(() => {
    document.body.classList.add('sg-reading');
    return () => document.body.classList.remove('sg-reading');
  }, []);
  const required = page.sec.blocks.find(b => b.t === 'ptask')?.files?.filter(Boolean) || [];
  const boxes = [
    ...required.map(r => ({ label: r, file: sub.files.find(f => f.slot === r) })),
    ...sub.files.filter(f => !required.includes(f.slot)).map(f => ({ label: 'Other file', file: f }))
  ];
  const [at, setAt] = useState(() => Math.max(0, boxes.findIndex(b => b.file)));
  const box = boxes[at] || boxes[0];
  const stage = useRef(null);
  const [full, toggleFull] = useFullscreen(stage);
  // Anything typed or flagged but not sent is not lost by a stray click outside
  const { confirm } = usePortalUI();
  const dirty = String(score) !== String(hw?.score ?? '') || text !== (sub.review?.comment || '') || [...flags].sort().join() !== [...(sub.review?.steps || [])].sort().join();
  const close = async () => {
    if (!dirty || await confirm({ title: 'Leave without sending?', body: 'Your comment and flagged steps have not been sent to the student.', confirmLabel: 'Leave' })) onClose();
  };
  const steps = page.sec.blocks.filter(b => b.t === 'psteps').flatMap(b => b.items.map((s, i) => ({ n: (b.start || 1) + i, html: s[0] })));
  // The skill behind each flagged step: guessed from its wording, and the teacher can change it
  const skills = skillsOfGuide(sub.guide).map(id => SKILL_BY_ID.get(id));
  const [picked, setPicked] = useState({});
  const skillOf = (step) => picked[step.n] ?? guessSkill(plainText(step.html), skills);
  const toggle = (n) => setFlags(old => { const next = new Set(old); if (next.has(n)) next.delete(n); else next.add(n); return next; });

  const send = async (status) => {
    const value = score === '' ? null : Number(score);
    if (hw && value === null && status === 'accepted') return toast(`Give a score out of ${hw.max} first.`);
    if (value !== null && !(value >= 0 && value <= hw.max)) return toast(`The score must be between 0 and ${hw.max}.`);
    setBusy(true);
    try {
      const weak = steps.filter(s => flags.has(s.n)).map(s => ({ step: s.n, skill: skillOf(s), name: SKILL_BY_ID.get(skillOf(s))?.name || '' }));
      const res = await api.put(`${URL}/${sub.id}/review`, { status, comment: text, steps: [...flags], ...(status === 'redo' && { weak }) });
      if (value !== null) {
        await api.put(`/api/teacher/assignments/${hw.assignmentId}/students/${sub.student._id}`, { score: value, feedback: text.trim() });
        announceChange('assignment');
      }
      onReviewed(sub.id, res.data.review, value === null ? hw : { ...hw, score: value });
      toast(status === 'accepted' ? 'Accepted.' : 'Sent back to the student.');
      onClose();
    } catch (err) {
      toast(err?.message || "Couldn't save your review.");
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={close} size="pr-marker" label={`Mark ${student.name}`}>
      <header className="pr-mh">
        <button type="button" className="btn o sm" onClick={close}><Ic as={ArrowLeft} />Back to the table</button>
        <div className="pr-who">
          <h3>{student.name} · {PROGRAMS[page.ch.key]} · {plainText(page.sec.title)}</h3>
          <small className={`pr-st ${statusOf(sub)}`}>{WORDS[statusOf(sub)]}</small>
          <small className="sub"> · {fmtDateTime(sub.updatedAt || sub.submittedAt)}</small>
          {(hard || sub.note) && <p className="qz-pnote">{hard ? `Found hard: “${hard}”` : `“${sub.note}”`}</p>}
        </div>
        {/\.docx$/i.test(box?.file?.name || '') && (
          <div className="pr-zoom" role="group" aria-label="Zoom">
            <button type="button" aria-label="Zoom out" disabled={zoom <= 0.75} onClick={() => setZoom(z => z - 0.25)}><Ic as={Minus} /></button>
            <button type="button" className="pct" title="Back to 100%" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
            <button type="button" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom(z => z + 0.25)}><Ic as={Plus} /></button>
          </div>
        )}
      </header>
      <nav className="pr-tabs" aria-label="Files">
        {boxes.map((b, i) => (
          <button type="button" key={`${b.label}-${b.file?.url || i}`} className={`${i === at ? 'on' : ''} ${b.file ? '' : 'none'}`} aria-pressed={i === at} onClick={() => setAt(i)}>
            {b.label}{!b.file && <em>missing</em>}
          </button>
        ))}
      </nav>
      <div ref={stage} className={`pr-stage ${full ? 'full' : ''}`}>
        <div className="pr-view">
          {box?.file ? <FilePreview key={box.file.url} file={box.file} zoom={zoom} /> : <p className="pr-none">Nothing uploaded for this one.</p>}
          <div className="pr-float">
            {box?.file && <span>{box.file.name}</span>}
            {box?.file && <a href={`${API_ENDPOINTS.BASE_URL || ''}${box.file.url}`} target="_blank" rel="noreferrer" aria-label="Download" title="Download"><Ic as={Download} /></a>}
            <button type="button" onClick={toggleFull} aria-pressed={full}><Ic as={full ? Minimize2 : Maximize2} />{full ? 'Exit full screen' : 'Full screen'}</button>
          </div>
        </div>
        <button type="button" className={`pr-handle ${drawer ? 'open' : ''}`} aria-expanded={drawer} onClick={() => setDrawer(d => !d)}>
          <Ic as={ListChecks} /><span>{drawer ? 'Hide steps' : 'Show steps'}</span>{flags.size > 0 && <b>{flags.size}</b>}
        </button>
        <aside className={`pr-drawer ${drawer ? 'open' : ''}`} aria-label="Steps to redo">
          <p className="sub">Click any step the student should check again.</p>
          <ol className="pr-page">
            {steps.map(s => (
              <li key={s.n}>
                <button type="button" aria-pressed={flags.has(s.n)} onClick={() => toggle(s.n)}><i>{s.n}</i><span dangerouslySetInnerHTML={{ __html: cleanHtml(s.html) }} /></button>
                {flags.has(s.n) && skills.length > 0 && (
                  <label className="pr-skill">Weak skill
                    <select aria-label={`Skill for step ${s.n}`} value={skillOf(s)} onChange={(e) => setPicked(p => ({ ...p, [s.n]: e.target.value }))}>
                      <option value="">None</option>
                      {skills.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
                    </select>
                  </label>
                )}
              </li>
            ))}
          </ol>
        </aside>
      </div>
      <footer className="pr-foot">
        <textarea className="inp" rows={1} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="What should they fix? (optional)" aria-label="Comment to the student" />
        {hw && (
          <label className="pr-score" title={`Score for the homework “${hw.title}”`}>
            <input className="inp" type="number" min="0" max={hw.max} value={score} onChange={(e) => setScore(e.target.value)} placeholder="Score" aria-label={`Score out of ${hw.max}`} />
            <span>/ {hw.max}</span>
          </label>
        )}
        <button type="button" className="btn o" disabled={busy} onClick={() => send('redo')}>Send back{flags.size ? ` (${flags.size} step${flags.size === 1 ? '' : 's'})` : ''}</button>
        <button type="button" className="btn p" disabled={busy} onClick={() => send('accepted')}>Accept</button>
      </footer>
    </Dialog>
  );
}

/** Work › Practical Tasks: choose a program, a guide or task and a group; that group's laptops are laid on its table. */
export default function PracticalSubmissions({ canEdit = true }) {
  const { toast } = usePortalUI();
  const list = useApi(`${URL}?limit=2000`, b => b.data || { submissions: [], comments: [] });
  const people = useApi(`${API_ENDPOINTS.TEACHER.STUDENTS}?all=true&status=approved`, b => b.data?.students || []);
  const book = useApi(API_ENDPOINTS.GUIDE.PRACTICAL.BASE, b => b.data.content);
  const homework = useApi(`${API_ENDPOINTS.ASSIGNMENTS}?limit=200`, b => b.data?.assignments || []);
  useTeacherChange('assignment', homework.reload);
  const remove = useDeleteHomework(() => { homework.reload(); list.reload(); });
  const [chosen, setChosen] = useState(null); // { page, group }
  // The laptop in hand: { student, page, from, stage: 'opening' | 'open' | 'closing' }
  const [marking, setMarking] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const pages = useMemo(() => flatten(book.data?.chapters || []).filter(p => isTimed(p.sec)), [book.data]);
  const subs = useMemo(() => new Map((list.data?.submissions || []).map(s => [`${s.student._id}:${s.guide}`, s])), [list.data]);
  const said = useMemo(() => new Map((list.data?.comments || []).map(c => [`${c.student._id}:${c.guide}`, c.text])), [list.data]);
  const students = useMemo(() => {
    const byId = new Map((people.data || []).map(s => [String(s._id), { _id: String(s._id), name: `${s.firstName} ${s.lastName}`, group: s.group || '' }]));
    // Anyone who handed something in shows even if they are not on the approved list any more
    (list.data?.submissions || []).forEach(s => { if (!byId.has(String(s.student._id))) byId.set(String(s.student._id), { ...s.student, _id: String(s.student._id), group: s.student.group || '' }); });
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [people.data, list.data]);

  const loading = [list, people, book].find(x => x.loading && !x.data);
  const failed = [list, people, book].find(x => x.error);
  if (loading) return <Loading label="Loading submissions…" />;
  if (failed) return <ErrorNote error={failed.error} onRetry={failed.reload} />;
  if (!students.length) return <Empty icon={Trophy}>No students yet.</Empty>;

  const groups = [...new Set(students.map(s => s.group))].sort((a, b) => (!a) - (!b) || a.localeCompare(b));
  const subOf = (s, p) => subs.get(`${s._id}:${guideId(p.sec)}`);
  const count = (some, group) => students.filter(s => group === undefined || s.group === group).reduce((n, s) => n + some.filter(p => waiting(subOf(s, p))).length, 0);
  const reviewed = (id, review, hw) => list.setData(d => ({ ...d, submissions: d.submissions.map(s => (s.id === id ? { ...s, review, ...(hw && { homework: hw }) } : s)) }));

  // one row for each guide or task a group has handed something in for
  const rows = chosen ? [] : pages.flatMap(p => groups.flatMap(g => {
    const mine = students.filter(s => s.group === g);
    const handed = mine.filter(s => subOf(s, p)).length;
    if (!handed) return [];
    const id = guideId(p.sec);
    return [{
      key: `${id}:${g}`, tag: PROGRAMS[p.ch.key][0], color: `var(--prog-${p.ch.key})`, title: g ? `Group ${g}` : 'No group',
      detail: `${PROGRAMS[p.ch.key]} · ${/-cg/.test(id) ? 'Guide' : 'Task'} ${id.match(/\d+$/)[0]} · ${handed} of ${mine.length} handed in`,
      count: count([p], g), open: () => setChosen({ page: p, group: g })
    }];
  }));

  const later = (next) => { clearTimeout(timer.current); timer.current = setTimeout(next, ZOOM_FLIGHT); };
  const openLaptop = (student, at, e) => {
    if (!canFly()) return setMarking({ student, page: at, stage: 'open' });
    const from = e.currentTarget.querySelector('.cm-deck').getBoundingClientRect();
    setMarking({ student, page: at, from, stage: 'opening' });
    return later(() => setMarking(m => m && { ...m, stage: 'open' }));
  };
  const closeLaptop = () => {
    if (!marking.from) return setMarking(null);
    setMarking({ ...marking, stage: 'closing' });
    return later(() => setMarking(null));
  };

  const page = chosen?.page;
  const table = chosen && (chosen.group ? `Group ${chosen.group}` : 'No group');
  const [, , kind, number] = (page ? guideId(page.sec).match(/^(\w+)-(cg|ht)(\d+)$/) : null) || [];
  const sets = page ? (homework.data || []).filter(a => a.lesson?.program === page.ch.key && a.lesson?.kind === (kind === 'cg' ? 'guide' : 'task') && a.lesson?.number === Number(number)) : [];

  return (
    <div className="cm">
      <PracticalPicker pages={pages} groups={groups} chosen={chosen} waiting={count} onPick={setChosen} />
      {!chosen ? <Shortcuts rows={rows} empty="No hand-ins yet. Pick a program above to see any guide or task." /> : (
        <>
          <button type="button" className="btn o sm cm-back" onClick={() => setChosen(null)}>All tables</button>
          <div className="cm-room one">
            <section key={`${page.sec.id}:${chosen.group}`} className="cm-table" aria-label={table}>
              <h3>{table}</h3>
              <div className="cm-top">
                <TableCard title={`${PROGRAMS[page.ch.key]} · ${kind === 'cg' ? 'Guide' : 'Task'} ${number}`}
                  sets={sets.map(a => ({ id: a._id, title: a.title, dueDate: a.dueDate }))} onDelete={canEdit ? remove : null} />
                {students.filter(s => s.group === chosen.group).map(s => {
                  const sub = subOf(s, page);
                  const st = statusOf(sub);
                  return (
                    <button type="button" key={s._id} className={`cm-laptop ${st} ${marking?.student._id === s._id ? 'gone' : ''}`} style={{ '--c': `var(--prog-${page.ch.key})` }} aria-label={`${s.name}: ${WORDS[st]}`}
                      onClick={e => (sub ? openLaptop(s, page, e) : toast(`${s.name} hasn't handed this in yet.`))}>
                      <span className="cm-screen"><b>{PROGRAMS[page.ch.key]}</b><small>{kind === 'cg' ? 'Guide' : 'Task'} {number}</small></span>
                      <span className="cm-deck" />
                      {st === 'review' && <em className="ribbon">To review</em>}
                      {st === 'missing' && <em className="ribbon">Files missing</em>}
                      {st === 'redo' && <em className="ribbon redo">Redo</em>}
                      {st === 'accepted' && <em className="seal">{sub.homework?.score ?? '✓'}</em>}
                      <span className="cm-name" aria-hidden="true">{s.name}<small>{WORDS[st]}</small></span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}
      {marking?.stage === 'open' && subOf(marking.student, marking.page) && (
        <Marker student={marking.student} page={marking.page} sub={subOf(marking.student, marking.page)} comment={said.get(`${marking.student._id}:${guideId(marking.page.sec)}`)} onReviewed={reviewed} onClose={closeLaptop} />
      )}
      {marking?.from && marking.stage !== 'open' && (
        <LaptopFlight from={marking.from} program={marking.page.ch.key} name={marking.student.name} closing={marking.stage === 'closing'}
          label={`${PROGRAMS[marking.page.ch.key]} · ${/-cg/.test(marking.page.sec.id) ? 'Guide' : 'Task'} ${marking.page.sec.id.match(/\d+$/)[0]}`} />
      )}
    </div>
  );
}
