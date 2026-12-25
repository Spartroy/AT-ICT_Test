import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Download, ListChecks, Maximize2, Minimize2, Trophy, X } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { API_ENDPOINTS } from '../../../config/api';
import { Chips, Empty, ErrorNote, Ic, Loading, SearchBox, fmtDateTime, initials } from '../../../components/portal/kit';
import { Dialog, usePortalUI } from '../../../components/portal/PortalUI';
import { Choice, Reveal } from '../modals/MaterialWizard';
import { cleanHtml, plainText } from '../../guide/guideLogic';
import { PROGRAMS, flatten, guideId, isTimed } from '../../guide/practical/practicalItems';
import '../../../styles/quizgen.css';

const URL = '/api/teacher/practical-submissions';
const WORDS = { accepted: 'Accepted', review: 'To review', redo: 'Sent back', missing: 'Files missing', none: 'Not handed in' };

/** Where one hand-in stands. A verdict wins over missing files. */
export const statusOf = (sub) => (!sub ? 'none' : sub.review?.status === 'accepted' ? 'accepted' : sub.review?.status === 'redo' ? 'redo' : sub.missing?.length ? 'missing' : 'review');
const waiting = (sub) => ['review', 'missing'].includes(statusOf(sub));

/** What the browser can show without downloading. The type comes from the extension, never from the upload. */
const TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', txt: 'text/plain', csv: 'text/plain' };
const extOf = (name) => String(name).split('.').pop().toLowerCase();

/**
 * A Word file drawn on the page. It is a student's upload, so it goes into a frame that cannot run
 * scripts, links are switched off, and embedded HTML chunks are not rendered.
 */
function WordPreview({ blob, name }) {
  const frame = useRef(null);
  const [state, setState] = useState('loading');
  const watch = useRef(null);
  useEffect(() => () => watch.current?.disconnect(), []);
  /** Zooms the pages so one fills the width: no sideways scrolling, bigger text on a big screen. */
  const fit = () => {
    const doc = frame.current?.contentDocument;
    const sheet = doc?.querySelector('section.docx');
    if (!sheet) return;
    doc.body.style.zoom = 1;
    const wide = sheet.getBoundingClientRect().width;
    if (wide) doc.body.style.zoom = Math.min(2, (frame.current.clientWidth - 40) / wide);
  };
  const draw = async () => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    try {
      const { renderAsync } = await import('docx-preview');
      const page = document.createElement('div');
      const styles = document.createElement('div');
      await renderAsync(blob, page, styles, { renderAltChunks: false, useBase64URL: true });
      page.querySelectorAll('a[href]').forEach(a => a.removeAttribute('href'));
      const tight = document.createElement('style');
      tight.textContent = '.docx-wrapper{padding:10px 0 0!important}.docx-wrapper>section.docx{margin-bottom:10px!important}';
      doc.body.replaceChildren(styles, tight, page);
      fit();
      if (window.ResizeObserver) {
        watch.current = new window.ResizeObserver(fit);
        watch.current.observe(frame.current);
      }
      setState('done');
    } catch {
      setState('failed');
    }
  };
  if (state === 'failed') return <p className="pr-none" role="alert">This Word file couldn't be opened here. Use Download instead.</p>;
  return (
    <>
      {state === 'loading' && <Loading label="Opening the document…" />}
      <iframe ref={frame} title={name} sandbox="allow-same-origin" srcDoc="<!doctype html><body style='margin:0'></body>" onLoad={draw} />
    </>
  );
}

