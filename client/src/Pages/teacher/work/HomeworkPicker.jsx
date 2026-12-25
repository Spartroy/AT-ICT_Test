import React, { useState } from 'react';
import { PHASES, groupChapters } from '../../guide/guideLogic';
import useApi from '../../../hooks/useApi';
import { fmtDateTime } from '../../../components/portal/kit';

const phaseOf = (chapter) => groupChapters([{ key: String(chapter) }])[0].title;
const waiting = (list) => list.reduce((n, h) => n + h.students.filter(s => s.status === 'submitted').length, 0);
const Count = ({ n }) => (n ? <i title={`${n} to mark`}>{n}</i> : null);

/**
 * Three phase pills in the middle. Pointing at one (or tapping it) branches out the chapters that have homework;
 * a chapter set more than once then offers each by its due date.
 */
export default function HomeworkPicker({ homework, value, onPick }) {
  const names = useApi('/api/theory-quiz/teacher/classified-chapters', b => b.data?.chapters || []);
  const chosen = homework.find(h => h.id === value);
  const [hover, setHover] = useState('');
  const [chapter, setChapter] = useState('');
  const phase = hover || (chosen ? phaseOf(chosen.chapter) : '');
  const inPhase = (title) => homework.filter(h => phaseOf(h.chapter) === title);
  const chapters = [...new Set(inPhase(phase).map(h => String(h.chapter)))].sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b));
  const open = chapters.includes(chapter) ? chapter : chosen && chapters.includes(String(chosen.chapter)) ? String(chosen.chapter) : '';
  const sets = homework.filter(h => String(h.chapter) === open);

  const pickChapter = (key) => {
    setChapter(key);
    const list = homework.filter(h => String(h.chapter) === key);
    if (list.length === 1) onPick(list[0].id);
  };

  return (
    <div className="cm-pick" onMouseLeave={() => setHover('')}>
      <div className="cm-phases" role="group" aria-label="Phase">
        {PHASES.map((p, i) => (
          <button type="button" key={p.title} aria-expanded={phase === p.title} disabled={!inPhase(p.title).length}
            onMouseEnter={() => { if (inPhase(p.title).length) setHover(p.title); }} onFocus={() => setHover(p.title)} onClick={() => setHover(p.title)}>
            <small>Phase {i + 1}</small>{p.title}<Count n={waiting(inPhase(p.title))} />
          </button>
        ))}
      </div>
      {phase && (
        <div className="cm-branch" key={phase} role="group" aria-label="Chapter">
          {chapters.map((key, i) => (
            <button type="button" key={key} style={{ '--i': i }} aria-pressed={open === key} onClick={() => pickChapter(key)}>
              CH {key} {names.data?.find(c => c.key === key)?.title || ''}<Count n={waiting(homework.filter(h => String(h.chapter) === key))} />
            </button>
          ))}
        </div>
      )}
      {sets.length > 1 && (
        <div className="cm-branch small" role="group" aria-label="Homework">
          {sets.map((h, i) => (
            <button type="button" key={h.id} style={{ '--i': i }} aria-pressed={value === h.id} onClick={() => onPick(h.id)}>
              {h.count} question{h.count === 1 ? '' : 's'} · due {fmtDateTime(h.dueDate)}<Count n={waiting([h])} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
