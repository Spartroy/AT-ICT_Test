import React from 'react';

/** Questions grouped by the page of the printed book they start on. */
export const sheets = (items) => items.reduce((out, item) => {
  const last = out[out.length - 1];
  if (last && last.page === item.page) last.items.push(item);
  else out.push({ page: item.page, items: [item] });
  return out;
}, []);

export const STICKERS = { question: '?', tick: '✓', cross: '✗', star: '★' };

/**
 * The teacher's pen lines and stickers over one printed question, placed as fractions of it, so the student sees
 * them where they were put.
 */
export function Ink({ notes, live, ...handlers }) {
  return (
    <div className="cls-ink" {...handlers}>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        {[...notes.filter(n => n.type === 'pen'), ...(live ? [live] : [])].map((n, i) => <polyline key={i} points={n.points.map(p => p.join(',')).join(' ')} />)}
      </svg>
      {notes.filter(n => n.type !== 'pen').map((n, i) => (
        <span key={i} className={`cls-sticker ${n.type}`} role="img" aria-label={`${n.type} sticker`} style={{ left: `${n.x * 100}%`, top: `${n.y * 100}%` }}>{STICKERS[n.type]}</span>
      ))}
    </div>
  );
}
