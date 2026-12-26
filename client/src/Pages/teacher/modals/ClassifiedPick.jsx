import React, { useEffect, useState } from 'react';
import useApi from '../../../hooks/useApi';
import { Loading } from '../../../components/portal/kit';
import { groupChapters } from '../../guide/guideLogic';
import { ChoiceRow } from './form';

const URL = '/api/theory-quiz/teacher/classified-chapters';

/** What the chosen questions are out of. */
export const classifiedTotal = (book) => book.questions.filter(q => book.numbers.includes(q.number)).reduce((n, q) => n + q.marks, 0);

/** The title a digital Classified homework gets: the chapter, and which questions when it isn't all of them. */
export const classifiedTitle = (book) => {
  const { numbers, questions } = book;
  let part = '';
  if (numbers.length && numbers.length < questions.length) {
    const from = questions.findIndex(q => q.number === numbers[0]);
    const inARow = numbers.every((n, i) => questions[from + i]?.number === n);
    if (numbers.length === 1) part = ` · Q${numbers[0]}`;
    else part = inARow ? ` · Q${numbers[0]}–${numbers[numbers.length - 1]}` : ` · ${numbers.length} questions`;
  }
  return `Classified · CH ${book.chapter} ${book.title}${part}`;
};

/** Phase, then chapter, then either the whole chapter or a range of its questions. */
export default function ClassifiedPick({ value, onChange }) {
  const chapters = useApi(URL, b => b.data?.chapters || []);
  const list = useApi(value.chapter ? `${URL}/${value.chapter}` : null, b => b.data?.questions || []);

  const questions = list.data;
  const [phase, setPhase] = useState('');
  const phases = groupChapters(chapters.data || []);
  const inPhase = phases.find(p => p.title === phase);
  useEffect(() => {
    if (questions && value.chapter && !value.questions.length) onChange({ ...value, questions, numbers: questions.map(q => q.number) });
    // Only when a chapter's questions arrive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questions]);

  const pickChapter = (key) => onChange({ whole: value.whole, chapter: key, title: chapters.data.find(c => c.key === key)?.title || '', numbers: [], questions: [] });
  const flip = (n) => onChange({ ...value, numbers: value.numbers.includes(n) ? value.numbers.filter(x => x !== n) : [...value.numbers, n].sort((a, b) => a - b) });
  const range = (from, to) => onChange({ ...value, numbers: value.questions.filter(q => q.number >= from && q.number <= to).map(q => q.number) });
  const first = value.numbers[0] || '';
  const last = value.numbers[value.numbers.length - 1] || '';
  const top = value.questions[value.questions.length - 1]?.number || 1;

  return (
    <>
      <ChoiceRow title="Phase" options={phases.map(p => ({ value: p.title, label: p.title }))} value={phase}
        onChange={v => { setPhase(v); onChange({ whole: value.whole, chapter: '', title: '', numbers: [], questions: [] }); }} />
      {inPhase && <ChoiceRow title="Chapter" options={inPhase.items.map(({ ch }) => ({ value: ch.key, label: `CH ${ch.key} ${ch.title}` }))} value={value.chapter} onChange={pickChapter} />}
      {value.chapter && list.loading && !value.questions.length && <Loading label="Loading the questions…" />}
      {value.questions.length > 0 && (
        <ChoiceRow title="Questions" options={[{ value: 'all', label: `Full chapter (${value.questions.length})` }, { value: 'range', label: 'Range of questions' }]}
          value={value.whole === false ? 'range' : 'all'}
          onChange={v => onChange({ ...value, whole: v === 'all', numbers: value.questions.map(q => q.number) })} />
      )}
      {value.questions.length > 0 && value.whole === false && (
        <div className="hwq">
          <small>{value.numbers.length} of {value.questions.length} chosen</small>
          <div className="cp-bar">
            <button type="button" className="btn o sm" onClick={() => onChange({ ...value, numbers: [] })}>None</button>
            <label>From <input className="inp" type="number" min="1" max={top} aria-label="From question" value={first} onChange={e => range(Number(e.target.value) || 1, Math.max(Number(last) || top, Number(e.target.value) || 1))} /></label>
            <label>to <input className="inp" type="number" min="1" max={top} aria-label="To question" value={last} onChange={e => range(Number(first) || 1, Number(e.target.value) || top)} /></label>
          </div>
          <ul className="cp-list">
            {value.questions.map(q => (
              <li key={q.number}>
                <label>
                  <input type="checkbox" checked={value.numbers.includes(q.number)} onChange={() => flip(q.number)} />
                  <b>{q.number}</b><span>{q.text}</span><small>{q.marks}m</small>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
