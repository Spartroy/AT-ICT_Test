// CSV and .ics builders for the posting calendar (pure functions). Times are Africa/Cairo in the CSV and UTC in the .ics (phones convert).
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** One CSV cell. Cells that start like a formula get a leading apostrophe so a spreadsheet will not run them. */
const cell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function buildCsv(rows) {
  const head = ['Post', 'Week', 'Date (Cairo)', 'Day', 'Time (Cairo)', 'Format', 'ID', 'Title', 'Audience', 'Caption', 'Hashtags'];
  const lines = rows.map(r => [r.n, r.week, r.date, DAYS[r.weekday], r.time, r.format, r.id, r.title, r.audience, r.caption, r.hashtags].map(cell).join(','));
  return `\uFEFF${[head.join(','), ...lines].join('\r\n')}\r\n`; // BOM so Excel reads the Arabic correctly
}

const icsText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsStamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Folds a content line at 75 characters as RFC 5545 asks (continuation lines start with a space). */
function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ` ${rest.slice(74)}`; }
  out.push(rest);
  return out.join('\r\n');
}

function buildIcs(rows, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AT-ICT//Content Scheduler//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:AT-ICT content', 'X-WR-TIMEZONE:Africa/Cairo'];
  rows.forEach((r) => {
    const end = new Date(new Date(r.scheduledFor).getTime() + 30 * 60 * 1000);
    lines.push(
      'BEGIN:VEVENT',
      `UID:at-ict-post-${r.n}@at-ict`,
      `DTSTAMP:${icsStamp(now)}`,
      `DTSTART:${icsStamp(r.scheduledFor)}`,
      `DTEND:${icsStamp(end)}`,
      `SUMMARY:${icsText(`[${r.format}] ${r.title}`)}`,
      `DESCRIPTION:${icsText(`${r.caption}\n\n${r.hashtags}`.trim())}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Time to post', 'TRIGGER:-PT15M', 'END:VALARM',
      'END:VEVENT'
    );
  });
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

module.exports = { buildCsv, buildIcs };
