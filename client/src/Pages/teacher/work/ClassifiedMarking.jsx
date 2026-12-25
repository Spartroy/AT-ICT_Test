import React, { useEffect, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { Empty, ErrorNote, Loading, fmtDateTime } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import { useTeacherChange } from '../modals/form';
import ClassifiedMarker, { MARKING_URL } from './ClassifiedMarker';
import HomeworkPicker from './HomeworkPicker';
import BookFlight, { FLIGHT, canFly } from './BookFlight';
import '../../../styles/classified-marking.css';

const WAITING = 'in_progress';
const LABEL = { in_progress: 'Not handed in', submitted: 'To mark', marked: 'Marked', redo: 'Sent back' };

/** Work › Classified: choose by phase, chapter and group, and that group's books are laid on its table. */
export default function ClassifiedMarking({ canEdit = true }) {
  const toast = useToast();
  const state = useApi(MARKING_URL, b => b.data?.homework || []);
  useTeacherChange('assignment', state.reload);
  const [picked, setPicked] = useState('');
  const [group, setGroup] = useState('');
  // The book in hand: { student, from, stage: 'opening' | 'open' | 'closing' }
  const [book, setBook] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (state.loading && !state.data) return <Loading label="Laying out the books…" />;
  if (state.error) return <ErrorNote error={state.error} onRetry={state.reload} />;
  const all = state.data || [];
  if (!all.length) return <Empty icon={BookOpen}>No Classified homework yet. Use “Create H.W”, choose Theory, then “In the digital Classified”.</Empty>;
  const homework = all.find(h => h.id === picked);
  const list = homework ? homework.students.filter(x => x.group === group).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const table = group ? `Group ${group}` : 'No group';

  const later = (ms, next) => { clearTimeout(timer.current); timer.current = setTimeout(next, ms); };
  const open = (s, e) => {
    if (s.status === WAITING) return toast(`${s.name} hasn't handed the book in yet.`);
    if (!canFly()) return setBook({ student: s, stage: 'open' });
    const from = e.currentTarget.querySelector('.cm-cover').getBoundingClientRect();
    setBook({ student: s, from, stage: 'opening' });
    return later(FLIGHT, () => setBook(b => b && { ...b, stage: 'open' }));
  };
  const close = () => {
    state.reload();
    if (!book.from) return setBook(null);
    setBook({ ...book, stage: 'closing' });
    return later(FLIGHT, () => setBook(null));
  };

  return (
    <div className="cm">
      <HomeworkPicker homework={all} value={picked} group={group} onPick={(id, g) => { setPicked(id); setGroup(g); }} />
      {!homework ? <p className="sub cm-hint">Choose a phase, a chapter, then a group.</p> : (
        <>
          <p className="sub cm-facts">CH {homework.chapter} · {homework.count} question{homework.count === 1 ? '' : 's'} · out of {homework.maxScore} · due {fmtDateTime(homework.dueDate)}</p>
          <div className="cm-room one">
            <section key={`${homework.id}:${group}`} className="cm-table" aria-label={table}>
              <h3>{table}</h3>
              <div className="cm-top">
                {list.map((s, i) => (
                  <button type="button" key={s.id} className={`cm-book ${s.status} ${book?.student.id === s.id ? 'gone' : ''}`} style={{ '--tilt': `${((i * 7) % 9) - 4}deg` }} onClick={e => open(s, e)} aria-label={`${s.name}: ${LABEL[s.status]}`}>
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
          </div>
        </>
      )}
      {book?.stage === 'open' && <ClassifiedMarker assignment={homework.id} student={book.student} canEdit={canEdit} onClose={close} />}
      {book && book.from && book.stage !== 'open' && <BookFlight from={book.from} chapter={homework.chapter} name={book.student.name} closing={book.stage === 'closing'} />}
    </div>
  );
}
