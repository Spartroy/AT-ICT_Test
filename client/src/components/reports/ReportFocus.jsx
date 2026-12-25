import React from 'react';
import { Clock, Target } from 'lucide-react';

const plain = (s, vars = {}) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k]);
const PROGRAMS = { word: 'Word', powerpoint: 'PowerPoint', access: 'Access', excel: 'Excel', sharepoint: 'SharePoint' };

/** "word-cg1" → "Word · Guide 1" */
export const guideName = (id) => {
  const m = String(id).match(/^(\w+)-(cg|ht)(\d+)$/);
  return m ? `${PROGRAMS[m[1]] || m[1]} · ${m[2] === 'cg' ? 'Guide' : 'Task'} ${m[3]}` : id;
};
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/** What to practise, and the practical times of the week. Nothing is drawn for a week with neither. */
export default function ReportFocus({ focus, t = plain }) {
  const { skills = [], topics = [], times = [] } = focus || {};
  return (
    <>
      {(skills.length > 0 || topics.length > 0) && (
        <section className="rp-section" aria-labelledby="rp-focus">
          <h3 id="rp-focus">{t('Focus on next')}</h3>
          <ul className="rp-focus">
            {skills.map(s => (
              <li key={`${s.guide}:${s.name}:${s.steps[0]}`} className={s.fixed ? 'fixed' : ''}>
                <Target className="i" aria-hidden="true" />
                <b>{s.name || t('Step {n}', { n: s.steps.join(', ') })}</b>
                <small>{guideName(s.guide)} · {t('step {n}', { n: s.steps.join(', ') })}{s.fixed ? ` · ${t('fixed')}` : ''}</small>
              </li>
            ))}
            {topics.map(x => (
              <li key={`${x.chapter}:${x.topic}`}>
                <Target className="i" aria-hidden="true" />
                <b>{x.topic || t('Chapter {n}', { n: x.chapter })}</b>
                <small>{t('Classified CH {n}', { n: x.chapter })} · {t(x.numbers.length === 1 ? 'question {n}' : 'questions {n}', { n: x.numbers.join(', ') })} · {t('{n} marks lost', { n: x.lost })}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      {times.length > 0 && (
        <section className="rp-section" aria-labelledby="rp-times">
          <h3 id="rp-times">{t('Practical times')}</h3>
          <ul className="rp-focus">
            {times.map(x => (
              <li key={x.guide} className={x.minutes && x.seconds > x.minutes * 60 ? 'slow' : 'fixed'}>
                <Clock className="i" aria-hidden="true" />
                <b>{guideName(x.guide)}</b>
                <small>{clock(x.seconds)}{x.minutes ? ` · ${t('book time {n} min', { n: x.minutes })}` : ''}{x.tries > 1 ? ` · ${t('{n} tries', { n: x.tries })}` : ''}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
