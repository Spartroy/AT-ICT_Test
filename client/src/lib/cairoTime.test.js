import { addDays, cairoToUtc, countdown, dateKey, fmtKey, timeKey, weekDays, weekStartKey } from './cairoTime';

describe('cairoTime', () => {
  it('converts Cairo time to UTC (winter +2, summer +3) and back', () => {
    expect(cairoToUtc('2026-11-29', '20:30').toISOString()).toBe('2026-11-29T18:30:00.000Z');
    expect(cairoToUtc('2026-07-01', '20:30').toISOString()).toBe('2026-07-01T17:30:00.000Z');
    expect(dateKey(cairoToUtc('2026-07-01', '00:30'))).toBe('2026-07-01');
    expect(timeKey(cairoToUtc('2026-11-29', '20:30'))).toBe('20:30');
  });
  it('builds the Sunday to Saturday week with Friday and Saturday as weekend', () => {
    const w = weekDays(cairoToUtc('2026-12-02', '12:00'));
    expect(w[0].key).toBe('2026-11-29');
    expect(w[6].key).toBe('2026-12-05');
    expect(w.map(d => d.weekend)).toEqual([false, false, false, false, false, true, true]);
    expect(weekStartKey(new Date('2026-12-05T22:30:00Z'))).toBe('2026-12-06'); // late Saturday in UTC is Sunday in Cairo
  });
  it('adds days across month ends and labels a day', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(fmtKey('2026-11-29')).toBe('Sun 29 Nov');
  });
  it('counts down and reports overdue posts', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    expect(countdown('2026-12-01T13:20:00Z', now)).toEqual({ overdue: false, text: 'in 3 h 20 min' });
    expect(countdown('2026-12-03T14:00:00Z', now)).toEqual({ overdue: false, text: 'in 2 d 4 h' });
    expect(countdown('2026-12-01T10:08:00Z', now).text).toBe('in 8 min');
    expect(countdown('2026-12-01T05:00:00Z', now)).toEqual({ overdue: true, text: 'overdue by 5 h 0 min' });
  });
});
