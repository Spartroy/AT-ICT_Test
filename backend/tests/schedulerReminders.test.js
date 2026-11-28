jest.mock('../services/notifications', () => ({ notify: jest.fn().mockResolvedValue(1), teacherIds: jest.fn().mockResolvedValue(['t1']) }));
const SchedulerNote = require('../models/scheduler/SchedulerNote');
const SchedulerPost = require('../models/scheduler/SchedulerPost');
const SchedulerItem = require('../models/scheduler/SchedulerItem');
const { notify } = require('../services/notifications');
const { runSchedulerReminders } = require('../services/schedulerReminders');

const chain = (rows) => ({ sort: () => Promise.resolve(rows), select: () => Promise.resolve(rows) });
const post = (n, iso) => ({ n, format: 'Reel', status: 'planned', scheduledFor: new Date(iso), itemType: 'Reel', itemId: 'N9' });

beforeEach(() => {
  notify.mockClear();
  jest.spyOn(SchedulerNote, 'findOne').mockResolvedValue({ enabled: true });
  jest.spyOn(SchedulerPost, 'find').mockReturnValue(chain([post(7, '2026-12-03T18:30:00Z'), post(8, '2026-12-04T10:00:00Z')]));
  jest.spyOn(SchedulerItem, 'find').mockReturnValue(chain([{ itemType: 'Reel', itemId: 'N9', title: 'Missed the start' }]));
});
afterEach(() => jest.restoreAllMocks());

describe('runSchedulerReminders', () => {
  it('stays off until the teacher turns it on', async () => {
    SchedulerNote.findOne.mockResolvedValue({ enabled: false });
    expect(await runSchedulerReminders(new Date('2026-12-02T16:10:00Z'))).toBe(0); // 18:10 Cairo
    expect(notify).not.toHaveBeenCalled();
  });
  it('waits for 18:00 Cairo and stops after 21:00', async () => {
    expect(await runSchedulerReminders(new Date('2026-12-02T15:50:00Z'))).toBe(0); // 17:50 Cairo
    expect(await runSchedulerReminders(new Date('2026-12-02T19:30:00Z'))).toBe(0); // 21:30 Cairo
    expect(notify).not.toHaveBeenCalled();
  });
  it('sends one notification per due post with a per-post, per-Cairo-day dedupe key', async () => {
    await runSchedulerReminders(new Date('2026-12-02T16:10:00Z')); // 18:10 Cairo on 2 Dec
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls[0][1]).toMatchObject({ type: 't_scheduler', dedupeKey: 'scheduler:7:2026-12-02', body: 'Missed the start · Tomorrow 20:30' });
    expect(notify.mock.calls[1][1].dedupeKey).toBe('scheduler:8:2026-12-02');
  });
});
