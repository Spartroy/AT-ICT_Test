/**
 * Rules for the in-site live class: which things a student's browser may report, what counts as a foul,
 * and how a student's heartbeat turns into a status the teacher sees. Pure functions, no database.
 */

// A foul = the student left the class screen. Info = something that happened inside the meeting.
const FOULS = ['tab_hidden', 'window_blur', 'fullscreen_exit', 'duplicate_tab'];
const INFO = ['entered', 'returned', 'left_room', 'camera_on', 'camera_off', 'mic_on', 'mic_off', 'screen_share_on', 'screen_share_off', 'hand_raised', 'hand_lowered'];
const TYPES = [...FOULS, ...INFO];

const MAX_BATCH = 30; // events per request
const MAX_PER_STUDENT = 400; // events kept per student per class (stops a broken client flooding the database)
const MAX_DURATION_MS = 4 * 60 * 60 * 1000;
const ONLINE_MS = 25 * 1000; // a heartbeat newer than this = still in the room
const SKEW_PAST_MS = 10 * 60 * 1000; // a student's clock may be this far behind before we use ours

const isFoul = (type) => FOULS.includes(type);

/** Keeps only known event types, with sane times and durations. */
function cleanEvents(raw, now = Date.now()) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const e of raw.slice(0, MAX_BATCH)) {
    if (!e || !TYPES.includes(e.type)) continue;
    let at = Number(new Date(e.at));
    if (!Number.isFinite(at) || at > now + 60 * 1000 || at < now - SKEW_PAST_MS) at = now;
    const durationMs = Math.min(MAX_DURATION_MS, Math.max(0, Math.round(Number(e.durationMs) || 0)));
    out.push({ type: e.type, at: new Date(at), durationMs, detail: String(e.detail || '').slice(0, 80) });
  }
  return out;
}

/**
 * What the teacher sees for one student right now.
 *   offline: no recent heartbeat · duplicate: a second tab/device was refused · away: tab hidden or window not focused
 *   windowed: in the class but not full screen · focused: all good
 */
function statusOf(presence, now = Date.now()) {
  if (!presence || !presence.lastSeen) return 'offline';
  if (now - new Date(presence.lastSeen).getTime() > ONLINE_MS) return 'offline';
  if (!presence.inRoom) return 'lobby';
  if (presence.hidden || presence.focused === false) return 'away';
  if (presence.fullscreen === false) return 'windowed';
  return 'focused';
}

/** Totals for a list of events: fouls and time spent away. */
function summarise(events) {
  let fouls = 0;
  let awayMs = 0;
  for (const e of events) {
    if (isFoul(e.type)) fouls += 1;
    if (e.type === 'returned') awayMs += e.durationMs || 0;
  }
  return { fouls, awayMs };
}

module.exports = { FOULS, INFO, TYPES, MAX_BATCH, MAX_PER_STUDENT, ONLINE_MS, isFoul, cleanEvents, statusOf, summarise };
