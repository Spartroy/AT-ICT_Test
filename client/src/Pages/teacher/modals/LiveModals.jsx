import React, { useEffect, useMemo, useState } from 'react';
import { Video, ClipboardCheck, Check, X } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { api } from '../../../lib/api';
import { API_ENDPOINTS } from '../../../config/api';
import { Dialog, DialogHeader, useToast } from '../../../components/portal/PortalUI';
import { Empty, ErrorNote, Ic, Loading, fmtDateTime } from '../../../components/portal/kit';
import { WEEK, shortTime, toMinutes } from '../../student/scheduleUtils';
import { ChoiceRow, FormDialog, Fld, announceChange, apiError, toLocalInput } from './form';
import { GroupChoice } from './AudiencePicker';
import useGroups from '../../../hooks/useGroups';
import { FocusList } from '../../../components/portal/LiveMonitor';
import { fmtAway } from '../../../components/portal/liveFocus';

const TYPES = ['theory', 'practical', 'revision', 'quiz'].map(t => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }));

/** The next date this weekday + clock time happens (today counts while it is still ahead). */
function nextOccurrence(day, startTime) {
  const mins = toMinutes(startTime);
  const idx = WEEK.indexOf(day);
  if (mins === null || idx < 0) return null;
  const now = new Date();
  const d = new Date(now);
  d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
  const today = now.getDay();
  let ahead = (idx - today + 7) % 7;
  if (ahead === 0 && d <= now) ahead = 7;
  d.setDate(d.getDate() + ahead);
  return d;
}

const LINK_MODES = [
  { value: 'preset', label: 'My saved link' },
  { value: 'auto', label: 'New room automatically' },
  { value: 'manual', label: 'Paste a link' }
];

const DELIVERY = [
  { value: 'external', label: 'Zoom / Meet link (new tab)' },
  { value: 'embedded', label: 'Inside the website (focus monitored)' }
];

const blank = (linkMode = 'manual') => ({ delivery: 'external', title: '', topic: '', type: 'theory', notes: '', meetingUrl: '', linkMode, groups: new Set(), when: 'now', startsAt: '', durationMin: 90, slotKey: '', onlyAssigned: true });

/** Start a class now or schedule one; optionally tie it to a slot of the weekly timetable. */
const slotKey = (scheduleId, day, startTime, endTime, topic) => [scheduleId, day, startTime, endTime || '', topic || ''].join('|');

