const PracticalProgress = require('../models/PracticalProgress');
const PracticalTime = require('../models/PracticalTime');
const Assignment = require('../models/Assignment');

const ID = /^[a-z0-9][a-z0-9._-]{1,79}$/;
const GUIDE = /^(word|powerpoint|access|excel|sharepoint)-(cg|ht)\d{1,2}$/;
const FIELD = { guide: 'guides', skill: 'skills' };
const MAX = 400;

const urlOf = (f) => `/${String(f.path || `uploads/homework/${f.filename}`).replace(/\\/g, '/').replace(/^\/+/, '')}`;
const fileOut = (f) => ({ name: f.originalName || f.filename, size: f.size || 0, url: urlOf(f), ...(f.slot ? { slot: f.slot } : {}) });
const reviewOut = (r) => (r?.status ? { status: r.status, comment: r.comment || '', steps: [...(r.steps || [])], at: r.at } : null);
const submissionOut = (s) => ({ guide: s.guide, note: s.note || '', submittedAt: s.submittedAt, updatedAt: s.updatedAt, files: (s.files || []).map(fileOut), missing: [...(s.missing || [])], review: reviewOut(s.review) });

/** What the tree needs: finished guides (submitted, or marked before submissions existed), ticked skills, and the submissions. */
function shape(row) {
  const submissions = (row?.submissions || []).map(submissionOut);
  const guides = [...new Set([...(row?.guides || []), ...submissions.map(s => s.guide)])];
  // skills still to practise: flagged by the teacher and not accepted since
  const weak = (row?.weak || []).filter(w => w.skill && !w.fixedAt).map(w => ({ guide: w.guide, step: w.step, skill: w.skill, name: w.name }));
  return { guides, skills: row?.skills || [], submissions, weak };
}

// @route GET /api/student/practical-progress
const getPracticalProgress = async (req, res) => {
  try {
    const row = await PracticalProgress.findOne({ student: req.user.id }).lean();
    res.json({ status: 'success', data: shape(row) });
  } catch (err) {
    console.error('Practical progress error:', err);
    res.status(500).json({ status: 'error', message: 'Server error loading your skill tree' });
  }
};

