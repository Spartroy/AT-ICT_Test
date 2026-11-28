import { byDay, filterLibrary, nearby, readTab, typeCount, upNext, weeksOf } from './contentLogic';
import { cairoToUtc } from '../../../lib/cairoTime';

const at = (d, t) => cairoToUtc(d, t).toISOString();
const posts = [
  { n: 1, status: 'posted', scheduledFor: at('2026-11-29', '20:30') },
  { n: 2, status: 'planned', scheduledFor: at('2026-12-02', '20:30') },
  { n: 3, status: 'planned', scheduledFor: at('2026-12-01', '14:00') },
  { n: 4, status: 'planned', scheduledFor: at('2027-01-02', '12:00') }
];

describe('content logic', () => {
  it('picks the earliest unposted post, so posting one moves it on instantly', () => {
    expect(upNext(posts).n).toBe(3);
    expect(upNext(posts.map(p => (p.n === 3 ? { ...p, status: 'posted' } : p))).n).toBe(2);
    expect(upNext(posts.map(p => ({ ...p, status: 'posted' })))).toBeNull();
  });
  it('lists Sunday-start weeks from the first post to the last', () => {
    expect(weeksOf(posts)).toEqual(['2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27']);
    expect(weeksOf([])).toEqual([]);
  });
  it('groups by Cairo day in time order', () => {
    const extra = [...posts, { n: 5, status: 'planned', scheduledFor: at('2026-12-02', '08:00') }];
    expect(byDay(extra)['2026-12-02'].map(p => p.n)).toEqual([5, 2]);
  });
  it('finds posts within 3 hours', () => {
    expect(nearby(posts, 9, at('2026-12-02', '22:00')).map(p => p.n)).toEqual([2]);
    expect(nearby(posts, 2, at('2026-12-02', '22:00'))).toEqual([]);
  });
  it('filters the library by type, scheduled/bank and search', () => {
    const items = [
      { itemType: 'Carousel', itemId: 'R1', title: 'Bad at ICT', caption: 'marks', scheduled: { n: 1 } },
      { itemType: 'Single', itemId: 'B01', title: 'Meet your tutor', caption: 'hello', scheduled: null },
      { itemType: 'Motion', itemId: 'MG1', title: 'RAM', caption: 'desk', scheduled: null }
    ];
    expect(filterLibrary(items, { type: 'Single' }).map(i => i.itemId)).toEqual(['B01']);
    expect(filterLibrary(items, { status: 'bank' }).map(i => i.itemId)).toEqual(['B01', 'MG1']);
    expect(filterLibrary(items, { status: 'scheduled' }).map(i => i.itemId)).toEqual(['R1']);
    expect(filterLibrary(items, { q: ' DESK ' }).map(i => i.itemId)).toEqual(['MG1']);
    expect(filterLibrary(items, { q: 'r1' }).map(i => i.itemId)).toEqual(['R1']);
    expect(typeCount(items, 'all')).toBe(3);
    expect(typeCount(items, 'Motion')).toBe(1);
  });
  it('ignores an unknown tab in the URL', () => {
    expect(readTab('library')).toBe('library');
    expect(readTab('nope')).toBe('calendar');
    expect(readTab(null)).toBe('calendar');
  });
});
