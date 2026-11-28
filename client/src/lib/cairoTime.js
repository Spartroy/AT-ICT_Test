// Africa/Cairo date helpers for the Content Scheduler (same algorithm as backend/utils/cairoTime.js).
// Timestamps are UTC instants; everything shown, grouped by day or typed in a form is Cairo time.
// Egypt's weekend is Friday and Saturday; the week starts on Sunday. Offsets come from Intl, so DST is handled.
export const TZ = 'Africa/Cairo';

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
});
const pad = (n) => String(n).padStart(2, '0');

/** Cairo wall-clock parts of an instant. weekday: 0 = Sunday. */
export function cairoParts(date) {
  const p = Object.fromEntries(parts.formatToParts(new Date(date)).filter(x => x.type !== 'literal').map(x => [x.type, Number(x.value)]));
  return { ...p, weekday: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() };
}
export const dateKey = (date) => { const p = cairoParts(date); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; };
export const timeKey = (date) => { const p = cairoParts(date); return `${pad(p.hour)}:${pad(p.minute)}`; };

/** Cairo wall-clock to a UTC Date (tries each possible offset so DST changes cannot shift the day). */
export function cairoToUtc(dateStr, timeStr = '00:00') {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, min] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  for (const offset of [2, 3, 1]) {
    const c = new Date(guess - offset * 3600 * 1000);
    if (dateKey(c) === dateStr && timeKey(c) === `${pad(h)}:${pad(min)}`) return c;
  }
  return new Date(guess - 2 * 3600 * 1000);
}

export const isWeekend = (weekday) => weekday === 5 || weekday === 6;

/** The 7 Cairo days (Sunday to Saturday) of the week containing `date`, as { key, weekday, weekend }. */
export function weekDays(date) {
  const p = cairoParts(date);
  const start = Date.UTC(p.year, p.month - 1, p.day) - p.weekday * 86400000;
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start + i * 86400000);
    return { key: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, weekday: i, weekend: isWeekend(i) };
  });
}

/** Sunday (yyyy-mm-dd, Cairo) starting the week that contains `date`. */
export const weekStartKey = (date) => weekDays(date)[0].key;

/** Adds whole days to a yyyy-mm-dd key. */
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

const fmtDay = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const fmtDayLong = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** "Sun 29 Nov" */
export const fmtCairoDay = (date) => fmtDay.format(new Date(date));
export const fmtCairoDayLong = (date) => fmtDayLong.format(new Date(date));
/** Label for a yyyy-mm-dd key, e.g. "Sun 29 Nov" (noon UTC keeps it on the same day everywhere). */
export const fmtKey = (key) => fmtDay.format(new Date(`${key}T12:00:00Z`));

/** "in 3 h 20 min", "in 2 d 4 h", "in 8 min", or "overdue by 5 h" relative to `now`. */
export function countdown(date, now = new Date()) {
  const ms = new Date(date).getTime() - now.getTime();
  const abs = Math.abs(ms);
  const mins = Math.max(1, Math.round(abs / 60000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  const text = d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
  return ms < 0 ? { overdue: true, text: `overdue by ${text}` } : { overdue: false, text: `in ${text}` };
}
