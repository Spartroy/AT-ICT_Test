import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { User, Users, ChevronLeft, ClipboardCheck, Download, Archive, CheckCircle2, FileText, MessageSquarePlus, Maximize2, Minimize2, Trash2 } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api, downloadFile } from '../../../lib/api';
import { API_ENDPOINTS } from '../../../config/api';
import { Chips, Empty, ErrorNote, Ic, Loading, SearchBox, fmtDateTime, fmtDate, initials } from '../../../components/portal/kit';
import { useConfirm, useToast } from '../../../components/portal/PortalUI';
import Picker from '../../../components/portal/Picker';
import { lessonLabel } from '../curriculum';
import { useTeacher } from '../TeacherPortal';
import { apiError, useTeacherChange } from '../modals/form';
import { nextToGrade } from './submissionLogic';
import FilePreview, { useFullscreen } from './FilePreview';
import '../../../styles/quizgen.css';

const STATUS = [
  { id: 'needs', label: 'Needs grading' },
  { id: 'late', label: 'Late' },
  { id: 'graded', label: 'Graded' },
  { id: 'all', label: 'All' }
];
const fmtSize = (b) => (!b ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * Homework of one section: pick a piece of homework (or all of it), read each file on screen and grade it.
 * Theory lives under Work › Assignments, practical under Work › Practical Tasks. Filters live in the URL.
 */
export default function Submissions({ section = 'theory' }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { base, can, refreshBadges } = useTeacher();
  const toast = useToast();
  const status = params.get('status') || 'needs';
  const student = params.get('student') || '';
  const assignment = params.get('assignment') || '';
  const selId = params.get('sel') || '';
  const [q, setQ] = useState('');
  const [picker, setPicker] = useState(null);
  const [checked, setChecked] = useState(() => new Set());
  const [zipping, setZipping] = useState(false);

  const query = new URLSearchParams({ status, limit: '200', ...Object.fromEntries(Object.entries({ section, student, assignment }).filter(([, v]) => v)) }).toString();
  const list = useApi(`/api/teacher/submissions?${query}`, b => b.data || {});
  useTeacherChange('assignment', list.reload);
  const homework = useApi(`${API_ENDPOINTS.ASSIGNMENTS}?limit=200`, b => b.data?.assignments || []);
  useTeacherChange('assignment', homework.reload);
  const mine = useMemo(() => (homework.data || []).filter(a => a.section === section), [homework.data, section]);
  const current = mine.find(a => a._id === assignment);

  // Links from the dashboard don't say which section they belong to: send them to the right tab
  const linked = assignment || selId.split(':')[0];
  useEffect(() => {
    const other = (homework.data || []).find(a => a._id === linked && a.section !== section);
    if (!other) return;
    const next = new URLSearchParams(params);
    if (other.section === 'practical') next.set('view', 'homework'); else next.delete('view');
    navigate(`${base}/work/${other.section === 'practical' ? 'practicals' : 'submissions'}?${next}`, { replace: true });
  }, [homework.data, linked, section, params, navigate, base]);

  const rows = useMemo(() => (list.data?.submissions || []).filter(r => !q || `${r.student.name} ${r.assignment.title}`.toLowerCase().includes(q.toLowerCase())), [list.data, q]);

  const setParam = useCallback((patch, { keepSel = false } = {}) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!keepSel && !('sel' in patch)) next.delete('sel');
    setParams(next, { replace: true });
  }, [params, setParams]);

  // Desktop: keep a submission selected (first row) so the pane is never empty.
  const wide = typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1181px)').matches;
  useEffect(() => {
    if (!list.data || !wide) return;
    if (!selId && rows[0]) setParam({ sel: rows[0].id }, { keepSel: true });
  }, [list.data, rows, selId, wide, setParam]);

  const selected = rows.find(r => r.id === selId) || (list.data?.submissions || []).find(r => r.id === selId);
  const counts = list.data?.counts || {};

  const remove = async (a) => {
    if (!(await confirm({ title: `Delete “${a.title}”?`, body: 'Students lose access to it and its submissions.', confirmLabel: 'Delete' }))) return;
    try {
      await api.del(`${API_ENDPOINTS.ASSIGNMENTS}/${a._id}`);
      toast('Assignment deleted');
      setParam({ assignment: '' });
      homework.reload();
      list.reload();
      refreshBadges();
    } catch (err) {
      toast(apiError(err));
    }
  };

  const toggleCheck = (id) => setChecked(c => { const n = new Set(c); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allChecked = rows.length > 0 && rows.every(r => checked.has(r.id));

  const zip = async () => {
    setZipping(true);
    try {
      const url = checked.size ? `/api/teacher/submissions/zip?ids=${encodeURIComponent([...checked].join(','))}` : `/api/teacher/submissions/zip?${query}`;
      toast(`Preparing ${checked.size || rows.length} submission${(checked.size || rows.length) === 1 ? '' : 's'} as a .zip…`);
      await downloadFile(url, `submissions-${new Date().toISOString().slice(0, 10)}.zip`);
    } catch (err) {
      toast(err.message || "Couldn't build the zip");
    } finally {
      setZipping(false);
    }
  };

  const onGraded = (row, next) => {
    list.setData(d => ({ ...d, submissions: (d?.submissions || []).map(r => (r.id === row.id ? { ...r, ...next } : r)) }));
    refreshBadges();
  };

  const goNext = (fromRow) => {
    const target = nextToGrade(list.data?.submissions || [], fromRow.id);
    if (target) setParam({ sel: target.id }, { keepSel: true });
    else {
      toast('All caught up — nothing left to grade here');
      if (status === 'needs') setParam({ sel: '' });
    }
    if (status === 'needs') list.reload();
  };

  const studentOptions = list.data?.students || [];

  return (
    <>
      <div className="sub-bar">
        <Chips items={STATUS.map(s => ({ ...s, count: counts[s.id] ?? 0 }))} value={status} onChange={id => setParam({ status: id })} label="Submission status" style={{ margin: 0 }} />
        <Picker className="hw-pick" icon={ClipboardCheck} label="Homework" value={assignment ? (current?.title || 'One homework') : 'All homework'} open={picker === 'homework'} onOpenChange={o => setPicker(o ? 'homework' : null)}>
          <HomeworkPick options={mine} value={assignment} onPick={id => { setParam({ assignment: id, status: id ? 'all' : '' }); setPicker(null); }} />
        </Picker>
        <Picker icon={User} label="Student" value={student ? (studentOptions.find(s => s.id === student)?.name || 'Student') : 'All students'} open={picker === 'student'} onOpenChange={o => setPicker(o ? 'student' : null)}>
          <StudentPick options={studentOptions} value={student} onPick={id => { setParam({ student: id }); setPicker(null); }} />
        </Picker>
      </div>

      {current && (
        <div className="hw-strip">
          <b>{current.title}</b>
          <span>Due {fmtDate(current.dueDate, { day: 'numeric', month: 'short' })} · max {current.maxScore} · {handedIn(current)} of {(current.assignedTo || []).length} handed in</span>
          {can('homework', 'edit') && <button type="button" className="ib sm dng" aria-label={`Delete ${current.title}`} title="Delete this homework" onClick={() => remove(current)}><Ic as={Trash2} /></button>}
        </div>
      )}

      <div className={`sub-grid ${selected ? 'open' : ''}`}>
        <div className="sub-list card">
          <div className="sl-h">
            <label className="cb">
              <input type="checkbox" checked={allChecked} onChange={() => setChecked(allChecked ? new Set() : new Set(rows.map(r => r.id)))} />
              <span />Select all
            </label>
            <button type="button" className="btn o sm" onClick={zip} disabled={zipping || !rows.length}>
              <Ic as={Archive} />{zipping ? 'Preparing…' : `Download ${checked.size ? `${checked.size} selected` : 'all'} (zip)`}
            </button>
          </div>
          <div className="sl-search"><SearchBox value={q} onChange={setQ} placeholder="Search this list…" style={{ margin: 0 }} /></div>
          <div className="sl-b" role="list" aria-label="Submissions">
            {list.loading && !list.data && <Loading label="Loading submissions…" />}
            {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
            {list.data && !rows.length && <Empty icon={CheckCircle2}>No submissions match these filters.</Empty>}
            {rows.map(r => (
              <div className={`sl-r ${r.id === selId ? 'on' : ''}`} role="listitem" key={r.id}>
                <label className="cb" onClick={e => e.stopPropagation()}>
                  <input type="checkbox" checked={checked.has(r.id)} onChange={() => toggleCheck(r.id)} aria-label={`Select ${r.student.name}, ${r.assignment.title}`} />
                  <span />
                </label>
                <button type="button" className="sl-open" aria-current={r.id === selId} onClick={() => setParam({ sel: r.id }, { keepSel: true })}>
                  <span className="av" aria-hidden="true">{initials(r.student.name)}</span>
                  <span className="sl-m"><b>{r.student.name}</b><small>{r.assignment.title} · {fmtDateTime(r.submittedAt)}</small></span>
                  <span className="sl-t">
                    {r.late && <span className="chip c-rd">Late</span>}
                    {r.status === 'graded' ? <span className="chip c-pr">{r.score}/{r.assignment.maxScore}</span> : <span className="chip c-am">Ungraded</span>}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
        <div className="sub-pane card" aria-live="polite">
          {selected
            ? <SubmissionPane key={selected.id} row={selected} onBack={() => setParam({ sel: '' })} onGraded={onGraded} onNext={goNext} />
            : <Empty icon={ClipboardCheck}>Pick a submission to read and grade it.</Empty>}
        </div>
      </div>
    </>
  );
}

const handedIn = (a) => (a.assignedTo || []).filter(e => ['submitted', 'graded'].includes(e.status)).length;

/** Every piece of homework in this section, including ones nobody has handed in yet. */
function HomeworkPick({ options, value, onPick }) {
  const [q, setQ] = useState('');
  const shown = options.filter(a => a.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Search homework…" style={{ margin: '0 0 8px' }} />
      <div className="pkl" role="listbox" aria-label="Homework">
        {!q && <button type="button" role="option" aria-selected={!value} className={`pko ${!value ? 'on' : ''}`} onClick={() => onPick('')}><Ic as={ClipboardCheck} />All homework</button>}
        {shown.map(a => {
          const waiting = (a.assignedTo || []).filter(e => e.status === 'submitted').length;
          return (
            <button type="button" role="option" aria-selected={value === a._id} className={`pko hw-opt ${value === a._id ? 'on' : ''}`} key={a._id} onClick={() => onPick(a._id)}>
              <span><b>{a.title}</b><em>Due {fmtDate(a.dueDate, { day: 'numeric', month: 'short' })}{a.lesson?.section ? ` · ${lessonLabel(a.lesson)}` : ''}</em></span>
              <small>{waiting ? `${waiting} to grade` : `${handedIn(a)} in`}</small>
            </button>
          );
        })}
        {!shown.length && <p className="sub" style={{ padding: 10 }}>No homework yet. Use “Create H.W”.</p>}
      </div>
    </>
  );
}

function StudentPick({ options, value, onPick }) {
  const [q, setQ] = useState('');
  const shown = options.filter(o => o.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Search students…" style={{ margin: '0 0 8px' }} />
      <div className="pkl" role="listbox" aria-label="Students">
        {!q && (
          <button type="button" role="option" aria-selected={!value} className={`pko ${!value ? 'on' : ''}`} onClick={() => onPick('')}>
            <Ic as={Users} />All students
          </button>
        )}
        {shown.map(o => (
          <button type="button" role="option" aria-selected={value === o.id} className={`pko ${value === o.id ? 'on' : ''}`} key={o.id} onClick={() => onPick(o.id)}>
            <span className="av" style={{ width: 30, height: 30, fontSize: '.7rem' }} aria-hidden="true">{initials(o.name)}</span>
            {o.name}<small>{o.count}</small>
          </button>
        ))}
        {!shown.length && <p className="sub" style={{ padding: 10 }}>No student found.</p>}
      </div>
    </>
  );
}

function SubmissionPane({ row, onBack, onGraded, onNext }) {
  const toast = useToast();
  const max = row.assignment.maxScore;
  const [score, setScore] = useState(row.score ?? '');
  const [feedback, setFeedback] = useState(row.feedback || '');
  const [commenting, setCommenting] = useState(false); // the comment box stays closed until asked for, to keep the panel short
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const scoreRef = useRef(null);
  const pct = row.status === 'graded' && max ? Math.round((row.score / max) * 100) : null;
  const [at, setAt] = useState(0);
  const file = row.files[at] || row.files[0];
  const fileUrl = (f) => `${API_ENDPOINTS.ASSIGNMENTS}/${row.assignmentId}/submissions/${row.studentId}/download/${encodeURIComponent(f.filename)}`;
  const stage = useRef(null);
  const [full, toggleFull] = useFullscreen(stage);

  const download = (f) => downloadFile(fileUrl(f), f.originalName)
    .catch(err => toast(err.message || "Couldn't download the file"));

  const save = async () => {
    const value = Number(score);
    if (score === '' || Number.isNaN(value) || value < 0 || value > max) {
      setError(`Enter a score between 0 and ${max}`);
      scoreRef.current?.focus();
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.put(`/api/teacher/assignments/${row.assignmentId}/students/${row.studentId}`, { score: value, feedback: feedback.trim() });
      toast(`Saved ${row.student.name}: ${value}/${max}`);
      const wasNeeds = row.status === 'needs';
      onGraded(row, { status: 'graded', score: value, feedback: feedback.trim() });
      if (wasNeeds) onNext(row);
    } catch (err) {
      setError(err.message || "Couldn't save the grade");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button type="button" className="btn o sm back-m" onClick={onBack}><Ic as={ChevronLeft} />Back</button>
      <div className="sp-h">
        <span className="av" style={{ width: 44, height: 44 }} aria-hidden="true">{initials(row.student.name)}</span>
        <div className="lmain">
          <h3 style={{ margin: 0 }}>{row.student.name}</h3>
          <p className="sub sp-chips">
            {row.assignment.title}
            <span className={`chip ${row.assignment.section === 'theory' ? 'c-th' : 'c-pr'}`}>{row.assignment.section}</span>
            <span className="chip c-gy">{row.assignment.type}</span>
          </p>
        </div>
        <div className="sp-d"><span>Submitted <b>{fmtDateTime(row.submittedAt)}</b></span>{row.late && <span className="chip c-rd">Late</span>}{row.editedAt && <span className="chip c-am" title={fmtDateTime(row.editedAt)}>Changed {fmtDateTime(row.editedAt)}</span>}</div>
      </div>
      <div className="sp-body">
        {row.files.length > 1 && (
          <nav className="pr-tabs hw-tabs" aria-label="Files">
            {row.files.map((f, i) => <button type="button" key={f.filename} className={f === file ? 'on' : ''} aria-pressed={f === file} onClick={() => setAt(i)}>{f.originalName}</button>)}
          </nav>
        )}
        {file ? (
          <div ref={stage} className={`hw-stage ${full ? 'full' : ''}`}>
            <div className="pr-view">
              <FilePreview key={file.filename} file={{ name: file.originalName || file.filename, url: fileUrl(file) }} />
              <div className="pr-float">
                <span>{file.originalName}{file.size ? ` · ${fmtSize(file.size)}` : ''}</span>
                <button type="button" onClick={() => download(file)} aria-label={`Download ${file.originalName}`} title="Download"><Ic as={Download} /></button>
                <button type="button" onClick={toggleFull} aria-pressed={full}><Ic as={full ? Minimize2 : Maximize2} />{full ? 'Exit full screen' : 'Full screen'}</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="prev">
            <Ic as={FileText} />
            <p>{row.text ? 'Text submission' : 'No files attached'}</p>
            <small>{row.text || ''}</small>
          </div>
        )}
        {file && row.text && <p className="hw-note">“{row.text}”</p>}
        <div className="sp-side">
          <form className="grade" onSubmit={e => { e.preventDefault(); save(); }}>
            <div className="gr-h"><b>Grade</b>{pct !== null && <span className="chip c-pr">{pct}%</span>}</div>
            <div className="gr-line">
              <div className="gr-i">
                <input ref={scoreRef} className="inp" type="number" min="0" max={max} step="1" placeholder="Score" value={score} onChange={e => setScore(e.target.value)} aria-label={`Score out of ${max}`} aria-invalid={!!error} />
                <span className="gmax">/ {max}</span>
              </div>
              <div className="gq" role="group" aria-label="Quick scores">
                {[100, 75, 50].map(p => {
                  const v = Math.round((max * p) / 100);
                  return <button key={p} type="button" className={`ch ${String(score) === String(v) ? 'on' : ''}`} onClick={() => setScore(v)} aria-label={`${p}% (${v})`}>{v}</button>;
                })}
              </div>
            </div>
            {commenting ? (
              <div className="gr-comment open">
                <textarea className="inp" rows={3} autoFocus placeholder="Comment for the student (optional)" value={feedback} onChange={e => setFeedback(e.target.value)} aria-label="Comment for the student" />
                <button type="button" className="btn o sm" onClick={() => setCommenting(false)}>Done</button>
              </div>
            ) : (
              <button type="button" className="btn o sm gr-comment-btn" onClick={() => setCommenting(true)}>
                <Ic as={MessageSquarePlus} />{feedback.trim() ? 'Edit comment' : 'Add a comment'}
                {feedback.trim() && <small>{feedback.trim().length > 28 ? `${feedback.trim().slice(0, 28)}…` : feedback.trim()}</small>}
              </button>
            )}
            {error && <p className="fld-err" role="alert">{error}</p>}
            <div className="gr-a">
              <button type="button" className="btn o" onClick={() => onNext(row)}>Skip</button>
              <button type="submit" className="btn p" disabled={saving}><Ic as={CheckCircle2} />{saving ? 'Saving…' : row.status === 'graded' ? 'Update grade' : 'Save & next'}</button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
