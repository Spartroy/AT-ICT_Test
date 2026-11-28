import { addDays, dateKey, weekStartKey } from '../../../lib/cairoTime';

export const API = '/api/scheduler';
export const TABS = ['calendar', 'list', 'library', 'production', 'playbook'];

/** Format colours: Reel purple, Carousel red, Single green, Proof gold (Motion graphics count as reels). */
export const FORMATS = {
  Reel: { label: 'Reel', color: '#7C3AED' },
  Carousel: { label: 'Carousel', color: '#C8103E' },
  Single: { label: 'Single', color: '#0B7F58' },
  Proof: { label: 'Proof', color: '#E9B44C' },
  Motion: { label: 'Motion graphic', color: '#7C3AED' }
};
export const formatOf = (post) => FORMATS[post.itemType === 'Motion' ? 'Motion' : post.format] || FORMATS.Single;
export const itemKey = (type, id) => `${type}:${id}`;
export const PROOF_TEXT = 'Waiting for student message and name permission';

/** The next post still to publish: the earliest planned one (may be overdue). Mirrors the server rule so the UI can update instantly. */
export const upNext = (posts) => posts.filter(p => p.status === 'planned').sort((a, b) => new Date(a.scheduledFor) - new Date(b.scheduledFor))[0] || null;

/** Week list for the calendar: Sunday keys from the earliest post's week to the latest. */
export function weeksOf(posts) {
  if (!posts.length) return [];
  const keys = posts.map(p => weekStartKey(p.scheduledFor)).sort();
  const out = [];
  for (let k = keys[0]; k <= keys[keys.length - 1]; k = addDays(k, 7)) out.push(k);
  return out;
}

/** { 'yyyy-mm-dd': [posts sorted by time] } in Cairo days. */
export function byDay(posts) {
  const map = {};
  [...posts].sort((a, b) => new Date(a.scheduledFor) - new Date(b.scheduledFor)).forEach((p) => { const k = dateKey(p.scheduledFor); if (!map[k]) map[k] = []; map[k].push(p); });
  return map;
}

/** Other posts within `hours` of `date` (skipped ones ignored). Used to warn before saving. */
export const nearby = (posts, n, date, hours = 3) => posts.filter(p => p.n !== n && p.status !== 'skipped' && Math.abs(new Date(p.scheduledFor) - new Date(date)) < hours * 3600 * 1000);

export const TYPE_FILTERS = [
  { id: 'all', label: 'Everything' }, { id: 'Carousel', label: 'Carousels' }, { id: 'Single', label: 'Singles' }, { id: 'Reel', label: 'Reels' }, { id: 'Motion', label: 'Motion graphics' }
];
export const STATUS_FILTERS = [{ id: 'all', label: 'All' }, { id: 'scheduled', label: 'Scheduled' }, { id: 'bank', label: 'Not scheduled yet' }];

/** Library filter: type, scheduled/bank, and a search over id, title and caption. */
export function filterLibrary(items, { type = 'all', status = 'all', q = '' }) {
  const needle = q.trim().toLowerCase();
  return items.filter(i => (type === 'all' || i.itemType === type)
    && (status === 'all' || (status === 'scheduled') === !!i.scheduled)
    && (!needle || `${i.itemId} ${i.title} ${i.caption}`.toLowerCase().includes(needle)));
}
export const typeCount = (items, type) => items.filter(i => type === 'all' || i.itemType === type).length;

/** Parse the ?tab= / filters, falling back to safe defaults for anything unknown. */
export const readTab = (value) => (TABS.includes(value) ? value : 'calendar');
