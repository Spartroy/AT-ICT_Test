import React, { useMemo, useState } from 'react';
import { FileText, Trophy } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { API_ENDPOINTS } from '../../../config/api';
import { Chips, Empty, ErrorNote, Ic, Loading, SearchBox, fmtDateTime } from '../../../components/portal/kit';
import { usePortalUI } from '../../../components/portal/PortalUI';
import { cleanHtml, plainText } from '../../guide/guideLogic';
import { PROGRAMS, flatten, guideId, isTimed } from '../../guide/practical/practicalItems';
import '../../../styles/quizgen.css';

const URL = '/api/teacher/practical-submissions';
const WORDS = { accepted: 'Accepted', review: 'To review', redo: 'Sent back', missing: 'Files missing', none: 'Not handed in' };

/** Where one hand-in stands. A verdict wins over missing files. */
export const statusOf = (sub) => (!sub ? 'none' : sub.review?.status === 'accepted' ? 'accepted' : sub.review?.status === 'redo' ? 'redo' : sub.missing?.length ? 'missing' : 'review');
const waiting = (sub) => ['review', 'missing'].includes(statusOf(sub));

/** One guide of one student: the files, the page to flag steps on, and the verdict. */
function Detail({ student, page, sub, comment: hard, onReviewed }) {
  const { toast } = usePortalUI();
  const [flags, setFlags] = useState(() => new Set(sub?.review?.steps || []));
  const [text, setText] = useState(sub?.review?.comment || '');
  const [busy, setBusy] = useState(false);
  const required = page.sec.blocks.find(b => b.t === 'ptask')?.files?.filter(Boolean) || [];
  const steps = page.sec.blocks.filter(b => b.t === 'psteps').flatMap(b => b.items.map((s, i) => ({ n: (b.start || 1) + i, html: s[0] })));
  const extra = (sub?.files || []).filter(f => !required.includes(f.slot));

  const send = async (status) => {
    setBusy(true);
    try {
      const res = await api.put(`${URL}/${sub.id}/review`, { status, comment: text, steps: [...flags] });
      onReviewed(sub.id, res.data.review);
      toast(status === 'accepted' ? 'Accepted.' : 'Sent back to the student.');
    } catch (err) {
      toast(err?.message || "Couldn't save your review.");
    } finally {
      setBusy(false);
    }
  };
  const link = (f) => <a className="chip c-th" href={`${API_ENDPOINTS.BASE_URL || ''}${f.url}`} target="_blank" rel="noreferrer"><FileText size={11} /> {f.name}</a>;
  const toggle = (n) => setFlags(old => { const next = new Set(old); if (next.has(n)) next.delete(n); else next.add(n); return next; });

  return (
    <section className="pr-detail" aria-label="Submission">
      <div>
        <h4>{student.name} · {PROGRAMS[page.ch.key]} · {plainText(page.sec.title)}</h4>
        <small className={`pr-st ${statusOf(sub)}`}>{WORDS[statusOf(sub)]}</small>
        {sub && <small className="sub"> · {fmtDateTime(sub.updatedAt || sub.submittedAt)}</small>}
      </div>
      {hard && <p className="qz-pnote">Found hard: “{hard}”</p>}
      {sub?.note && sub.note !== hard && <p className="qz-pnote">“{sub.note}”</p>}
      <ul className="pr-files">
        {required.map(r => {
          const found = sub?.files.filter(f => f.slot === r) || [];
          return <li key={r}><b>{r}</b>{found.length ? found.map(f => <React.Fragment key={f.url}>{link(f)}</React.Fragment>) : <span className="pr-st missing">missing</span>}</li>;
        })}
        {extra.map(f => <li key={f.url}><b>Other file</b>{link(f)}</li>)}
      </ul>
      {sub && (
        <>
          <p className="sub">Click any step the student should check again.</p>
          <ol className="pr-page" aria-label="Steps of this guide">
            {steps.map(s => (
              <li key={s.n}><button type="button" aria-pressed={flags.has(s.n)} onClick={() => toggle(s.n)}><i>{s.n}</i><span dangerouslySetInnerHTML={{ __html: cleanHtml(s.html) }} /></button></li>
            ))}
          </ol>
          <textarea className="inp" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="What should they fix?" aria-label="Comment to the student" />
          <div className="pr-row">
            <button type="button" className="btn p" disabled={busy} onClick={() => send('accepted')}>Accept</button>
            <button type="button" className="btn" disabled={busy} onClick={() => send('redo')}>Send back to redo{flags.size ? ` (${flags.size} step${flags.size === 1 ? '' : 's'})` : ''}</button>
          </div>
        </>
      )}
    </section>
  );
}

