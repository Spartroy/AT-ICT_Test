import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { API_ENDPOINTS } from '../../config/api';
import { EVENT_LABEL, FOUL_TYPES, STATUS_LABEL, fmtAway, fmtClock } from './liveFocus';

/** Everyone who has been in an in-site class: where they are, fouls, time away, and what happened. Newest first inside a student. */
export function FocusList({ students, empty = 'Nobody has entered yet.' }) {
  const [open, setOpen] = useState(null);
  if (!students.length) return <p className="lrm-empty">{empty}</p>;
  return (
    <ul className="lrm-list">
      {students.map(s => (
        <li key={s.id} className={`lrm-st ${s.status} ${s.fouls >= 3 ? 'hot' : ''}`}>
          <button type="button" className="lrm-st-head" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
            <i className={`lrm-dot ${s.status}`} aria-hidden="true" />
            <span className="lrm-st-name"><b>{s.name}</b><small>{STATUS_LABEL[s.status] || s.status}</small></span>
            <span className="lrm-st-num" title="Fouls: times they left the class screen">{s.fouls}<small>foul{s.fouls === 1 ? '' : 's'}</small></span>
            <span className="lrm-st-num" title="Total time away from the class screen">{fmtAway(s.awayMs)}<small>away</small></span>
          </button>
          {open === s.id && (
            <ol className="lrm-tl">
              {[...s.events].reverse().map((e, i) => (
                <li key={`${e.at}-${i}`} className={FOUL_TYPES.includes(e.type) ? 'foul' : ''}>
                  <time>{fmtClock(e.at)}</time>
                  <span>{EVENT_LABEL[e.type] || e.type}{e.type === 'returned' && e.durationMs ? ` after ${fmtAway(e.durationMs)}` : ''}</span>
                </li>
              ))}
              {!s.events.length && <li><span>Nothing recorded.</span></li>}
            </ol>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Polls the class activity. Used by the teacher's side panel while a class runs. */
export function useFocusBoard(sessionId, { every = 8000, enabled = true } = {}) {
  const [state, setState] = useState({ data: null, error: null });
  const load = useCallback(async () => {
    try {
      const res = await api.get(`${API_ENDPOINTS.TEACHER_LIVE}/${sessionId}/focus`);
      setState({ data: res.data, error: null });
    } catch (error) { setState(s => ({ ...s, error })); }
  }, [sessionId]);
  useEffect(() => {
    if (!enabled) return undefined;
    load();
    const t = setInterval(load, every);
    return () => clearInterval(t);
  }, [enabled, load, every]);
  return { ...state, reload: load };
}

/** Teacher's side panel inside the room. */
export default function LiveMonitor({ sessionId, onClose }) {
  const { data, error } = useFocusBoard(sessionId);
  const students = data?.students || [];
  const attention = students.filter(s => s.status === 'away' || s.status === 'windowed').length;
  return (
    <aside className="lrm-side" aria-label="Class activity">
      <div className="lrm-side-top">
        <div>
          <b>Class activity</b>
          <small>{students.length} entered · {data?.totalFouls || 0} fouls{attention ? ` · ${attention} need attention` : ''}</small>
        </div>
        <button type="button" className="lrm-x" aria-label="Hide class activity" onClick={onClose}>×</button>
      </div>
      {error && !data && <p className="lrm-empty">Could not load. Retrying…</p>}
      <FocusList students={students} />
    </aside>
  );
}
