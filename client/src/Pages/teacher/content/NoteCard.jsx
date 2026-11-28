import React, { useState } from 'react';
import { Pencil } from 'lucide-react';
import { api } from '../../../lib/api';
import { Ic } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import { apiError } from '../modals/form';
import { API } from './contentLogic';

/**
 * An editable list stored on the server (a Production checklist or a Playbook section).
 * `tickable` shows checkboxes that save as you tick; Edit opens a box with one item per line.
 */
export default function NoteCard({ note, tickable = false, onSaved }) {
  const toast = useToast();
  const [items, setItems] = useState(note.items);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (next) => {
    setBusy(true);
    try {
      const res = await api.post(`${API}/checklist`, { key: note.key, items: next });
      setItems(res.data.note.items);
      onSaved && onSaved();
      return true;
    } catch (e) { toast(apiError(e)); return false; } finally { setBusy(false); }
  };

  const tick = async (i) => {
    const before = items;
    const next = items.map((it, k) => (k === i ? { ...it, done: !it.done } : it));
    setItems(next);
    if (!(await save(next))) setItems(before);
  };

  const startEdit = () => { setText(items.map(i => i.text).join('\n')); setEditing(true); };
  const saveEdit = async () => {
    const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
    const keep = new Map(items.map(i => [i.text, i.done]));
    if (await save(lines.map(t => ({ text: t, done: keep.get(t) || false })))) setEditing(false);
  };

  return (
    <div className="card sch-note">
      {note.tag && <span className="sch-tag">{note.tag}</span>}
      <h3>{note.title}</h3>
      {editing ? (
        <>
          <label className="sch-sub" htmlFor={`n-${note.key}`}>One item per line</label>
          <textarea id={`n-${note.key}`} className="inp" dir="auto" rows={Math.max(4, text.split('\n').length + 1)} value={text} onChange={e => setText(e.target.value)} />
          <div className="sch-actions">
            <button type="button" className="btn p sm" disabled={busy} onClick={saveEdit}>Save</button>
            <button type="button" className="btn o sm" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          {items.length === 0 ? <p className="sch-sub">Nothing here. Press Edit to add items.</p> : (
            <ul className={tickable ? 'sch-ticks' : 'sch-bullets'}>
              {items.map((it, i) => (
                <li key={`${i}-${it.text}`}>
                  {tickable
                    ? <label><input type="checkbox" checked={it.done} disabled={busy} onChange={() => tick(i)} /><span dir="auto" className={it.done ? 'done' : ''}>{it.text}</span></label>
                    : <span dir="auto">{it.text}</span>}
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="btn o sm" onClick={startEdit}><Ic as={Pencil} />Edit</button>
        </>
      )}
    </div>
  );
}
