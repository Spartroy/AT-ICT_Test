import React, { useMemo, useState } from 'react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { Chips, Empty } from '../../../components/portal/kit';
import { useToast } from '../../../components/portal/PortalUI';
import { apiError } from '../modals/form';
import { API } from './contentLogic';
import { Skeleton } from './parts';
import NoteCard from './NoteCard';

const NUMBERS = [['reach', 'Reach'], ['saves', 'Saves'], ['shares', 'Shares'], ['profileVisits', 'Profile visits'], ['whatsappMsgs', 'WhatsApp messages']];

/** Weekly rhythm, checklists and the Sunday review. Every list is editable and stored on the server. */
export default function PlaybookTab({ notes, loading, posts, onNotesChanged }) {
  if (loading || (notes.loading && !notes.data)) return <Skeleton rows={6} />;
  const sections = (notes.data || []).filter(n => n.group === 'playbook');
  return (
    <div>
      {sections.length === 0 ? <Empty>The playbook has not been loaded yet.</Empty> : (
        <div className="sch-cards">{sections.map(n => <NoteCard key={n.key} note={n} onSaved={onNotesChanged} />)}</div>
      )}
      <Review posts={posts} />
      <Reminders />
    </div>
  );
}

/** Sunday review: totals for a week, best and worst post, and a form for Instagram Insights numbers (typed by hand). */
function Review({ posts }) {
  const toast = useToast();
  const weeks = useMemo(() => [...new Set(posts.map(p => p.week))].sort((a, b) => a - b), [posts]);
  const [week, setWeek] = useState(weeks[0] || 1);
  const review = useApi(`${API}/metrics?week=${week}`, b => b.data);
  const posted = posts.filter(p => p.week === week && p.status === 'posted');
  const [form, setForm] = useState({ postN: '', reach: '', saves: '', shares: '', profileVisits: '', whatsappMsgs: '' });
  const [busy, setBusy] = useState(false);
  const r = review.data;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { postN: Number(form.postN) };
      NUMBERS.forEach(([k]) => { if (form[k] !== '') body[k] = Number(form[k]); });
      await api.post(`${API}/metrics`, body);
      toast('Numbers saved');
      setForm({ postN: '', reach: '', saves: '', shares: '', profileVisits: '', whatsappMsgs: '' });
      review.reload();
    } catch (err) { toast(apiError(err)); } finally { setBusy(false); }
  };

  return (
    <section className="sch-review" aria-labelledby="sch-review-h">
      <h2 className="sch-h2" id="sch-review-h">Sunday review</h2>
      <p className="sch-sub">Type in the numbers from Instagram Insights for posts you have published. Totals and the best and worst post show here.</p>
      <Chips label="Review week" value={String(week)} onChange={id => setWeek(Number(id))} items={weeks.map(w => ({ id: String(w), label: `Week ${w}` }))} />
      <div className="sch-cards">
        <div className="card">
          <h3>Week {week} totals</h3>
          {r && r.rows.length ? (
            <>
              <dl className="sch-totals">{NUMBERS.map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{r.totals[k]}</dd></div>)}</dl>
              <p className="sch-sub"><b>Best:</b> {r.best && `${r.best.title} (${r.best.reach} reach)`}</p>
              <p className="sch-sub"><b>Lowest:</b> {r.worst ? `${r.worst.title} (${r.worst.reach} reach)` : 'Add a second post to compare.'}</p>
            </>
          ) : <p className="sch-sub">No numbers for this week yet.</p>}
        </div>
        <form className="card sch-form" onSubmit={submit}>
          <h3>Add numbers</h3>
          {posted.length === 0 ? <p className="sch-sub">Mark a post from this week as posted first.</p> : (
            <>
              <label>Post<select className="inp" value={form.postN} onChange={e => setForm(f => ({ ...f, postN: e.target.value }))} required>
                <option value="">Choose a posted post</option>
                {posted.map(p => <option key={p.n} value={p.n}>{p.n} · {p.title}</option>)}
              </select></label>
              <div className="sch-numbers">{NUMBERS.map(([k, label]) => (
                <label key={k}>{label}<input className="inp" type="number" min="0" inputMode="numeric" value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} /></label>
              ))}</div>
              <button type="submit" className="btn p sm" disabled={busy || !form.postN}>Save numbers</button>
            </>
          )}
        </form>
      </div>
    </section>
  );
}

/** Switch for the daily 18:00 Cairo reminder (posts due in the next 24 hours). */
function Reminders() {
  const toast = useToast();
  const s = useApi(`${API}/settings`, b => b.data);
  const [busy, setBusy] = useState(false);
  const on = !!(s.data && s.data.remindersEnabled);
  const toggle = async () => {
    setBusy(true);
    try { const res = await api.put(`${API}/settings`, { remindersEnabled: !on }); s.setData(res.data); toast(res.data.remindersEnabled ? 'Daily reminder is on' : 'Daily reminder is off'); } catch (e) { toast(apiError(e)); } finally { setBusy(false); }
  };
  return (
    <section className="card sch-note" aria-labelledby="sch-rem-h">
      <h3 id="sch-rem-h">Daily reminder</h3>
      <p className="sch-sub">At 18:00 Cairo time you get one notification for each post due in the next 24 hours.</p>
      <label className="sch-switch"><input type="checkbox" role="switch" checked={on} disabled={busy || s.loading} onChange={toggle} /><span>{on ? 'On' : 'Off'}</span></label>
    </section>
  );
}