function Preview({ file }) {
  const ext = extOf(file.name);
  const type = TYPES[ext];
  const word = ext === 'docx';
  const [state, setState] = useState({});
  useEffect(() => {
    if (!type && !word) return undefined;
    let url;
    let gone = false;
    setState({ loading: true });
    (async () => {
      try {
        const blob = await (await api.raw(file.url)).blob();
        if (gone) return;
        if (word) setState({ doc: blob });
        else if (type === 'text/plain') setState({ text: await blob.text() });
        else {
          url = window.URL.createObjectURL(new Blob([blob], { type }));
          setState({ src: url });
        }
      } catch {
        if (!gone) setState({ failed: true });
      }
    })();
    return () => { gone = true; if (url) window.URL.revokeObjectURL(url); };
  }, [file.url, type, word]);

  if (!type && !word) return <p className="pr-none">.{ext} files can't be shown here yet. Use Download to open this one.</p>;
  if (state.failed) return <p className="pr-none" role="alert">This file is no longer on the server. Ask the student to upload it again.</p>;
  if (state.text !== undefined) return <pre className="pr-text">{state.text}</pre>;
  if (state.doc) return <WordPreview blob={state.doc} name={file.name} />;
  if (!state.src) return <Loading label="Opening the file…" />;
  // #view=FitH opens a PDF at full width, without the thumbnail column
  return type.startsWith('image/') ? <img src={state.src} alt={file.name} /> : <iframe src={type === 'application/pdf' ? `${state.src}#view=FitH&navpanes=0` : state.src} title={file.name} />;
}

/** Marking one hand-in: the file on screen, with the guide's steps in a drawer that slides in from the side. */
function Marker({ student, page, sub, comment: hard, onReviewed, onClose }) {
  const { toast } = usePortalUI();
  const [flags, setFlags] = useState(() => new Set(sub.review?.steps || []));
  const [text, setText] = useState(sub.review?.comment || '');
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const required = page.sec.blocks.find(b => b.t === 'ptask')?.files?.filter(Boolean) || [];
  const boxes = [
    ...required.map(r => ({ label: r, file: sub.files.find(f => f.slot === r) })),
    ...sub.files.filter(f => !required.includes(f.slot)).map(f => ({ label: 'Other file', file: f }))
  ];
  const [at, setAt] = useState(() => Math.max(0, boxes.findIndex(b => b.file)));
  const box = boxes[at] || boxes[0];
  const stage = useRef(null);
  const [full, setFull] = useState(false);
  // Leaving fullscreen with Esc has to put the button back too
  useEffect(() => {
    const sync = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  // The stage fills the window straight away; real fullscreen follows where the device allows it
  const toggleFull = () => {
    setFull(!full);
    if (full) { if (document.fullscreenElement) document.exitFullscreen(); } else stage.current?.requestFullscreen?.()?.catch(() => {});
  };
  // Anything typed or flagged but not sent is not lost by a stray click outside
  const { confirm } = usePortalUI();
  const dirty = text !== (sub.review?.comment || '') || [...flags].sort().join() !== [...(sub.review?.steps || [])].sort().join();
  const close = async () => {
    if (!dirty || await confirm({ title: 'Leave without sending?', body: 'Your comment and flagged steps have not been sent to the student.', confirmLabel: 'Leave' })) onClose();
  };
  const steps = page.sec.blocks.filter(b => b.t === 'psteps').flatMap(b => b.items.map((s, i) => ({ n: (b.start || 1) + i, html: s[0] })));
  const toggle = (n) => setFlags(old => { const next = new Set(old); if (next.has(n)) next.delete(n); else next.add(n); return next; });

  const send = async (status) => {
    setBusy(true);
    try {
      const res = await api.put(`${URL}/${sub.id}/review`, { status, comment: text, steps: [...flags] });
      onReviewed(sub.id, res.data.review);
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
          {box?.file ? <Preview key={box.file.url} file={box.file} /> : <p className="pr-none">Nothing uploaded for this one.</p>}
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
              <li key={s.n}><button type="button" aria-pressed={flags.has(s.n)} onClick={() => toggle(s.n)}><i>{s.n}</i><span dangerouslySetInnerHTML={{ __html: cleanHtml(s.html) }} /></button></li>
            ))}
          </ol>
        </aside>
      </div>
      <footer className="pr-foot">
        <textarea className="inp" rows={1} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="What should they fix? (optional)" aria-label="Comment to the student" />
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
  const reviewed = (id, review) => list.setData(d => ({ ...d, submissions: d.submissions.map(s => (s.id === id ? { ...s, review } : s)) }));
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
