// Daily 18:00 Cairo reminder for the Content Scheduler: one notification per post due in the next 24 hours.
// Off until the teacher switches it on in the Content page. Runs from the notification tick (every 5 minutes); the
// dedupeKey (post number + Cairo date) makes it one message per post per day however often the tick runs.
const SchedulerPost = require('../models/scheduler/SchedulerPost');
const SchedulerItem = require('../models/scheduler/SchedulerItem');
const SchedulerNote = require('../models/scheduler/SchedulerNote');
const { notify, teacherIds } = require('./notifications');
const { cairoParts, dateKey, timeKey } = require('../utils/cairoTime');

const HOUR = 3600 * 1000;
const REMIND_AT_HOUR = 18;

async function runSchedulerReminders(now = new Date()) {
  const settings = await SchedulerNote.findOne({ key: 'settings:reminders' });
  if (!settings || !settings.enabled) return 0;
  const p = cairoParts(now);
  if (p.hour < REMIND_AT_HOUR || p.hour >= REMIND_AT_HOUR + 3) return 0; // only within 3 hours after 18:00 Cairo

  const due = await SchedulerPost.find({ status: 'planned', scheduledFor: { $gt: now, $lte: new Date(now.getTime() + 24 * HOUR) } }).sort({ scheduledFor: 1 });
  if (!due.length) return 0;
  const items = await SchedulerItem.find({ $or: due.filter(d => d.itemId).map(d => ({ itemType: d.itemType, itemId: d.itemId })) }).select('itemType itemId title');
  const titleOf = (post) => {
    const i = items.find(x => x.itemType === post.itemType && x.itemId === post.itemId);
    return i ? i.title : (post.placeholder && post.placeholder.title) || 'Post';
  };

  const teachers = await teacherIds();
  let sent = 0;
  for (const post of due) {
    const when = dateKey(post.scheduledFor) === dateKey(now) ? 'Today' : 'Tomorrow';
    sent += await notify(teachers, {
      type: 't_scheduler',
      title: `Post due: ${post.format}`,
      body: `${titleOf(post)} · ${when} ${timeKey(post.scheduledFor)}`,
      url: '/teacher-dashboard/content?tab=calendar',
      dedupeKey: `scheduler:${post.n}:${dateKey(now)}`
    });
  }
  return sent;
}

module.exports = { runSchedulerReminders };
