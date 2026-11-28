import React from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { Ic } from '../../../components/portal/kit';
import { countdown, fmtCairoDay, timeKey } from '../../../lib/cairoTime';
import { FormatPill, Thumb } from './parts';

/** "Up next": the next unposted post, its Cairo date and time, a live countdown (red when overdue) and an Open button. */
export default function UpNextBar({ next, item, now, warn, warnCount, onOpen, loading }) {
  if (loading) return <div className="sch-next sch-skeleton" aria-busy="true" />;
  if (!next) return <div className="sch-next done"><b>All posts are published.</b><span>Nothing left in the calendar.</span></div>;
  const cd = countdown(next.scheduledFor, now);
  return (
    <div className={`sch-next${cd.overdue ? ' late' : ''}`} role="region" aria-label="Up next">
      {warn && (
        <div className="sch-banner" role="alert">
          <Ic as={AlertTriangle} />
          <span>{warnCount > 1 ? `${warnCount} posts in the next 48 hours have an unresolved warning.` : 'A post in the next 48 hours has an unresolved warning.'} Open it and resolve it before posting.</span>
        </div>
      )}
      <div className="sch-next-row">
        <Thumb item={item} post={next} size="sm" />
        <div className="sch-next-main">
          <small>Up next · post {next.n}</small>
          <b>{next.title}</b>
          <span>
            <FormatPill type={next.itemType === 'Motion' ? 'Motion' : next.format} /> {fmtCairoDay(next.scheduledFor)} · {timeKey(next.scheduledFor)} Cairo
            {' · '}<em className={cd.overdue ? 'late' : ''}>{cd.text}</em>
          </span>
        </div>
        <button type="button" className="btn p sm" onClick={onOpen}>Open<Ic as={ArrowRight} /></button>
      </div>
    </div>
  );
}
