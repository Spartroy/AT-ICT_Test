const PracticalTime = require('../models/PracticalTime');
const PracticalProgress = require('../models/PracticalProgress');
const StudyGuide = require('../models/StudyGuide');
const Assignment = require('../models/Assignment');
const User = require('../models/User');
const AppSettings = require('../models/AppSettings');
const { withDefaults } = require('../validators/siteSettings');
const practicalDefault = require('../data/practicalGuideDefault.json');
const { saveEvidence, shape } = require('./practicalProgressController');
const { recordSubmission } = require('../services/homeworkSubmit');
const { toInternational } = require('../utils/phone');
const rules = require('../services/practicalTime');
const { upgradeGuide } = require('../services/guideUpgrade');
const oldPages = require('../data/practicalGuideOldPages.json');

const fail = (res, err, what) => {
  console.error(`Practical timer (${what}) error:`, err);
  res.status(500).json({ status: 'error', message: `Server error ${what}` });
};

const liveGuide = async () => {
  const { published } = await StudyGuide.getMain('practical');
  return published ? upgradeGuide(published, practicalDefault, oldPages) : practicalDefault;
};
const rankable = () => ({ role: 'student', registrationStatus: 'approved', isActive: true });

/** Ranked times of one guide, fastest first, approved students only. */
async function timesFor(guides) {
  const rows = await PracticalTime.find({ guide: { $in: guides }, best: { $ne: null } }).sort({ best: 1, bestAt: 1 }).lean();
  const people = await User.find({ ...rankable(), _id: { $in: rows.map(r => r.student) } }).select('firstName lastName').lean();
  const names = new Map(people.map(u => [String(u._id), `${u.firstName || ''} ${(u.lastName || '').charAt(0)}${u.lastName ? '.' : ''}`.trim()]));
  return rows.filter(r => names.has(String(r.student))).map(r => ({ guide: r.guide, student: String(r.student), name: names.get(String(r.student)), seconds: r.best }));
}

async function boardOf(guide, me) {
  const rows = await timesFor([guide]);
  const times = rows.map(r => r.seconds);
  const mine = rows.find(r => r.student === me);
  const place = (r) => ({ rank: times.filter(t => t < r.seconds).length + 1, name: r.name, seconds: r.seconds, you: r.student === me });
  const top = rows.slice(0, 10).map(place);
  if (mine && !top.some(r => r.you)) top.push(place(mine));
  return { top, total: rows.length, best: mine?.seconds ?? null, ...(rules.standing(times, mine?.seconds) || {}) };
}

/** Guides and tasks this student has as homework and has not handed in, and whether they are locked until Start. */
async function pendingFor(studentId) {
  const [list, settings] = await Promise.all([
    Assignment.find({ isActive: true, 'lesson.kind': { $in: ['guide', 'task'] }, 'assignedTo.student': studentId }).select('lesson assignedTo.student assignedTo.status').lean(),
    AppSettings.getGlobal()
  ]);
  const open = list.filter(a => !['submitted', 'graded'].includes(a.assignedTo.find(e => String(e.student) === String(studentId))?.status));
  const pending = [...new Set(open.map(a => `${a.lesson.program}-${a.lesson.kind === 'guide' ? 'cg' : 'ht'}${a.lesson.number}`))];
  return { pending, lock: withDefaults(settings.site).portal.taskLock };
}

// @route GET /api/student/practical-times   every timer and best time of the signed-in student
const getSummary = async (req, res) => {
  try {
    const [rows, me, progress] = await Promise.all([
      PracticalTime.find({ student: req.user.id }).lean(),
      User.findById(req.user.id).select('contactNumber address.country studentInfo.royalNationality').lean(),
      PracticalProgress.findOne({ student: req.user.id }).lean()
    ]);
    const all = await timesFor(rows.filter(r => r.best != null).map(r => r.guide));
    const times = Object.fromEntries(rows.map(r => {
      const same = all.filter(x => x.guide === r.guide).map(x => x.seconds);
      return [r.guide, { timer: rules.timerView(r.run), best: r.best, done: r.done || [], hard: r.hard || '', ...(rules.standing(same, r.best) || {}) }];
    }));
    // What has been handed in, and what the teacher said about it
    for (const s of shape(progress).submissions) {
      times[s.guide] = { timer: rules.timerView(), ...times[s.guide], submission: { files: s.files, missing: s.missing, review: s.review } };
    }
    const phone = toInternational(me?.contactNumber, { country: me?.address?.country, nationality: me?.studentInfo?.royalNationality });
    res.json({ status: 'success', data: { times, gulf: rules.isGulfNumber(phone), ...(await pendingFor(req.user.id)) } });
  } catch (err) {
    fail(res, err, 'loading your times');
  }
};

// @route PUT /api/student/practical-times/:guide/notes   { done?: [step keys], hard?: string }
const saveNotes = async (req, res) => {
  try {
    const { guide } = req.params;
    if (!rules.parseGuide(guide)) return res.status(400).json({ status: 'error', message: 'Unknown practical guide' });
    const set = {};
    if (Array.isArray(req.body.done)) set.done = [...new Set(req.body.done.filter(k => typeof k === 'string' && k.length <= 80))].slice(0, 600); // steps and the bullets inside them
    if (typeof req.body.hard === 'string') set.hard = req.body.hard.trim().slice(0, 1000);
    await PracticalTime.updateOne({ student: req.user.id, guide }, { $set: set }, { upsert: true, setDefaultsOnInsert: true });
    res.json({ status: 'success', data: set });
  } catch (err) {
    fail(res, err, 'saving your notes');
  }
};

