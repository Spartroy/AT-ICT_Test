import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { Chips, Empty, ErrorNote, Loading, fmtDateTime } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import { useTeacherChange } from '../modals/form';
import ClassifiedMarker, { MARKING_URL } from './ClassifiedMarker';
import '../../../styles/classified-marking.css';

const WAITING = 'in_progress';
const LABEL = { in_progress: 'Not handed in', submitted: 'To mark', marked: 'Marked', redo: 'Sent back' };

/** Students by teaching group; those in none sit at their own table. */
const tables = (students) => {
  const by = students.reduce((m, s) => m.set(s.group, [...(m.get(s.group) || []), s]), new Map());
  return [...by.entries()].sort(([a], [b]) => (!a) - (!b) || a.localeCompare(b))
    .map(([group, list]) => ({ group, list: [...list].sort((a, b) => a.name.localeCompare(b.name)) }));
};

/** Work › Classified: a table for each group, each student's book lying on it. */
export default function ClassifiedMarking({ canEdit = true }) {
  const toast = useToast();
  const state = useApi(MARKING_URL, b => b.data?.homework || []);
  useTeacherChange('assignment', state.reload);
  const [picked, setPicked] = useState('');
  const [reading, setReading] = useState(null);

  if (state.loading && !state.data) return <Loading label="Laying out the books…" />;
  if (state.error) return <ErrorNote error={state.error} onRetry={state.reload} />;
  const all = state.data || [];
  if (!all.length) return <Empty icon={BookOpen}>No Classified homework yet. Use “Create H.W”, choose Theory, then “In the digital Classified”.</Empty>;
  const homework = all.find(h => h.id === picked) || all[0];
  const toMark = (h) => h.students.filter(s => s.status === 'submitted').length || '';

  const open = (s) => (s.status === WAITING ? toast(`${s.name} hasn't handed the book in yet.`) : setReading(s));

  return (
    <div className="cm">
      <Chips items={all.map(h => ({ id: h.id, label: h.title, count: toMark(h) }))} value={homework.id} onChange={setPicked} label="Classified homework" />
      <p className="sub">{homework.count} questions · out of {homework.maxScore} · due {fmtDateTime(homework.dueDate)}</p>
      <div className="cm-room">
        {tables(homework.students).map(t => (
          <section key={t.group || 'none'} className="cm-table" aria-label={t.group ? `Group ${t.group}` : 'No group'}>
            <h3>{t.group ? `Group ${t.group}` : 'No group'}</h3>
            <div className="cm-top">
              {t.list.map((s, i) => (
                <button type="button" key={s.id} className={`cm-book ${s.status}`} style={{ '--tilt': `${((i * 7) % 9) - 4}deg` }} onClick={() => open(s)} aria-label={`${s.name}: ${LABEL[s.status]}`}>
                  <span className="cm-cover">
                    <b>Classified</b>
                    <small>CH {homework.chapter}</small>
                    {s.status === 'submitted' && <em className="ribbon">To mark</em>}
                    {s.status === 'redo' && <em className="ribbon redo">Redo</em>}
                    {s.status === 'marked' && <em className="seal">{s.score}</em>}
                  </span>
                  <span className="cm-name" aria-hidden="true">{s.name}<small>{LABEL[s.status]}</small></span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {reading && <ClassifiedMarker assignment={homework.id} student={reading} canEdit={canEdit} onClose={() => { setReading(null); state.reload(); }} />}
    </div>
  );
}
