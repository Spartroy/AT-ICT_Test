import React, { useMemo, useRef, useState } from 'react';
import { ChevronRight, Download, ListChecks, Maximize2, Minimize2, Trophy, X } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { API_ENDPOINTS } from '../../../config/api';
import { Chips, Empty, ErrorNote, Ic, Loading, SearchBox, fmtDateTime, initials } from '../../../components/portal/kit';
import { Dialog, usePortalUI } from '../../../components/portal/PortalUI';
import { Choice, Reveal } from '../modals/MaterialWizard';
import { cleanHtml, plainText } from '../../guide/guideLogic';
import { PROGRAMS, flatten, guideId, isTimed } from '../../guide/practical/practicalItems';
import FilePreview, { useFullscreen } from './FilePreview';
import guessSkill from './guessSkill';
import { SKILL_BY_ID, skillsOfGuide } from '../../student/learn/skillTreeLogic';
import { announceChange } from '../modals/form';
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
        <div className="pr-who">
          <h3>{student.name} · {PROGRAMS[page.ch.key]} · {plainText(page.sec.title)}</h3>
          <small className={`pr-st ${statusOf(sub)}`}>{WORDS[statusOf(sub)]}</small>
          <small className="sub"> · {fmtDateTime(sub.updatedAt || sub.submittedAt)}</small>
          {(hard || sub.note) && <p className="qz-pnote">{hard ? `Found hard: “${hard}”` : `“${sub.note}”`}</p>}
        </div>
        <button type="button" className="ib x" aria-label="Close" onClick={close}><Ic as={X} /></button>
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
          {box?.file ? <FilePreview key={box.file.url} file={box.file} /> : <p className="pr-none">Nothing uploaded for this one.</p>}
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