// @route GET /api/student/practical-times/:guide/board
const getBoard = async (req, res) => {
  try {
    if (!rules.parseGuide(req.params.guide)) return res.status(400).json({ status: 'error', message: 'Unknown practical guide' });
    res.json({ status: 'success', data: await boardOf(req.params.guide, String(req.user.id)) });
  } catch (err) {
    fail(res, err, 'loading the standings');
  }
};

// @route POST /api/student/practical-times/:guide/:action   start | pause | resume | finish | reset
const timerAction = async (req, res) => {
  try {
    const { guide, action } = req.params;
    if (rules.bookMinutes(await liveGuide(), guide) === null) return res.status(400).json({ status: 'error', message: 'Unknown practical guide' });
    const row = (await PracticalTime.findOne({ student: req.user.id, guide })) || new PracticalTime({ student: req.user.id, guide });
    const next = rules.step(row.run, action);
    if (next.error) return res.status(400).json({ status: 'error', message: next.error });
    row.run = next.run;
    row.markModified('run');
    if (action === 'finish') row.runs = [...(row.runs || []), { seconds: rules.timerView(next.run).seconds, at: new Date() }].slice(-60);
    await row.save();
    res.json({ status: 'success', data: { timer: rules.timerView(row.run) } });
  } catch (err) {
    fail(res, err, 'saving the timer');
  }
};

/** Also hands the files in to any homework set for this same guide or task that is not graded yet. */
async function handInHomework(guide, student, attachments, note, redo = false) {
  const g = rules.parseGuide(guide);
  const list = await Assignment.find({ 'lesson.program': g.app, 'lesson.kind': g.kind, 'lesson.number': g.number, isActive: true, 'assignedTo.student': student._id });
  const done = [];
  for (const assignment of list) {
    const entry = assignment.assignedTo.find(a => String(a.student) === String(student._id));
    if (!entry || (entry.status === 'graded' && !redo)) continue;
    if (entry.status === 'graded') entry.status = 'submitted'; // sent back: it waits to be marked again
    if (entry.status === 'submitted') {
      // Already handed in: swap the files until the teacher grades it
      entry.submission = { text: note || entry.submission?.text || '', attachments, editedAt: new Date() };
      await assignment.save();
    } else {
      await recordSubmission({ assignment, entry, student, attachments, text: note });
    }
    done.push(assignment.title);
  }
  return done;
}

// @route POST /api/student/practical-times/:guide/submit   multipart: homework (files) + slots + note
const submit = async (req, res) => {
  try {
    const { guide } = req.params;
    const content = await liveGuide();
    const minutes = rules.bookMinutes(content, guide);
    if (minutes === null) return res.status(400).json({ status: 'error', message: 'Unknown practical guide' });
    const required = rules.requiredFiles(content, guide);
    let slots = [];
    try { slots = JSON.parse(req.body.slots || '[]'); } catch { /* no boxes named */ }
    const attachments = (req.files || []).map((f, i) => ({ filename: f.filename, originalName: f.originalname, path: f.path, size: f.size, mimetype: f.mimetype, slot: required.includes(slots?.[i]) ? slots[i] : '' }));
    if (!attachments.length) return res.status(400).json({ status: 'error', message: 'Attach your evidence document or output files' });
    const row = await PracticalTime.findOne({ student: req.user.id, guide });
    const timer = rules.timerView(row?.run);
    if (timer.state === 'running' || timer.state === 'paused') return res.status(400).json({ status: 'error', message: 'Press Finish before you upload' });

    const note = String(req.body.note || row?.hard || '').trim().slice(0, 1000);
    const student = await User.findById(req.user.id);
    // Read before saving: a new upload clears the teacher's verdict
    const before = await PracticalProgress.findOne({ student: req.user.id }).lean();
    const redo = before?.submissions?.find(s => s.guide === guide)?.review?.status === 'redo';
    const saved = await saveEvidence(req.user.id, guide, attachments, note, required);
    const missing = saved.missing;
    const homework = await handInHomework(guide, student, saved.files, note, redo);

    let result = null;
    // The time counts once every box is filled; until then the finished clock is kept.
    if (row && timer.state === 'finished' && missing.length) result = { seconds: timer.seconds, counted: false, incomplete: true };
    else if (row && timer.state === 'finished') {
      const counted = rules.ranks(timer.seconds, minutes);
      const record = counted && (row.best == null || timer.seconds < row.best);
      row.last = timer.seconds;
      row.tries += 1;
      if (record) { row.best = timer.seconds; row.bestAt = new Date(); }
      row.run = null;
      row.markModified('run');
      await row.save();
      result = { seconds: timer.seconds, counted, record };
    }
    res.json({ status: 'success', data: { result, homework, missing, files: saved.files.map(x => ({ name: x.originalName, slot: x.slot })), board: await boardOf(guide, String(req.user.id)) } });
  } catch (err) {
    fail(res, err, 'saving your submission');
  }
};

module.exports = { getSummary, saveNotes, getBoard, timerAction, submit, handInHomework, liveGuide };
