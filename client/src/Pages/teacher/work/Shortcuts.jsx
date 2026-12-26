import React from 'react';
import { ChevronRight } from 'lucide-react';

const SHOWN = 8;

/**
 * What the page opens on: the tables that are worth going to, those with work waiting first, one tap each.
 * A row: { key, tag, color, title, detail, count, open }.
 */
export default function Shortcuts({ rows, empty }) {
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  const total = rows.reduce((n, r) => n + r.count, 0);
  return (
    <div className="cm-short">
      <h3>{total ? `Waiting for you (${total})` : 'Nothing waiting for you'}</h3>
      {!rows.length && <p className="sub">{empty}</p>}
      <ul>
        {sorted.slice(0, SHOWN).map(r => (
          <li key={r.key}>
            <button type="button" onClick={r.open} aria-label={`Open ${r.title}, ${r.tag}${r.count ? `, ${r.count} waiting` : ''}`}>
              <s style={r.color ? { background: r.color } : undefined}>{r.tag}</s>
              <span><b>{r.title}</b><small>{r.detail}</small></span>
              {r.count > 0 && <em>{r.count}</em>}
              <ChevronRight className="i" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
