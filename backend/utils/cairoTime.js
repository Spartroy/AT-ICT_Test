// Africa/Cairo date helpers. Timestamps are stored as UTC; everything shown or compared by day is Cairo time.
// Egypt's weekend is Friday and Saturday; the week starts on Sunday. Offsets come from Intl, so DST is handled.
const TZ = 'Africa/Cairo';

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
});

/** Cairo wall-clock parts of an instant. weekday: 0 = Sunday. */
function cairoParts(date) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(date)).filter(x => x.type !== 'literal').map(x => [x.type, Number(x.value)]));
  const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  return { year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second, weekday };
}

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (date) => { const p = cairoParts(date); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; };
const timeKey = (date) => { const p = cairoParts(date); return `${pad(p.hour)}:${pad(p.minute)}`; };

/** Cairo wall-clock (y-m-d h:m) to a UTC Date. Tries both possible offsets so the answer survives DST changes. */
function cairoToUtc(dateStr, timeStr = '00:00') {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, min] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  for (const offsetH of [2, 3, 1]) {
    const candidate = new Date(guess - offsetH * 3600 * 1000);
    if (dateKey(candidate) === dateStr && timeKey(candidate) === `${pad(h)}:${pad(min)}`) return candidate;
  }
  return new Date(guess - 2 * 3600 * 1000);
}

const isWeekend = (weekday) => weekday === 5 || weekday === 6;
const isWeekendDate = (date) => isWeekend(cairoParts(date).weekday);

/** The 7 Cairo calendar days (Sunday to Saturday) of the week that contains `date`: [{ key, weekday, weekend }]. */
function weekDays(date) {
  const p = cairoParts(date);
  const start = Date.UTC(p.year, p.month - 1, p.day) - p.weekday * 86400000;
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start + i * 86400000);
    return { key: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, weekday: i, weekend: isWeekend(i) };
  });
}

module.exports = { TZ, cairoParts, dateKey, timeKey, cairoToUtc, isWeekend, isWeekendDate, weekDays };
