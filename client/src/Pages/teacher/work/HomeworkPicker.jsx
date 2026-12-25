import React, { useState } from 'react';
import { PHASES, groupChapters } from '../../guide/guideLogic';
import useApi from '../../../hooks/useApi';
import { groupColor } from '../../../lib/groups';

const ROMAN = ['I', 'II', 'III'];
const waiting = (students) => students.filter(s => s.status === 'submitted').length;
const Count = ({ n }) => (n ? <i title={`${n} to mark`}>{n}</i> : null);

/** Group "A" is G1, "B" is G2…; students in no group share a dash. */
export const shortGroup = (code) => {
  const at = String(code || '').toUpperCase().charCodeAt(0) - 64;
  return at >= 1 && at <= 26 ? `G${at}${String(code).slice(1)}` : '–';
};

/** The groups with a book for any of these homeworks. */
const groupsOf = (list) => [...new Set(list.flatMap(h => h.students.map(s => s.group)))].sort((a, b) => (!a) - (!b) || a.localeCompare(b));
const inGroup = (h, group) => h.students.filter(s => s.group === group);

/**
 * Phases I, II, III. Clicking one branches out all its chapters; pointing at (or tapping) a chapter floats its
 * groups up as circles. Choosing a group lays out its table and folds everything away but the three phases.
 */
export default function HomeworkPicker({ homework, value, group, onPick }) {
  const book = useApi('/api/theory-quiz/teacher/classified-chapters', b => b.data?.chapters || []);
  const chosen = homework.find(h => h.id === value);
  const phases = groupChapters(book.data || []);
  const [phase, setPhase] = useState('');
  const [open, setOpen] = useState('');
  const setsOf = (key) => homework.filter(h => String(h.chapter) === key); // newest first, as the server sends them
  const chapters = phases.find(p => p.title === phase)?.items.map(x => x.ch) || [];

  return (
    <div className="cm-pick">
      <div className="cm-phases" role="group" aria-label="Phase">
        {PHASES.map((p, i) => (
          <button type="button" key={p.title} title={p.title} aria-expanded={phase === p.title}
            aria-pressed={!!chosen && !!phases.find(g => g.title === p.title)?.items.some(x => x.ch.key === String(chosen.chapter))} onClick={() => { setPhase(x => (x === p.title ? '' : p.title)); setOpen(''); }}>
            Phase {ROMAN[i]}<Count n={homework.filter(h => phases.find(g => g.title === p.title)?.items.some(x => x.ch.key === String(h.chapter))).reduce((n, h) => n + waiting(h.students), 0)} />
          </button>
        ))}
      </div>
      {phase && (
        <div className="cm-branch" key={phase} role="group" aria-label="Chapter">
          {chapters.map((c, i) => {
            const list = setsOf(c.key);
            return (
              <div key={c.key} className="cm-chapter" style={{ '--i': i }} onMouseEnter={() => setOpen(c.key)} onMouseLeave={() => setOpen(o => (o === c.key ? '' : o))}>
                <button type="button" title={list.length ? c.title : `${c.title}: no homework yet`} className={list.length ? '' : 'unset'} aria-expanded={open === c.key}
                  aria-pressed={!!chosen && String(chosen.chapter) === c.key} onClick={() => setOpen(c.key)} onFocus={() => setOpen(c.key)}>
                  CH {c.key}<Count n={list.reduce((n, h) => n + waiting(h.students), 0)} />
                </button>
                {open === c.key && (
                  <div className="cm-orbit" role="group" aria-label={`Groups of CH ${c.key}`}>
                    {groupsOf(list).map((g, k) => (
                      <button type="button" key={g || 'none'} style={{ '--k': k, '--ring': groupColor(g) }} title={g ? `Group ${g}` : 'No group'} aria-label={g ? shortGroup(g) : 'No group'}
                        aria-pressed={group === g && !!chosen && String(chosen.chapter) === c.key} onClick={() => { onPick(list.find(h => inGroup(h, g).length).id, g); setPhase(''); setOpen(''); }}>
                        {shortGroup(g)}<Count n={list.reduce((n, h) => n + waiting(inGroup(h, g)), 0)} />
                      </button>
                    ))}
                    {!list.length && <small>No homework yet</small>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
