import React, { useState } from 'react';
import { CalendarClock, Trash2 } from 'lucide-react';
import { Ic, fmtDateTime } from '../../../components/portal/kit';

/**
 * The homework card lying on a table. Closed, it is just a card; clicked, it opens to the name and the deadline.
 * The same work set more than once lists each deadline, and `onPick` switches between them.
 */
export default function TableCard({ title, sets, value, onPick, onDelete }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`cm-card ${open ? 'open' : ''}`}>
      <button type="button" className="cm-card-face" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Ic as={CalendarClock} />Homework
      </button>
      {open && (
        <div className="cm-card-body">
          <b>{title}</b>
          {!sets.length && <small>No deadline set</small>}
          <ul>
            {sets.map(s => (
              <li key={s.id}>
                {sets.length > 1 && onPick
                  ? <button type="button" className="cm-due" aria-pressed={value === s.id} onClick={() => onPick(s.id)}>Due {fmtDateTime(s.dueDate)}</button>
                  : <small>Due {fmtDateTime(s.dueDate)}</small>}
                {onDelete && <button type="button" className="cm-bin" title="Delete homework" aria-label={`Delete ${s.title}`} onClick={() => onDelete(s.id, s.title)}><Trash2 aria-hidden="true" /></button>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