export function LiveSessionModal({ open, onClose, session, slot }) {
  const toast = useToast();
  const schedules = useApi(open ? API_ENDPOINTS.SCHEDULE.SCHEDULES : null, b => b.data?.schedules || []);
  const { groups, live } = useGroups(open);
  const [f, setF] = useState(blank);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const slots = useMemo(() => (schedules.data || []).flatMap(s => (s.schedule || []).flatMap(d => (d.sessions || [])
    .filter(x => x.isActive !== false)
    .map((x) => ({ key: slotKey(s._id, d.day, x.startTime, x.endTime, x.topic), scheduleId: s._id, scheduleTitle: s.title, day: d.day, startTime: x.startTime, topic: x.topic, type: x.type })))), [schedules.data]);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (!session && slot) {
      // Opened from a slot in the weekly schedule (hover › Go live): prefill from it.
      const at = nextOccurrence(slot.day, slot.startTime);
      setF({
        ...blank(live.mode), title: slot.topic || `${slot.day} class`, topic: slot.topic || '', type: slot.type || 'theory',
        when: 'later', startsAt: at ? toLocalInput(at) : '', slotKey: slotKey(slot.scheduleId, slot.day, slot.startTime, slot.endTime, slot.topic), slotObj: slot
      });
      return;
    }
    if (!session) { setF(blank(live.mode)); return; }
    setF({
      delivery: session.delivery || 'external', title: session.title, topic: session.topic || '', type: session.type, notes: session.notes || '', meetingUrl: session.meetingUrl || '', linkMode: 'manual', groups: new Set(session.groups || []),
      when: 'later', startsAt: toLocalInput(session.startsAt), durationMin: session.durationMin || 90,
      slotKey: '', onlyAssigned: true
    });
  }, [open, session, slot, live.mode]);

  const set = (patch) => setF(x => ({ ...x, ...patch }));

  // What "My saved link" means right now: the chosen group's own link, otherwise the default one.
  const presetUrl = useMemo(() => {
    const chosenGroups = groups.filter(g => f.groups.has(g.code));
    return (chosenGroups.length === 1 && chosenGroups[0].meetingUrl) || live.url || chosenGroups.find(g => g.meetingUrl)?.meetingUrl || '';
  }, [groups, f.groups, live.url]);
  const pickSlot = (key) => {
    const picked = slots.find(s => s.key === key);
    if (!picked) { set({ slotKey: '' }); return; }
    const at = nextOccurrence(picked.day, picked.startTime);
    set({
      slotKey: key,
      type: picked.type || f.type,
      topic: f.topic || picked.topic || '',
      title: f.title || picked.topic || `${picked.day} class`,
      ...(at ? { when: 'later', startsAt: toLocalInput(at) } : {})
    });
  };

  const submit = async () => {
    if (!f.title.trim()) { setError('Give the session a title'); return; }
    if (f.linkMode === 'manual' && !/^https?:\/\//i.test(f.meetingUrl.trim())) { setError('Paste the meeting link (Zoom, Google Meet…) starting with https://'); return; }
    if (f.delivery === 'external' && f.linkMode === 'preset' && !presetUrl) { setError('No saved link yet. Add one in Students › Groups, or paste a link instead.'); return; }
    if (f.when === 'later' && !f.startsAt) { setError('Pick when the session starts'); return; }
    const chosen = slots.find(s => s.key === f.slotKey) || (f.slotKey ? f.slotObj : null);
    const body = {
      title: f.title.trim(), topic: f.topic.trim(), type: f.type, notes: f.notes.trim(), durationMin: Number(f.durationMin) || 90,
      delivery: f.delivery, linkMode: f.linkMode, groups: [...f.groups], ...(f.linkMode === 'manual' && { meetingUrl: f.meetingUrl.trim() }),
      startsAt: f.when === 'later' ? new Date(f.startsAt).toISOString() : undefined,
      ...(chosen ? { scheduleId: chosen.scheduleId, day: chosen.day, startTime: chosen.startTime, slotTopic: chosen.topic, onlyAssigned: f.onlyAssigned } : {})
    };
    setBusy(true);
    try {
      if (session) await api.put(`${API_ENDPOINTS.TEACHER_LIVE}/${session.id}`, body);
      else await api.post(API_ENDPOINTS.TEACHER_LIVE, { ...body, startNow: f.when === 'now' });
      toast(session ? 'Session saved' : f.when === 'now' ? 'Session is live: students were notified' : 'Session scheduled');
      announceChange('live');
      onClose();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDialog open={open} onClose={onClose} icon={Video} title={session ? 'Edit live session' : 'New live session'} sub="Students join through their portal, so entry is recorded automatically" size="wide" submitLabel={session ? 'Save' : f.when === 'now' ? 'Go live' : 'Schedule'} busy={busy} error={error} onSubmit={submit}>
      <div className="lv-grid">
        {!session && (
          <ChoiceRow title="When" value={f.when} onChange={when => set({ when })} options={[{ value: 'now', label: 'Start now' }, { value: 'later', label: 'Schedule for later' }]} />
        )}
        <Fld label="From my timetable (optional)" className="lv-wide">
          <select className="inp" value={f.slotKey} onChange={e => pickSlot(e.target.value)} disabled={schedules.loading && !schedules.data}>
            <option value="">Not linked to a timetable slot</option>
            {slots.map(s => <option key={s.key} value={s.key}>{s.day} {shortTime(s.startTime)} · {s.topic || s.type} ({s.scheduleTitle})</option>)}
          </select>
        </Fld>
        {f.slotKey && (
          <label className="cb lv-wide"><input type="checkbox" checked={f.onlyAssigned} onChange={e => set({ onlyAssigned: e.target.checked })} /><span /> Only students assigned to this schedule</label>
        )}
        <Fld label="Title"><input className="inp" value={f.title} maxLength={140} onChange={e => set({ title: e.target.value })} placeholder="e.g. Databases: revision class" /></Fld>
        <Fld label="Topic"><input className="inp" value={f.topic} maxLength={200} onChange={e => set({ topic: e.target.value })} placeholder="What the class covers" /></Fld>
        <ChoiceRow title="Type" value={f.type} onChange={type => set({ type })} options={TYPES} />
        {groups.length > 0 && (
          <div className="hwq lv-wide">
            <small>Who is this class for? (none selected = everyone)</small>
            <GroupChoice value={f.groups} onChange={g => set({ groups: g })} groups={groups} />
          </div>
        )}
        <div className="lv-wide">
          <ChoiceRow title="How the class runs" value={f.delivery} onChange={delivery => set({ delivery, ...(delivery === 'embedded' && f.linkMode === 'preset' ? { linkMode: 'auto' } : {}) })} options={DELIVERY} />
          {f.delivery === 'embedded' && (
            <p className="sub lv-link">The class opens inside the website on a Jitsi room. Students must stay in full screen: leaving the tab, the window or full screen is recorded as a foul and covers the class until they return. You see who is focused live, and a report afterwards.</p>
          )}
          <ChoiceRow title="Meeting link" value={f.linkMode} onChange={linkMode => set({ linkMode })} options={f.delivery === 'embedded' ? LINK_MODES.filter(m => m.value !== 'preset') : LINK_MODES} />
          {f.linkMode === 'manual' && (
            <Fld label="Link"><input className="inp" type="url" inputMode="url" value={f.meetingUrl} onChange={e => set({ meetingUrl: e.target.value })} placeholder={f.delivery === 'embedded' ? 'https://meet.jit.si/your-room' : 'https://zoom.us/j/… or https://meet.google.com/…'} /></Fld>
          )}
          {f.linkMode === 'preset' && (
            presetUrl
              ? <p className="sub lv-link">Students will join: <a href={presetUrl} target="_blank" rel="noreferrer">{presetUrl}</a></p>
              : <p className="fld-err">No saved link yet. Add one in Students › Groups, then it is filled in for every class.</p>
          )}
          {f.linkMode === 'auto' && <p className="sub lv-link">{f.delivery === 'embedded' ? 'A fresh private room is made when you save. Open it from the Live tab: you join as the teacher.' : 'A fresh private room is made when you save. Open it yourself first so you are the host.'}</p>}
        </div>
        {f.when === 'later' && (
          <>
            <Fld label="Starts"><input className="inp" type="datetime-local" value={f.startsAt} onChange={e => set({ startsAt: e.target.value })} /></Fld>
            <Fld label="Length (minutes)"><input className="inp" type="number" min="10" max="480" step="5" value={f.durationMin} onChange={e => set({ durationMin: e.target.value })} /></Fld>
          </>
        )}
        <Fld label="Lesson content shown to students (optional)" className="lv-wide"><textarea className="inp" rows={3} maxLength={2000} value={f.notes} onChange={e => set({ notes: e.target.value })} placeholder="Agenda, what to bring, which notes to open first…" /></Fld>
      </div>
    </FormDialog>
  );
}

/** Who entered the session, and when; students who haven't are listed below. */
export function AttendanceModal({ open, onClose, session }) {
  const url = open && session ? `${API_ENDPOINTS.TEACHER_LIVE}/${session.id}/attendance` : null;
  const att = useApi(url, b => b.data);
  const inSite = session?.delivery === 'embedded';
  const foc = useApi(open && session && inSite ? `${API_ENDPOINTS.TEACHER_LIVE}/${session.id}/focus` : null, b => b.data);
  // Refresh while the class is running so the teacher sees people arrive.
  useEffect(() => {
    if (!open || session?.status !== 'live') return undefined;
    const t = setInterval(() => { att.reload(); if (inSite) foc.reload(); }, 15000);
    return () => clearInterval(t);
  }, [open, session?.status, inSite]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = att.data;
  const joined = (d?.students || []).filter(s => s.joined);
  const missing = (d?.students || []).filter(s => !s.joined);
  return (
    <Dialog open={open} onClose={onClose} labelledBy="att-title">
      <DialogHeader id="att-title" icon={ClipboardCheck} title="Attendance" sub={session ? `${session.title} · ${fmtDateTime(session.startedAt || session.startsAt)}` : ''} onClose={onClose} />
      <div className="mbody">
        {att.loading && !d && <Loading label="Loading attendance…" />}
        {att.error && <ErrorNote error={att.error} onRetry={att.reload} />}
        {d && (
          <>
            <p className="lv-sum"><b>{d.joined}</b> of {d.total} students entered{session?.status === 'live' ? ' · updating live' : ''}</p>
            {d.total === 0 && <Empty icon={ClipboardCheck}>No students to track yet.</Empty>}
            <ul className="lv-att">
              {joined.map(s => (
                <li key={s.id}><span className="lv-ok"><Ic as={Check} /></span><div><b>{s.name}</b><small>Entered {fmtDateTime(s.firstJoinedAt)}{s.joins > 1 ? ` · rejoined ${s.joins - 1}×` : ''}</small></div></li>
              ))}
              {missing.map(s => (
                <li className="no" key={s.id}><span className="lv-no"><Ic as={X} /></span><div><b>{s.name}</b><small>Did not enter</small></div></li>
              ))}
            </ul>
          </>
        )}
        {inSite && (
          <>
            <h4 className="lv-h" style={{ marginTop: 18 }}>Class focus{foc.data ? ` · ${foc.data.totalFouls} foul${foc.data.totalFouls === 1 ? '' : 's'}, ${fmtAway((foc.data.students || []).reduce((n, x) => n + x.awayMs, 0))} away in total` : ''}</h4>
            {foc.loading && !foc.data && <Loading label="Loading activity…" />}
            {foc.data && <FocusList students={foc.data.students} empty="No activity recorded." />}
          </>
        )}
        <div className="mfoot"><button type="button" className="btn o" onClick={onClose}>Close</button></div>
      </div>
    </Dialog>
  );
}