// @route PUT /api/student/practical-progress/:kind/:id   { done: boolean }   kind = skill (guides now come from submissions)
const setPracticalProgress = async (req, res) => {
  try {
    const field = FIELD[req.params.kind];
    const id = String(req.params.id || '');
    if (!field || !ID.test(id)) return res.status(400).json({ status: 'error', message: 'Unknown skill or guide' });
    const done = req.body.done !== false;
    if (done) {
      const have = await PracticalProgress.findOne({ student: req.user.id }).select(field).lean();
      if ((have?.[field] || []).length >= MAX && !(have[field] || []).includes(id)) return res.status(400).json({ status: 'error', message: 'Too many items' });
    }
    const row = await PracticalProgress.findOneAndUpdate(
      { student: req.user.id },
      done ? { $addToSet: { [field]: id } } : { $pull: { [field]: id } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    res.json({ status: 'success', data: shape(row) });
  } catch (err) {
    console.error('Practical progress error:', err);
    res.status(500).json({ status: 'error', message: 'Server error saving your progress' });
  }
};

/**
 * Stores (or replaces) the evidence for one guide. When the guide lists `required` items, a new file replaces
 * only the one in the same box, and what is still empty is recorded as missing.
 */
async function saveEvidence(student, guide, files, note, required) {
  const row = (await PracticalProgress.findOne({ student })) || new PracticalProgress({ student });
  const existing = row.submissions.find(s => s.guide === guide);
  if (!files.length && !existing) return { error: 'Attach your evidence document or output files to submit this guide' };
  if (required) {
    const sent = new Set(files.map(x => x.slot));
    const kept = (existing?.files || []).filter(x => x.slot && required.includes(x.slot) && !sent.has(x.slot));
    files = [...kept, ...files];
  }
  const missing = required ? required.filter(r => !files.some(x => x.slot === r)) : [];
  if (existing) {
    existing.missing = missing;
    existing.review = undefined; // new work is waiting to be looked at
    // A resubmission replaces the files when new ones are sent, otherwise only the note changes
    if (files.length) existing.files = files;
    existing.note = note;
    existing.updatedAt = new Date();
  } else {
    row.submissions.push({ guide, note, files, missing });
  }
  await row.save();
  return { row, existing, files, missing };
}

// @route POST /api/student/practical-progress/submit/:guide   multipart: homework (files) + note
const submitGuide = async (req, res) => {
  try {
    const guide = String(req.params.guide || '');
    if (!GUIDE.test(guide)) return res.status(400).json({ status: 'error', message: 'Unknown practical guide' });
    const files = (req.files || []).map(f => ({ filename: f.filename, originalName: f.originalname, path: f.path, size: f.size, mimetype: f.mimetype }));
    const note = String(req.body.note || '').trim().slice(0, 1000);
    const { row, existing, error } = await saveEvidence(req.user.id, guide, files, note);
    if (error) return res.status(400).json({ status: 'error', message: error });
    res.status(existing ? 200 : 201).json({ status: 'success', data: shape(row.toObject()) });
  } catch (err) {
    console.error('Practical submission error:', err);
    res.status(500).json({ status: 'error', message: 'Server error saving your submission' });
  }
};

/** The homework a hand-in counts for, so it can be scored in the same window. Keyed "word-cg1:studentId". */
async function homeworkByHandIn(teacherId) {
  const list = await Assignment.find({ createdBy: teacherId, isActive: true, 'lesson.kind': { $in: ['guide', 'task'] } }).select('title maxScore lesson assignedTo').sort({ createdAt: 1 }).lean();
  const found = new Map();
  list.forEach(a => (a.assignedTo || []).forEach(e => {
    if (!['submitted', 'graded'].includes(e.status)) return;
    const guide = `${a.lesson.program}-${a.lesson.kind === 'guide' ? 'cg' : 'ht'}${a.lesson.number}`;
    found.set(`${guide}:${e.student}`, { assignmentId: String(a._id), title: a.title, max: a.maxScore, score: e.score ?? null });
  }));
  return found;
}

// @route GET /api/teacher/practical-submissions?guide=&app=&limit=
const listPracticalSubmissions = async (req, res) => {
  try {
    const limit = Math.min(2000, Math.max(1, Number(req.query.limit) || 150));
    const rows = await PracticalProgress.find({ 'submissions.0': { $exists: true } }).populate('student', 'firstName lastName studentInfo.group').lean();
    const out = [];
    rows.forEach(r => {
      if (!r.student) return;
      (r.submissions || []).forEach(s => {
        if (req.query.guide && s.guide !== req.query.guide) return;
        if (req.query.app && !String(s.guide).startsWith(`${req.query.app}-`)) return;
        out.push({
          id: `${r._id}:${s._id}`,
          student: { _id: r.student._id, name: `${r.student.firstName || ''} ${r.student.lastName || ''}`.trim(), group: r.student.studentInfo?.group || null },
          ...submissionOut(s),
          skillsTicked: (r.skills || []).length
        });
      });
    });
    if (req.user) {
      const homework = await homeworkByHandIn(req.user.id);
      out.forEach(s => { const hw = homework.get(`${s.guide}:${s.student._id}`); if (hw) s.homework = hw; });
    }
    out.sort((a, b) => new Date(b.updatedAt || b.submittedAt) - new Date(a.updatedAt || a.submittedAt));
    const filter = { hard: { $nin: [null, ''] } };
    if (req.query.guide) filter.guide = req.query.guide;
    const said = await PracticalTime.find(filter).populate('student', 'firstName lastName studentInfo.group').sort({ updatedAt: -1 }).limit(200).lean();
    const comments = said.filter(c => c.student && (!req.query.app || c.guide.startsWith(`${req.query.app}-`))).map(c => ({
      id: String(c._id), guide: c.guide, text: c.hard, at: c.updatedAt,
      student: { _id: c.student._id, name: `${c.student.firstName || ''} ${c.student.lastName || ''}`.trim(), group: c.student.studentInfo?.group || null }
    }));
    res.json({ status: 'success', data: { submissions: out.slice(0, limit), total: out.length, comments } });
  } catch (err) {
    console.error('Practical submissions error:', err);
    res.status(500).json({ status: 'error', message: 'Server error loading practical submissions' });
  }
};

// @route PUT /api/teacher/practical-submissions/:id/review   { status: accepted|redo, comment, steps: [n] }
const reviewPracticalSubmission = async (req, res) => {
  try {
    const [rowId, subId] = String(req.params.id).split(':');
    const { status } = req.body;
    if (!/^[a-f0-9]{24}$/i.test(rowId) || !['accepted', 'redo'].includes(status)) return res.status(400).json({ status: 'error', message: 'Choose Accept or Send back' });
    const row = await PracticalProgress.findById(rowId);
    const sub = row?.submissions.find(s => String(s._id) === subId);
    if (!sub) return res.status(404).json({ status: 'error', message: 'That submission no longer exists' });
    const steps = status === 'redo' && Array.isArray(req.body.steps) ? [...new Set(req.body.steps.map(Number).filter(n => Number.isInteger(n) && n > 0 && n < 500))] : [];
    sub.review = { status, comment: String(req.body.comment || '').trim().slice(0, 1000), steps, at: new Date() };
    // Flagged steps are noted aside as weak points; accepting the work marks that guide's as fixed
    if (status === 'redo') {
      const named = (Array.isArray(req.body.weak) ? req.body.weak : []).slice(0, 100)
        .filter(w => steps.includes(Number(w?.step)))
        .map(w => ({ guide: sub.guide, step: Number(w.step), skill: ID.test(String(w.skill || '')) ? String(w.skill) : '', name: String(w.name || '').slice(0, 80), at: sub.review.at }));
      const again = new Set(named.map(w => w.step));
      row.weak = [...(row.weak || []).filter(w => w.guide !== sub.guide || !again.has(w.step)), ...named].slice(-300);
    } else {
      (row.weak || []).forEach(w => { if (w.guide === sub.guide && !w.fixedAt) w.fixedAt = sub.review.at; });
    }
    await row.save();
    res.json({ status: 'success', data: { review: reviewOut(sub.review) } });
  } catch (err) {
    console.error('Practical review error:', err);
    res.status(500).json({ status: 'error', message: 'Server error saving your review' });
  }
};

module.exports = { reviewPracticalSubmission, getPracticalProgress, setPracticalProgress, submitGuide, listPracticalSubmissions, saveEvidence, shape };
