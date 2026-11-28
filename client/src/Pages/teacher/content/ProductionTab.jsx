import React from 'react';
import { Empty } from '../../../components/portal/kit';
import { fmtCairoDay } from '../../../lib/cairoTime';
import { FormatPill, Skeleton } from './parts';
import NoteCard from './NoteCard';

/** Motion-graphic scripts, the filming plan by batch, and the editable "before the first filmed Reel" checklist. */
export default function ProductionTab({ posts, items, library, notes, openPostModal, openItemModal, loading }) {
  if (loading) return <Skeleton rows={6} />;
  const postOf = (i) => posts.find(p => p.itemType === i.itemType && p.itemId === i.itemId);
  const graphics = items.filter(i => i.itemType === 'Motion');
  const days = (library && library.filmingDays) || {};
  // The plan follows the calendar: scheduled reels (not motion graphics), grouped by filming batch.
  const filmed = items.filter(i => i.itemType === 'Reel' && i.batch && postOf(i));
  const batches = Object.keys(days).map(b => ({ b, day: days[b], reels: filmed.filter(i => i.batch === b).sort((x, y) => new Date(postOf(x).scheduledFor) - new Date(postOf(y).scheduledFor)) })).filter(x => x.reels.length);
  const checklist = (notes.data || []).find(n => n.key === 'checklist:first-reel');

  return (
    <div>
      <h2 className="sch-h2">Motion graphics</h2>
      <p className="sch-sub">Record the Arabic voice-over, then the video is built. Each card shows the script and the beats.</p>
      {graphics.length === 0 ? <Empty>No motion graphics loaded.</Empty> : (
        <div className="sch-cards">
          {graphics.map(g => {
            const p = postOf(g);
            return (
              <article className="card sch-mg" key={g.itemId}>
                <div className="sch-ltop"><FormatPill type="Motion" /><b>{g.itemId}</b>{g.duration && <span className="sch-chip">{g.duration}</span>}</div>
                <h3>{g.title}</h3>
                <div className="sch-box" dir="auto" tabIndex={0} aria-label={`Voice-over for ${g.title}`}>{g.voiceoverAr}</div>
                <ul className="sch-beats">{(g.beats || []).map((b, i) => <li key={i}>{b}</li>)}</ul>
                <button type="button" className="btn o sm" onClick={() => (p ? openPostModal(p.n) : openItemModal(g))}>{p ? `Open post (${fmtCairoDay(p.scheduledFor)})` : 'Open item'}</button>
              </article>
            );
          })}
        </div>
      )}

      <h2 className="sch-h2">Filming plan</h2>
      <p className="sch-sub">Suggested days. Batches come from your settings cards, one setup per batch. Edit within 2 days of filming.</p>
      {batches.length === 0 ? <Empty>No reels with a filming batch are scheduled.</Empty> : (
        <div className="sch-cards">
          {batches.map(({ b, day, reels }) => (
            <article className="card" key={b}>
              <span className="sch-tag">Batch {b} · {day}</span>
              <h3>{reels.map(r => r.itemId).join(', ')}</h3>
              <ul className="sch-bullets">
                {reels.map(r => (
                  <li key={r.itemId}><button type="button" className="sch-link" onClick={() => openPostModal(postOf(r).n)}>{r.itemId} {r.title}</button> posts {fmtCairoDay(postOf(r).scheduledFor)}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}

      <h2 className="sch-h2">Before the first filmed Reel posts</h2>
      {checklist ? <NoteCard note={checklist} tickable onSaved={notes.reload} /> : <Empty>The checklist has not been loaded yet.</Empty>}
    </div>
  );
}
