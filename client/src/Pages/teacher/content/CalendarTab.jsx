import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { Chips, Empty, Ic } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import { addDays, dateKey, fmtKey, timeKey, weekDays } from '../../../lib/cairoTime';
import { cairoToUtc } from '../../../lib/cairoTime';
import { byDay, formatOf, weeksOf } from './contentLogic';
import { Skeleton } from './parts';

/** Week view, Sunday to Saturday (Fri and Sat shaded). Cards can be dragged to another day, or rescheduled in the dialog. */
export default function CalendarTab({ posts, params, setParam, moveToDay, openPostModal, loading, now }) {
  const toast = useToast();
  const [over, setOver] = useState(null);
  if (loading) return <Skeleton rows={5} />;
  const weeks = weeksOf(posts);
  if (!weeks.length) return <Empty>No posts in the calendar yet. Run the seed script to load the plan.</Empty>;

  const wanted = Number(params.get('week'));
  const index = wanted >= 1 && wanted <= weeks.length ? wanted - 1 : Math.max(0, weeks.findIndex(k => weekDays(now)[0].key === k));
  const start = weeks[index];
  const days = weekDays(cairoToUtc(start, '12:00'));
  const map = byDay(posts);
  const todayKey = dateKey(now);

  const drop = (e, key) => {
    e.preventDefault();
    setOver(null);
    const n = Number(e.dataTransfer.getData('text/plain'));
    const post = posts.find(p => p.n === n);
    if (!post) return;
    if (post.status === 'planned' && cairoToUtc(key, timeKey(post.scheduledFor)).getTime() < now.getTime() - 60000) { toast('That time is in the past'); return; }
    moveToDay(post, key);
  };

  return (
    <div>
      <Chips label="Week" value={String(index + 1)} onChange={id => setParam('week', id)} items={weeks.map((k, i) => ({ id: String(i + 1), label: `Week ${i + 1}`, count: undefined, title: fmtKey(k) }))} />
      <p className="sch-sub">{fmtKey(start)} to {fmtKey(addDays(start, 6))}. Drag a card to another day to reschedule it, or open it to pick an exact time.</p>
      <div className="sch-week" role="list" aria-label={`Week ${index + 1}`}>
        {days.map((d) => {
          const here = map[d.key] || [];
          return (
            <section
              key={d.key} role="listitem" aria-label={fmtKey(d.key)}
              className={`sch-day${d.weekend ? ' weekend' : ''}${d.key === todayKey ? ' today' : ''}${over === d.key ? ' over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(d.key); }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(e, d.key)}
            >
              <h4>{fmtKey(d.key)}{d.weekend && <small>weekend</small>}{d.key === todayKey && <small className="today">today</small>}</h4>
              {here.length === 0 && <p className="sch-none">No posts</p>}
              {here.map((p) => {
                const f = formatOf(p);
                return (
                  <button
                    type="button" key={p.n} draggable className={`sch-card${p.status === 'posted' ? ' posted' : ''}`} style={{ '--c': f.color }}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(p.n)); e.dataTransfer.effectAllowed = 'move'; }}
                    onClick={() => openPostModal(p.n)} aria-label={`${f.label}, ${timeKey(p.scheduledFor)}, ${p.title}${p.status === 'posted' ? ', posted' : ''}`}
                  >
                    <span className="sch-card-top"><b>{timeKey(p.scheduledFor)}</b><em>{f.label}</em>{p.status === 'posted' && <Ic as={Check} aria-label="Posted" />}</span>
                    <span className="sch-card-title">{p.title}</span>
                    <small>{p.audience}{p.warning && !p.warningResolved ? ' · check' : ''}</small>
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
