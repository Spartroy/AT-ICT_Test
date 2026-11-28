const rules = require('../services/schedulerRules');
const c = require('../utils/cairoTime');
const { buildCsv, buildIcs } = require('../services/schedulerExport');
const { verifySignature, sign } = require('../utils/schedulerStorage');

describe('Cairo time', () => {
  it('converts Cairo wall time to UTC with the winter offset (+2)', () => {
    expect(c.cairoToUtc('2026-11-29', '20:30').toISOString()).toBe('2026-11-29T18:30:00.000Z');
  });
  it('uses the summer offset (+3) when Egypt is on DST, and the same day never shifts', () => {
    expect(c.cairoToUtc('2026-07-01', '20:30').toISOString()).toBe('2026-07-01T17:30:00.000Z');
    expect(c.dateKey(c.cairoToUtc('2026-07-01', '00:30'))).toBe('2026-07-01');
    expect(c.timeKey(c.cairoToUtc('2026-07-01', '00:30'))).toBe('00:30');
  });
  it('puts a late-evening UTC instant on the next Cairo day', () => {
    expect(c.dateKey(new Date('2026-12-05T22:30:00Z'))).toBe('2026-12-06');
  });
  it('lists Sunday to Saturday with Friday and Saturday as the weekend', () => {
    const w = c.weekDays(c.cairoToUtc('2026-12-02', '12:00')); // a Wednesday
    expect(w.map(d => d.key)).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(w.map(d => d.weekend)).toEqual([false, false, false, false, false, true, true]);
    expect(c.cairoParts(c.cairoToUtc('2026-11-29', '10:00')).weekday).toBe(0); // 29 Nov 2026 is a Sunday
    expect(c.isWeekendDate(c.cairoToUtc('2026-12-04', '12:00'))).toBe(true);
    expect(c.isWeekendDate(c.cairoToUtc('2026-12-03', '12:00'))).toBe(false);
  });
});

describe('status transitions', () => {
  it('allows planned to posted or skipped, and undo back to planned only', () => {
    expect(rules.canTransition('planned', 'posted')).toBe(true);
    expect(rules.canTransition('planned', 'skipped')).toBe(true);
    expect(rules.canTransition('posted', 'planned')).toBe(true);
    expect(rules.canTransition('skipped', 'planned')).toBe(true);
    expect(rules.canTransition('posted', 'skipped')).toBe(false);
    expect(rules.canTransition('skipped', 'posted')).toBe(false);
    expect(rules.canTransition('planned', 'planned')).toBe(true);
  });
});

describe('swap rule', () => {
  const reel = { n: 1, format: 'Reel' };
  it('keeps the format: reels take Reel or Motion, others only their own type, proof none', () => {
    expect(rules.validateSwap(reel, { itemType: 'Motion' })).toBeNull();
    expect(rules.validateSwap(reel, { itemType: 'Reel' })).toBeNull();
    expect(rules.validateSwap(reel, { itemType: 'Single', itemId: 'B01' })).toMatch(/needs a Reel or Motion/);
    expect(rules.validateSwap({ n: 2, format: 'Carousel' }, { itemType: 'Single' })).toMatch(/Carousel/);
    expect(rules.validateSwap({ n: 3, format: 'Proof' }, { itemType: 'Single' })).toMatch(/Proof/);
  });
  it('refuses an item that sits in another post, and a missing item', () => {
    expect(rules.validateSwap(reel, { itemType: 'Reel', itemId: 'V1' }, { n: 9 })).toMatch(/already scheduled in post 9/);
    expect(rules.validateSwap(reel, { itemType: 'Reel', itemId: 'V1' }, { n: 1 })).toBeNull();
    expect(rules.validateSwap(reel, null)).toMatch(/does not exist/);
  });
});