/** Work › Practicals: a tree of groups and students, or a step-by-step pick by program. Marking opens on top. */
export default function PracticalSubmissions() {
  const list = useApi(`${URL}?limit=2000`, b => b.data || { submissions: [], comments: [] });
  const people = useApi(`${API_ENDPOINTS.TEACHER.STUDENTS}?all=true&status=approved`, b => b.data?.students || []);
  const book = useApi(API_ENDPOINTS.GUIDE.PRACTICAL.BASE, b => b.data.content);
  const [view, setView] = useState('group');
  const [openGroups, setOpenGroups] = useState({});
  const [studentId, setStudent] = useState(null);
  const [app, setApp] = useState(null);
  const [kind, setKind] = useState(null);
  const [guide, setGuide] = useState(null);
  const [group, setGroup] = useState(null);
  const [marking, setMarking] = useState(null);
  const [q, setQ] = useState('');

  const pages = useMemo(() => flatten(book.data?.chapters || []).filter(p => isTimed(p.sec)), [book.data]);
  const subs = useMemo(() => new Map((list.data?.submissions || []).map(s => [`${s.student._id}:${s.guide}`, s])), [list.data]);
  const said = useMemo(() => new Map((list.data?.comments || []).map(c => [`${c.student._id}:${c.guide}`, c.text])), [list.data]);
  const students = useMemo(() => {
    const byId = new Map((people.data || []).map(s => [String(s._id), { _id: String(s._id), name: `${s.firstName} ${s.lastName}`, group: s.group || null }]));
    // Anyone who handed something in shows even if they are not on the approved list any more
    (list.data?.submissions || []).forEach(s => { if (!byId.has(String(s.student._id))) byId.set(String(s.student._id), { ...s.student, _id: String(s.student._id) }); });
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [people.data, list.data]);

  const loading = [list, people, book].find(x => x.loading && !x.data);
  const failed = [list, people, book].find(x => x.error);
  const groups = [...new Set(students.map(s => s.group || ''))].sort((a, b) => (a || '~').localeCompare(b || '~'));
  const groupName = (g) => (g ? `Group ${g}` : 'No group');
  const match = (s) => !q || s.name.toLowerCase().includes(q.toLowerCase());
  const subOf = (s, p) => subs.get(`${s._id}:${guideId(p.sec)}`);
  const toReview = (s) => pages.filter(p => waiting(subOf(s, p))).length;
  const reviewed = (id, review, homework) => list.setData(d => ({ ...d, submissions: d.submissions.map(s => (s.id === id ? { ...s, review, ...(homework && { homework }) } : s)) }));
  const student = students.find(s => s._id === studentId);
  const chosen = pages.filter(p => p.ch.key === app && (p.task ? 'task' : 'guide') === kind);
  const page = chosen.find(p => guideId(p.sec) === guide);

  const row = (s, p, title) => {
    const sub = subOf(s, p);
    const st = statusOf(sub);
    return (
      <li key={`${s._id}:${p.sec.id}`}>
        <button type="button" disabled={!sub} onClick={() => setMarking({ student: s, page: p })}>
          <span>{title}</span><small className={`pr-st ${st}`}>{WORDS[st]}</small><Ic as={ChevronRight} />
        </button>
      </li>
    );
  };

  return (
    <div className="card">
      <h3><Ic as={Trophy} />Practical submissions<small className="sub tcount-h">{list.data?.total ?? 0} handed in</small></h3>
      <Chips items={[{ id: 'group', label: 'By group' }, { id: 'program', label: 'By program' }]} value={view} onChange={(v) => { setView(v); setQ(''); }} label="View" />
      {loading && <Loading label="Loading submissions…" />}
      {failed && <ErrorNote error={failed.error} onRetry={failed.reload} />}
      {!loading && !failed && (!students.length ? <Empty icon={Trophy}>No students yet.</Empty> : view === 'group' ? (
        <div className="pr-split">
          <div>
            <SearchBox value={q} onChange={setQ} placeholder="Search a student" style={{ marginBottom: 8 }} />
            <ul className="pr-tree" aria-label="Groups and students">
              {groups.map(g => {
                const mine = students.filter(s => (s.group || '') === g && match(s));
                const open = q ? mine.length > 0 : !!openGroups[g];
                const count = mine.reduce((n, s) => n + toReview(s), 0);
                return (
                  <li key={g}>
                    <button type="button" className="pr-node" aria-expanded={open} onClick={() => setOpenGroups(o => ({ ...o, [g]: !o[g] }))}>
                      <Ic as={ChevronRight} /><b>{groupName(g)}</b><small>{mine.length}</small>{count > 0 && <em>{count}</em>}
                    </button>
                    <div className={`pr-fold ${open ? 'open' : ''}`}>
                      <ul>
                        {mine.map(s => (
                          <li key={s._id}>
                            <button type="button" className={`pr-leaf ${studentId === s._id ? 'on' : ''}`} aria-pressed={studentId === s._id} onClick={() => setStudent(s._id)}>
                              <span className="av" aria-hidden="true">{initials(s.name)}</span><span>{s.name}</span>{toReview(s) > 0 && <em>{toReview(s)}</em>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <div key={studentId || 'none'} className="pr-pane">
            {!student ? <p className="sub">Open a group and pick a student.</p> : (
              <>
                <h4>{student.name}</h4>
                {!pages.some(p => subOf(student, p)) && <p className="sub">Nothing handed in yet.</p>}
                {Object.entries(PROGRAMS).map(([key, name]) => {
                  const mine = pages.filter(p => p.ch.key === key && subOf(student, p));
                  return mine.length > 0 && (
                    <section key={key}><h5>{name}</h5><ul className="pr-list">{mine.map(p => row(student, p, plainText(p.sec.title)))}</ul></section>
                  );
                })}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="pr-steps">
          <Reveal><Choice title="Which program?" cols={5} value={app} onChange={(id) => { setApp(id); setGuide(null); }} options={Object.entries(PROGRAMS).map(([id, label]) => ({ id, label, hint: `${pages.filter(p => p.ch.key === id).reduce((n, p) => n + students.filter(s => waiting(subOf(s, p))).length, 0)} to review` }))} /></Reveal>
          {app && <Reveal key={app}><Choice title="Guide or task?" cols={2} value={kind} onChange={(id) => { setKind(id); setGuide(null); }} options={[{ id: 'guide', label: 'Class guides' }, { id: 'task', label: 'Home tasks' }]} /></Reveal>}
          {app && kind && <Reveal key={`${app}-${kind}`}><Choice title="Which one?" cols={4} value={guide} onChange={setGuide} options={chosen.map(p => ({ id: guideId(p.sec), label: plainText(p.sec.title) }))} /></Reveal>}
          {page && <Reveal key={guide}><Choice title="Which group?" cols={Math.min(4, groups.length + 1)} value={group} onChange={setGroup} options={[{ id: 'all', label: 'Everyone' }, ...groups.map(g => ({ id: g || 'none', label: groupName(g) }))]} /></Reveal>}
          {page && group && (
            <Reveal key={`${guide}-${group}`}>
              <ul className="pr-list fld">
                {students.filter(s => group === 'all' || (s.group || 'none') === group).map(s => row(s, page, s.name))}
              </ul>
            </Reveal>
          )}
        </div>
      ))}
      {marking && subOf(marking.student, marking.page) && (
        <Marker student={marking.student} page={marking.page} sub={subOf(marking.student, marking.page)} comment={said.get(`${marking.student._id}:${guideId(marking.page.sec)}`)} onReviewed={reviewed} onClose={() => setMarking(null)} />
      )}
    </div>
  );
}
