import React from 'react';
import useGroups from '../../../hooks/useGroups';
import { groupColor } from '../../../lib/groups';
import { Fld } from './form';
import StudentChecklist from './StudentChecklist';
import '../../../styles/groups.css';

export const emptyAudience = () => ({ mode: 'all', groups: new Set(), students: new Set() });

/** The fields of an API request for this audience (homework, quizzes, schedules…). */
export const audienceBody = (a) => {
  if (a.mode === 'groups') return { assignToAll: false, groups: [...a.groups] };
  if (a.mode === 'selected') return { assignToAll: false, selectedStudents: [...a.students] };
  return { assignToAll: true };
};

/** A message when the audience is not usable yet, otherwise ''. */
export const audienceError = (a) => {
  if (a.mode === 'groups' && !a.groups.size) return 'Choose at least one group';
  if (a.mode === 'selected' && !a.students.size) return 'Choose at least one student';
  return '';
};

/** Toggle chips for the teacher's groups. `value` is a Set of group codes. */
export function GroupChoice({ value, onChange, groups, error }) {
  const toggle = (code) => {
    const next = new Set(value);
    next.has(code) ? next.delete(code) : next.add(code);
    onChange(next);
  };
  const total = groups.filter(g => value.has(g.code)).reduce((n, g) => n + g.count, 0);
  return (
    <>
      <div className="aud-groups" role="group" aria-label="Groups">
        {groups.map(g => (
          <button key={g.code} type="button" className={`aud-g ${value.has(g.code) ? 'on' : ''}`} style={{ '--gc': groupColor(g.code) }} aria-pressed={value.has(g.code)} onClick={() => toggle(g.code)}>
            <i aria-hidden="true" />{g.name}<small>{g.count}</small>
          </button>
        ))}
      </div>
      {value.size > 0 && <p className="sub aud-sum" aria-live="polite">{total} student{total === 1 ? '' : 's'} in {value.size === 1 ? 'this group' : 'these groups'}. Students who join later are included.</p>}
      {error && <span className="fld-err">{error}</span>}
    </>
  );
}

/**
 * "Assign to": everyone, one or more of the teacher's groups, or hand-picked students, all as buttons.
 */
export default function AudiencePicker({ value, onChange, error, label = 'Assign to', allLabel = 'All students' }) {
  const { groups } = useGroups();
  const set = (patch) => onChange({ ...value, ...patch });
  const inGroups = value.mode === 'groups';
  const toggle = (code) => {
    const next = new Set(inGroups ? value.groups : []);
    next.has(code) ? next.delete(code) : next.add(code);
    set({ mode: 'groups', groups: next });
  };
  const total = groups.filter(g => value.groups.has(g.code)).reduce((n, g) => n + g.count, 0);
  const button = (on, onClick, children, key, color) => (
    <button key={key} type="button" className={`aud-g ${on ? 'on' : ''}`} style={{ '--gc': color || '#c9123d' }} aria-pressed={on} onClick={onClick}>{children}</button>
  );
  return (
    <>
      <div className="hwq">
        <small>{label}</small>
        <div className="aud-groups" role="group" aria-label={label}>
          {button(value.mode === 'all', () => set({ mode: 'all' }), allLabel, 'all')}
          {groups.map(g => button(inGroups && value.groups.has(g.code), () => toggle(g.code), <><i aria-hidden="true" />{g.name}<small>{g.count}</small></>, g.code, groupColor(g.code)))}
          {button(value.mode === 'selected', () => set({ mode: 'selected' }), 'Select students', 'selected')}
        </div>
      </div>
      {inGroups && value.groups.size > 0 && <p className="sub aud-sum" aria-live="polite">{total} student{total === 1 ? '' : 's'} in {value.groups.size === 1 ? 'this group' : 'these groups'}. Students who join later are included.</p>}
      {inGroups && error && <span className="fld-err">{error}</span>}
      {value.mode === 'selected' && <StudentChecklist chosen={value.students} onChange={students => set({ students })} error={error} />}
    </>
  );
}