describe('reschedule, conflicts and up next', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  it('rejects the past unless the post is already posted', () => {
    expect(rules.validateReschedule({ status: 'planned' }, '2026-11-30T10:00:00Z', now)).toMatch(/past/);
    expect(rules.validateReschedule({ status: 'posted' }, '2026-11-30T10:00:00Z', now)).toBeNull();
    expect(rules.validateReschedule({ status: 'planned' }, 'nope', now)).toMatch(/not valid/);
  });
  it('finds other posts within 3 hours, ignoring skipped ones and itself', () => {
    const posts = [
      { n: 1, status: 'planned', scheduledFor: '2026-12-02T18:00:00Z' },
      { n: 2, status: 'planned', scheduledFor: '2026-12-02T20:59:00Z' },
      { n: 3, status: 'planned', scheduledFor: '2026-12-02T21:00:00Z' },
      { n: 4, status: 'skipped', scheduledFor: '2026-12-02T18:30:00Z' }
    ];
    expect(rules.findConflicts(posts, 9, '2026-12-02T18:00:00Z').map(p => p.n)).toEqual([1, 2]);
    expect(rules.findConflicts(posts, 1, '2026-12-02T18:00:00Z').map(p => p.n)).toEqual([2]);
  });
  it('picks the earliest planned post as up next, even when overdue', () => {
    const posts = [
      { n: 3, status: 'planned', scheduledFor: '2026-12-03T10:00:00Z' },
      { n: 1, status: 'posted', scheduledFor: '2026-11-29T10:00:00Z' },
      { n: 2, status: 'planned', scheduledFor: '2026-11-30T10:00:00Z' }
    ];
    expect(rules.upNext(posts).n).toBe(2);
    expect(rules.upNext(posts.map(p => ({ ...p, status: 'posted' })))).toBeNull();
  });
  it('flags unresolved warnings on posts due in the next 48 hours only', () => {
    const item = { warning: 'Hidden in PPTX' };
    const soon = { status: 'planned', scheduledFor: '2026-12-02T10:00:00Z' };
    expect(rules.warnsSoon(soon, item, now)).toBe(true);
    expect(rules.warnsSoon({ ...soon, scheduledFor: '2026-12-05T10:00:00Z' }, item, now)).toBe(false);
    expect(rules.warnsSoon(soon, { warning: 'x', warningResolved: { at: new Date() } }, now)).toBe(false);
    expect(rules.warnsSoon({ ...soon, status: 'posted' }, item, now)).toBe(false);
    expect(rules.warnsSoon(soon, { warning: '' }, now)).toBe(false);
  });
});

describe('exports and signed links', () => {
  const row = { n: 1, week: 1, date: '2026-11-29', time: '20:30', scheduledFor: new Date('2026-11-29T18:30:00Z'), weekday: 0, format: 'Reel', id: 'MG1', title: 'RAM, "desk"', audience: 'Students', caption: '=SUM(1)\nline two', hashtags: '#a' };
  it('quotes CSV cells and defuses spreadsheet formulas', () => {
    const csv = buildCsv([row]);
    expect(csv).toContain('"RAM, ""desk"""');
    expect(csv).toContain("\"'=SUM(1)\nline two\"");
  });
  it('writes an .ics event in UTC with a 15-minute alarm and escaped text', () => {
    const ics = buildIcs([row], new Date('2026-11-01T00:00:00Z'));
    expect(ics).toContain('DTSTART:20261129T183000Z');
    expect(ics).toContain('TRIGGER:-PT15M');
    expect(ics).toContain('\\n');
  });
  it('verifies only unexpired, untampered signatures for the same file', () => {
    const { exp, sig } = sign('abc', 60);
    expect(verifySignature('abc', exp, sig)).toBe(true);
    expect(verifySignature('abd', exp, sig)).toBe(false);
    expect(verifySignature('abc', exp, `${sig.slice(0, -1)}0`)).toBe(false);
    expect(verifySignature('abc', exp, sig, (exp + 1) * 1000)).toBe(false);
  });
});