/** Work › Practicals: hand-ins by student (group → student → program → guide) or by program. */
export default function PracticalSubmissions() {
  const list = useApi(`${URL}?limit=2000`, b => b.data || { submissions: [], comments: [] });
  const people = useApi(`${API_ENDPOINTS.TEACHER.STUDENTS}?all=true&status=approved`, b => b.data?.students || []);
  const book = useApi(API_ENDPOINTS.GUIDE.PRACTICAL.BASE, b => b.data.content);
  const [view, setView] = useState('student');
  const [group, setGroup] = useState(null);
  const [studentId, setStudent] = useState(null);
  const [app, setApp] = useState('word');
  const [guide, setGuide] = useState(null);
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
  const current = group ?? groups[0] ?? '';
  const inGroup = students.filter(s => (s.group || '') === current && (!q || s.name.toLowerCase().includes(q.toLowerCase())));
  const student = inGroup.find(s => s._id === studentId) || (view === 'student' ? inGroup[0] : null);
  const appPages = pages.filter(p => p.ch.key === app);
  const page = appPages.find(p => guideId(p.sec) === guide);
  const subOf = (s, p) => subs.get(`${s._id}:${guideId(p.sec)}`);
  const toReview = (s) => pages.filter(p => waiting(subOf(s, p))).length;
  const reviewed = (id, review) => list.setData(d => ({ ...d, submissions: d.submissions.map(s => (s.id === id ? { ...s, review } : s)) }));

  const programCards = (
    <div className="pr-grid" role="group" aria-label="Programs">
      {Object.entries(PROGRAMS).map(([key, name]) => {
        const mine = pages.filter(p => p.ch.key === key);
        const note = view === 'student' && student
          ? `${mine.filter(p => subOf(student, p)).length} of ${mine.length} handed in`
          : `${students.filter(s => (s.group || '') === current).reduce((n, s) => n + mine.filter(p => waiting(subOf(s, p))).length, 0)} to review`;
        return <button type="button" key={key} className={`pr-card ${app === key ? 'on' : ''}`} aria-pressed={app === key} onClick={() => { setApp(key); setGuide(null); }}><b>{name}</b><small>{note}</small></button>;
      })}
    </div>
  );
  const groupChips = <Chips items={groups.map(g => ({ id: g || 'none', label: g ? `Group ${g}` : 'No group' }))} value={current || 'none'} onChange={(id) => { setGroup(id === 'none' ? '' : id); setStudent(null); setGuide(null); }} label="Group" />;

  return (
    <div className="card">
      <h3><Ic as={Trophy} />Practical submissions<small className="sub tcount-h">{list.data?.total ?? 0} handed in</small></h3>
      <Chips items={[{ id: 'student', label: 'By student' }, { id: 'program', label: 'By program' }]} value={view} onChange={(v) => { setView(v); setStudent(null); setGuide(null); }} label="View" />
      {loading && <Loading label="Loading submissions…" />}
      {failed && <ErrorNote error={failed.error} onRetry={failed.reload} />}
      {!loading && !failed && (!students.length ? <Empty icon={Trophy}>No students yet.</Empty> : (
        <>
          {view === 'program' && programCards}
          {groupChips}
          <SearchBox value={q} onChange={setQ} placeholder="Search a student" style={{ margin: '8px 0' }} />
          {view === 'student' ? (
            <>
              <div className="pr-grid" role="group" aria-label="Students">
                {inGroup.map(s => (
                  <button type="button" key={s._id} className={`pr-card ${student?._id === s._id ? 'on' : ''}`} aria-pressed={student?._id === s._id} onClick={() => { setStudent(s._id); setGuide(null); }}>
                    <b>{s.name}</b><small>{toReview(s) ? `${toReview(s)} to review` : 'Nothing waiting'}</small>
                  </button>
                ))}
              </div>
              {student && (
                <>
                  {programCards}
                  <div className="pr-grid" role="group" aria-label="Guides and tasks">
                    {appPages.map(p => {
                      const st = statusOf(subOf(student, p));
                      return <button type="button" key={p.sec.id} className={`pr-card ${page === p ? 'on' : ''}`} aria-pressed={page === p} onClick={() => setGuide(guideId(p.sec))}><b>{plainText(p.sec.title)}</b><small className={`pr-st ${st}`}>{WORDS[st]}</small></button>;
                    })}
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="pr-scroll">
              <table className="pr-table">
                <thead><tr><th>Student</th>{appPages.map(p => <th key={p.sec.id}>{plainText(p.sec.title)}</th>)}</tr></thead>
                <tbody>
                  {inGroup.map(s => (
                    <tr key={s._id}>
                      <td>{s.name}</td>
                      {appPages.map(p => {
                        const st = statusOf(subOf(s, p));
                        return <td key={p.sec.id}>{st === 'none' ? <span className="pr-st none">–</span> : <button type="button" className={`pr-st ${st}`} aria-label={`${s.name}, ${plainText(p.sec.title)}: ${WORDS[st]}`} onClick={() => { setStudent(s._id); setGuide(guideId(p.sec)); }}>{WORDS[st]}</button>}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {student && page && <Detail key={`${student._id}:${page.sec.id}:${subOf(student, page)?.updatedAt || ''}`} student={student} page={page} sub={subOf(student, page)} comment={said.get(`${student._id}:${guideId(page.sec)}`)} onReviewed={reviewed} />}
        </>
      ))}
    </div>
  );
}
