// The practical guidance as students browse it: programs, then guides and tasks, one page each.

export const PROGRAMS = { word: 'Word', powerpoint: 'PowerPoint', access: 'Access', excel: 'Excel', sharepoint: 'SharePoint' };

/** Students with a Gulf phone number know SharePoint as Web Expression. */
export const programName = (ch, gulf) => (gulf && ch.key === 'sharepoint' ? 'Web Expression' : PROGRAMS[ch.key] || ch.title);

const rename = (text) => text.replace(/sharepoint(\s+designer)?/gi, m => (m.startsWith('SHAREPOINT') ? 'WEB EXPRESSION' : 'Web Expression'));

/** The same document with every mention of SharePoint renamed. Ids and keys are left alone. */
export function forGulf(value, field) {
  if (typeof value === 'string') return field === 'id' || field === 'key' ? value : rename(value);
  if (Array.isArray(value)) return value.map(v => forGulf(v, field));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, forGulf(v, k)]));
  return value;
}

/** "p-word-cg1" → "word-cg1" */
export const guideId = (sec) => String(sec.id).replace(/^p-/, '');
export const isTask = (sec) => /-ht\d+$/.test(sec.id) || /task/i.test(sec.title || '');
/** Only the catalogue's guides and tasks can be timed and handed in (not a section the teacher added). */
export const isTimed = (sec) => /^p-(word|powerpoint|access|excel|sharepoint)-(cg|ht)\d{1,2}$/.test(sec.id);

/** Every guide and task of every program in reading order: a program's guides first, then its tasks. */
export const flatten = (chapters) => chapters.flatMap((ch, ci) => [...ch.secs.filter(s => !isTask(s)), ...ch.secs.filter(isTask)]
  .map(sec => ({ ch, ci, sec, si: ch.secs.indexOf(sec), task: isTask(sec) })));

export function fmtClock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const pad = (n) => String(n).padStart(2, '0');
  return `${h ? `${h}:` : ''}${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
