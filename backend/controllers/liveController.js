const LiveSession = require('../models/LiveSession');
const Schedule = require('../models/Schedule');
const User = require('../models/User');
const { notify, studentIds } = require('../services/notifications');
const groupsSvc = require('../services/groups');
const groupRules = require('../validators/groups');
const { awardEffort } = require('../utils/pointsHelper');
const LiveEvent = require('../models/LiveEvent');
const LivePresence = require('../models/LivePresence');
const jitsi = require('../services/jitsi');
const focus = require('../services/liveFocus');
const crypto = require('crypto');

const EARLY_MS = 15 * 60 * 1000; // students see a class this long before it starts
const STALE_LIVE_MS = 10 * 60 * 60 * 1000; // a class left "live" this long is closed automatically
const TYPES = ['theory', 'practical', 'revision', 'quiz'];

const fail = (res, status, message) => res.status(status).json({ status: 'error', message });
const ok = (res, data, status = 200) => res.status(status).json({ status: 'success', data });

const cleanUrl = (value) => {
  try {
    const u = new URL(String(value || '').trim());
    return ['http:', 'https:'].includes(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
};

/** Closes classes someone forgot to end. */
const closeStale = () => LiveSession.updateMany(
  { status: 'live', startedAt: { $lt: new Date(Date.now() - STALE_LIVE_MS) } },
  { status: 'ended', endedAt: new Date() }
);

/** Ids of the students a class is meant for: hand-picked ones, a group's members, or the whole roster. */
async function audienceIds(session) {
  let picked = session.students?.length ? session.students : null;
  // A class tied to a timetable slot also belongs to the schedule's teaching groups, not only the students named on it.
  if (picked && session.slot?.schedule) {
    const sch = await Schedule.findById(session.slot.schedule).select('groups').lean();
    if (sch?.groups?.length) picked = [...new Set([...picked.map(String), ...(await groupsSvc.membersOf(sch.groups)).map(String)])];
  }
  const grouped = session.groups?.length ? await groupsSvc.membersOf(session.groups) : null;
  if (picked && grouped) {
    const inGroup = new Set(grouped.map(String));
    return picked.filter(id => inGroup.has(String(id)));
  }
  return picked || grouped || studentIds();
}

/** The students a class is meant for (the whole roster when none are picked). */
async function audienceOf(session) {
  const ids = await audienceIds(session);
  return User.find({ _id: { $in: ids }, role: 'student' }).select('firstName lastName studentInfo.studentId').sort({ firstName: 1, lastName: 1 });
}

/** Validates the teacher's form into a plain object; returns { value } or { error }. */
async function readForm(body, existing) {
  const title = String(body.title ?? existing?.title ?? '').trim();
  if (!title) return { error: 'Give the session a title' };
  let groups = existing?.groups || [];
  if ('groups' in body) {
    const g = await groupsSvc.cleanCodes(body.groups);
    if (g.error) return { error: g.error };
    groups = g.codes;
  }

  // The link is typed by hand, taken from the saved (group) link, or made fresh for this class.
  let meetingUrl;
  const mode = ['manual', 'preset', 'auto'].includes(body.linkMode) ? body.linkMode : 'manual';
  const delivery = ['external', 'embedded'].includes(body.delivery) ? body.delivery : existing?.delivery || 'external';
  if (delivery === 'embedded' && mode === 'auto') {
    // In-site classes run on a Jitsi room we make ourselves
    meetingUrl = jitsi.roomUrl(groups.length === 1 ? groups[0] : 'ALL', crypto.randomBytes(5).toString('hex'));
  } else if (mode === 'manual') {
    meetingUrl = cleanUrl(body.meetingUrl ?? existing?.meetingUrl);
    if (!meetingUrl) return { error: 'Paste the meeting link (Zoom, Google Meet…) starting with https://' };
  } else {
    const link = groupRules.resolveLiveLink({ mode, groupCodes: groups, config: await groupsSvc.getConfig() });
    if (link.error) return { error: link.error };
    meetingUrl = link.url;
  }
  if (delivery === 'embedded' && !jitsi.parseRoom(meetingUrl)) {
    return { error: 'Classes inside the website run on a Jitsi room. Choose “New room automatically”, or paste a meet.jit.si link.' };
  }
  const type = TYPES.includes(body.type) ? body.type : existing?.type || 'theory';
  const startsAt = body.startsAt ? new Date(body.startsAt) : existing?.startsAt || new Date();
  if (Number.isNaN(startsAt.getTime())) return { error: 'The start time is not valid' };
  const durationMin = Math.min(480, Math.max(10, Number(body.durationMin ?? existing?.durationMin ?? 90) || 90));

  const value = {
    title,
    topic: String(body.topic ?? existing?.topic ?? '').trim().slice(0, 200),
    type,
    notes: String(body.notes ?? existing?.notes ?? '').trim().slice(0, 2000),
    meetingUrl,
    delivery,
    groups,
    startsAt,
    durationMin
  };

  if (body.scheduleId) {
    const sch = await Schedule.findById(body.scheduleId).select('title assignedStudents groups');
    if (!sch) return { error: 'That schedule no longer exists' };
    value.slot = { schedule: sch._id, scheduleTitle: sch.title, day: String(body.day || ''), startTime: String(body.startTime || ''), topic: String(body.slotTopic || '') };
    const named = (sch.assignedStudents || []).map(a => a.student).filter(Boolean);
    // "Only this schedule's students" means the ones named on it plus everyone in the groups it is made for.
    const inGroups = sch.groups?.length && named.length ? await groupsSvc.membersOf(sch.groups) : [];
    value.students = body.onlyAssigned === false ? [] : [...new Map([...named, ...inGroups].map(id => [String(id), id])).values()];
  } else if (body.scheduleId === '' || body.scheduleId === null) {
    value.slot = undefined;
    value.students = [];
  }
  return { value };
}

function shape(session, extra = {}) {
  const o = session.toObject ? session.toObject() : session;
  return {
    id: o._id,
    title: o.title,
    topic: o.topic,
    type: o.type,
    notes: o.notes,
    meetingUrl: o.meetingUrl,
    delivery: o.delivery || 'external',
    startsAt: o.startsAt,
    durationMin: o.durationMin,
    status: o.status,
    startedAt: o.startedAt,
    endedAt: o.endedAt,
    slot: o.slot?.scheduleTitle || o.slot?.day ? { schedule: o.slot.schedule, scheduleTitle: o.slot.scheduleTitle, day: o.slot.day, startTime: o.slot.startTime, topic: o.slot.topic } : null,
    groups: o.groups || [],
    audienceSize: o.students?.length || null, // null = everyone (or a whole group, see groups)
    joined: (o.attendance || []).length,
    ...extra
  };
}

async function notifyLive(session) {
  return notify(await audienceIds(session), {
    type: 'class_soon',
    title: `Class is live: ${session.title}`,
    body: session.topic || 'Tap to join the session.',
    url: '/student-dashboard',
    dedupeKey: `live:${session._id}`,
    urgent: true
  });
}

// ---------------------------------------------------------------- teacher

/** GET /api/teacher/live — what is live or coming up, and the latest finished classes. */
exports.teacherList = async (req, res) => {
  try {
    await closeStale();
    const [active, recent] = await Promise.all([
      LiveSession.find({ status: { $in: ['scheduled', 'live'] } }).sort({ startsAt: 1 }).limit(60),
      LiveSession.find({ status: 'ended' }).sort({ startsAt: -1 }).limit(20)
    ]);
    return ok(res, { sessions: [...active, ...recent].map(s => shape(s)) });
  } catch (err) {
    console.error('Live list error:', err);
    return fail(res, 500, 'Could not load live sessions');
  }
};

/** POST /api/teacher/live — schedule a class, or start one now with `startNow`. */
exports.create = async (req, res) => {
  try {
    const { value, error } = await readForm(req.body);
    if (error) return fail(res, 400, error);
    const startNow = req.body.startNow === true;
    const session = await LiveSession.create({
      ...value,
      createdBy: req.user.id,
      ...(startNow ? { startsAt: new Date(), status: 'live', startedAt: new Date() } : {})
    });
    if (startNow) await notifyLive(session);
    return ok(res, { session: shape(session) }, 201);
  } catch (err) {
    console.error('Live create error:', err);
    return fail(res, 500, 'Could not save the session');
  }
};

/** PUT /api/teacher/live/:id — edit a class that has not ended. */
exports.update = async (req, res) => {
  try {
    const session = await LiveSession.findById(req.params.id);
    if (!session) return fail(res, 404, 'Session not found');
    if (session.status === 'ended') return fail(res, 400, 'This session has already ended');
    const { value, error } = await readForm(req.body, session);
    if (error) return fail(res, 400, error);
    session.set(value);
    await session.save();
    return ok(res, { session: shape(session) });
  } catch (err) {
    console.error('Live update error:', err);
    return fail(res, 500, 'Could not save the session');
  }
};

/** POST /api/teacher/live/:id/start */
exports.start = async (req, res) => {
  try {
    const session = await LiveSession.findById(req.params.id);
    if (!session) return fail(res, 404, 'Session not found');
    if (session.status === 'ended') return fail(res, 400, 'This session has already ended');
    if (session.status === 'scheduled') {
      session.status = 'live';
      session.startedAt = new Date();
      await session.save();
      await notifyLive(session);
    }
    return ok(res, { session: shape(session) });
  } catch (err) {
    console.error('Live start error:', err);
    return fail(res, 500, 'Could not start the session');
  }
};

/** POST /api/teacher/live/:id/end */
exports.end = async (req, res) => {
  try {
    const session = await LiveSession.findById(req.params.id);
    if (!session) return fail(res, 404, 'Session not found');
    if (session.status !== 'ended') {
      session.status = 'ended';
      session.endedAt = new Date();
      await session.save();
    }
    return ok(res, { session: shape(session) });
  } catch (err) {
    console.error('Live end error:', err);
    return fail(res, 500, 'Could not end the session');
  }
};

/** DELETE /api/teacher/live/:id */
exports.remove = async (req, res) => {
  try {
    const session = await LiveSession.findByIdAndDelete(req.params.id);
    if (!session) return fail(res, 404, 'Session not found');
    return ok(res, {});
  } catch (err) {
    console.error('Live delete error:', err);
    return fail(res, 500, 'Could not delete the session');
  }
};

/** GET /api/teacher/live/:id/attendance — everyone invited, with when they first and last joined. */
exports.attendance = async (req, res) => {
  try {
    const session = await LiveSession.findById(req.params.id);
    if (!session) return fail(res, 404, 'Session not found');
    const roster = await audienceOf(session);
    const byStudent = new Map(session.attendance.map(a => [String(a.student), a]));
    const rows = roster.map(st => {
      const a = byStudent.get(String(st._id));
      return {
        id: st._id,
        name: `${st.firstName} ${st.lastName}`,
        studentId: st.studentInfo?.studentId || '',
        joined: !!a,
        firstJoinedAt: a?.firstJoinedAt || null,
        lastJoinedAt: a?.lastJoinedAt || null,
        joins: a?.joins || 0
      };
    });
    // Someone who joined but is no longer in the audience (e.g. removed later) still counts.
    const known = new Set(rows.map(r => String(r.id)));
    const extra = session.attendance.filter(a => !known.has(String(a.student)));
    if (extra.length) {
      const users = await User.find({ _id: { $in: extra.map(a => a.student) } }).select('firstName lastName studentInfo.studentId');
      users.forEach(u => {
        const a = byStudent.get(String(u._id));
        rows.push({ id: u._id, name: `${u.firstName} ${u.lastName}`, studentId: u.studentInfo?.studentId || '', joined: true, firstJoinedAt: a.firstJoinedAt, lastJoinedAt: a.lastJoinedAt, joins: a.joins });
      });
    }
    rows.sort((a, b) => Number(b.joined) - Number(a.joined) || a.name.localeCompare(b.name));
    return ok(res, { session: shape(session), students: rows, joined: rows.filter(r => r.joined).length, total: rows.length });
  } catch (err) {
    console.error('Live attendance error:', err);
    return fail(res, 500, 'Could not load attendance');
  }
};

/** GET /api/teacher/live/:id/embed — the teacher's own way into an in-site class (as moderator). */
exports.teacherEmbed = async (req, res) => {
  try {
    const session = await LiveSession.findById(req.params.id);
    if (!session) return fail(res, 404, 'Session not found');
    if (session.delivery !== 'embedded') return fail(res, 400, 'This class opens in its own tab');
    if (session.status === 'ended') return fail(res, 400, 'This session has already ended');
    const embed = jitsi.embedFor(session.meetingUrl, req.user, { moderator: true });
    if (!embed) return fail(res, 400, 'This class has no Jitsi room');
    if (!`${req.user.firstName || ''}${req.user.lastName || ''}`.trim()) embed.displayName = 'Teacher';
    return ok(res, { embed });
  } catch (err) {
    console.error('Live embed error:', err);
    return fail(res, 500, 'Could not open the room');
  }
};

/**
 * GET /api/teacher/live/:id/focus — everyone who has been in an in-site class: where they are now,
 * their fouls and time away, and what happened (newest last). Used for the live panel and the report.
 */
exports.focusBoard = async (req, res) => {
  try {
    const session = await LiveSession.findById(req.params.id);
    if (!session) return fail(res, 404, 'Session not found');
    const [events, presence] = await Promise.all([
      LiveEvent.find({ session: session._id }).sort({ at: 1 }).lean(),
      LivePresence.find({ session: session._id }).lean()
    ]);
    const ids = new Set([...session.attendance.map(a => String(a.student)), ...events.map(e => String(e.student)), ...presence.map(p => String(p.student))]);
    const users = await User.find({ _id: { $in: [...ids] } }).select('firstName lastName studentInfo.studentId').lean();
    const now = Date.now();
    const live = session.status === 'live';
    const rows = users.map(u => {
      const mine = events.filter(e => String(e.student) === String(u._id));
      const p = presence.find(x => String(x.student) === String(u._id));
      const { fouls, awayMs } = focus.summarise(mine);
      return {
        id: u._id,
        name: `${u.firstName} ${u.lastName}`,
        studentId: u.studentInfo?.studentId || '',
        status: live ? focus.statusOf(p, now) : 'offline',
        fouls,
        awayMs,
        lastSeen: p?.lastSeen || null,
        events: mine.slice(-60).map(e => ({ type: e.type, at: e.at, durationMs: e.durationMs, detail: e.detail }))
      };
    });
    // Anyone who needs attention first, then by fouls, then by name
    const rank = { away: 0, windowed: 1, lobby: 2, focused: 3, offline: 4 };
    rows.sort((a, b) => (rank[a.status] - rank[b.status]) || (b.fouls - a.fouls) || a.name.localeCompare(b.name));
    return ok(res, { session: shape(session), students: rows, totalFouls: rows.reduce((n, r) => n + r.fouls, 0) });
  } catch (err) {
    console.error('Live focus error:', err);
    return fail(res, 500, 'Could not load the class activity');
  }
};

// ---------------------------------------------------------------- student

/** Classes meant for me: nobody picked or me picked, and no group set or my group. */
const forMe = (user) => ({
  $and: [
    { $or: [{ students: { $size: 0 } }, { students: user._id }] },
    { $or: [{ groups: { $exists: false } }, { groups: { $size: 0 } }, ...(user.studentInfo?.group ? [{ groups: user.studentInfo.group }] : [])] }
  ]
});

/**
 * Everything a student may see: classes meant for them (forMe), plus classes tied to a schedule they are in,
 * whether they were named on it or belong to one of its groups (older classes only listed the named students).
 */
async function visibleTo(user) {
  const group = user.studentInfo?.group;
  const mine = await Schedule.find({ isActive: true, $or: [{ 'assignedStudents.student': user._id }, ...(group ? [{ groups: group }] : [])] }).select('_id').lean();
  if (!mine.length) return forMe(user);
  return {
    $or: [
      forMe(user),
      { 'slot.schedule': { $in: mine.map(m => m._id) }, $or: [{ groups: { $exists: false } }, { groups: { $size: 0 } }, ...(group ? [{ groups: group }] : [])] }
    ]
  };
}

/** GET /api/live/current — my classes that are live or about to start (the meeting link is only given on join). */
exports.visibleTo = visibleTo;
exports.forMe = forMe;
exports.current = async (req, res) => {
  try {
    await closeStale();
    const soon = new Date(Date.now() + EARLY_MS);
    const sessions = await LiveSession.find({
      $and: [
        await visibleTo(req.user),
        { $or: [{ status: 'live' }, { status: 'scheduled', startsAt: { $lte: soon, $gte: new Date(Date.now() - 3 * 3600 * 1000) } }] }
      ]
    }).sort({ status: -1, startsAt: 1 }).limit(5);
    const mine = String(req.user._id);
    return ok(res, {
      sessions: sessions.map(s => {
        const { meetingUrl, ...rest } = shape(s);
        return { ...rest, joinedByMe: s.attendance.some(a => String(a.student) === mine) };
      })
    });
  } catch (err) {
    console.error('Live current error:', err);
    return fail(res, 500, 'Could not load live sessions');
  }
};

/** POST /api/live/:id/join — records my entry and returns the meeting link. */
exports.join = async (req, res) => {
  try {
    const session = await LiveSession.findOne({ $and: [{ _id: req.params.id }, await visibleTo(req.user)] });
    if (!session) return fail(res, 404, 'Session not found');
    if (session.status !== 'live') return fail(res, 409, session.status === 'ended' ? 'This session has ended' : 'The teacher has not started this session yet');
    const mine = session.attendance.find(a => String(a.student) === String(req.user._id));
    if (mine) {
      mine.lastJoinedAt = new Date();
      mine.joins += 1;
    } else {
      session.attendance.push({ student: req.user._id });
    }
    await session.save();
    // First time in this class: attendance points (rejoining pays nothing more)
    const points = await awardEffort(req.user._id, 'live', { id: session._id }, `Joined: ${session.title}`);
    const delivery = session.delivery || 'external';
    const embed = delivery === 'embedded' ? jitsi.embedFor(session.meetingUrl, req.user) : null;
    const fouls = delivery === 'embedded' ? await LiveEvent.countDocuments({ session: session._id, student: req.user._id, type: { $in: focus.FOULS } }) : 0;
    return ok(res, { meetingUrl: session.meetingUrl, delivery, embed, fouls, points });
  } catch (err) {
    console.error('Live join error:', err);
    return fail(res, 500, 'Could not join the session');
  }
};

// ---------------------------------------------------------------- in-site class: focus guard

/** A class this student may be in right now, running inside the website. */
async function myEmbeddedSession(req) {
  const session = await LiveSession.findOne({ $and: [{ _id: req.params.id }, await visibleTo(req.user)] });
  if (!session || session.delivery !== 'embedded') return null;
  return session;
}

/**
 * POST /api/live/:id/heartbeat — "I am here, and this is my screen state". Sent every few seconds while the room is open.
 * A second tab or device with a different clientId is refused while the first is still alive.
 */
exports.heartbeat = async (req, res) => {
  try {
    const session = await myEmbeddedSession(req);
    if (!session) return fail(res, 404, 'Session not found');
    if (session.status !== 'live') return ok(res, { ended: true, duplicate: false, fouls: 0 });
    const clientId = String(req.body.clientId || '').slice(0, 64);
    if (!clientId) return fail(res, 400, 'Missing client id');
    const state = {
      inRoom: req.body.inRoom === true,
      hidden: req.body.hidden === true,
      focused: req.body.focused !== false,
      fullscreen: typeof req.body.fullscreen === 'boolean' ? req.body.fullscreen : null
    };
    const now = new Date();
    const filter = { session: session._id, student: req.user._id };
    // Take the slot if it is free, ours, or its owner has gone quiet; otherwise someone else is already in.
    const stale = new Date(now.getTime() - focus.ONLINE_MS);
    let duplicate = false;
    try {
      await LivePresence.findOneAndUpdate(
        { ...filter, $or: [{ clientId }, { lastSeen: { $lt: stale } }] },
        { $set: { ...state, clientId, lastSeen: now } },
        { upsert: true }
      );
    } catch (err) {
      if (err.code !== 11000) throw err; // the unique (session, student) row exists and belongs to a live tab
      duplicate = true;
    }
    if (duplicate) {
      // Record the attempt once a minute, not on every heartbeat
      const recent = await LiveEvent.exists({ ...filter, type: 'duplicate_tab', at: { $gt: new Date(now.getTime() - 60 * 1000) } });
      if (!recent) await LiveEvent.create({ ...filter, type: 'duplicate_tab', at: now, detail: 'second tab or device' });
    }
    const fouls = await LiveEvent.countDocuments({ ...filter, type: { $in: focus.FOULS } });
    return ok(res, { ended: false, duplicate, fouls });
  } catch (err) {
    console.error('Live heartbeat error:', err);
    return fail(res, 500, 'Could not update your status');
  }
};

/** POST /api/live/:id/events — fouls and meeting changes reported by the student's browser. */
exports.logEvents = async (req, res) => {
  try {
    const session = await myEmbeddedSession(req);
    if (!session) return fail(res, 404, 'Session not found');
    if (session.status !== 'live') return ok(res, { saved: 0, fouls: 0 });
    const events = focus.cleanEvents(req.body.events);
    const filter = { session: session._id, student: req.user._id };
    const have = await LiveEvent.countDocuments(filter);
    const room = Math.max(0, focus.MAX_PER_STUDENT - have);
    const keep = events.slice(0, room);
    if (keep.length) await LiveEvent.insertMany(keep.map(e => ({ ...filter, ...e })));
    const fouls = await LiveEvent.countDocuments({ ...filter, type: { $in: focus.FOULS } });
    return ok(res, { saved: keep.length, fouls });
  } catch (err) {
    console.error('Live events error:', err);
    return fail(res, 500, 'Could not save the activity');
  }
};
