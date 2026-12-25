// Classified homework: the student writes in their book (saved as they go) and hands it in; the teacher marks it
// with the mark scheme's marks already filled in, and returns it or reopens some questions.
const mongoose = require('mongoose');
const Assignment = require('../models/Assignment');
const ClassifiedWork = require('../models/ClassifiedWork');
const { notify } = require('../services/notifications');
const bank = require('../services/theoryQuiz/bank');
const { calculateAssignmentPoints, awardPoints } = require('../utils/pointsHelper');
const { chapterQuestions, toSheet, scheme, cleanAnswer, pack, unpack } = require('../services/classifiedBook');

const fail = (res, error, what) => {
  console.error(`Classified homework ${what} error:`, error);
  res.status(500).json({ status: 'error', message: `Server error ${what}` });
};
const no = (res, code, message) => res.status(code).json({ status: 'error', message });
const half = (n) => Math.round(n * 2) / 2;

/** The homework, only if it exists, is a Classified one, and (for a student) is theirs. */
async function homework(id, studentId) {
  if (!mongoose.isValidObjectId(id)) return null;
  const a = await Assignment.findOne({ _id: id, isActive: true, 'classified.chapter': { $exists: true }, ...(studentId && { 'assignedTo.student': studentId }) });
  return a && a.classified?.chapter ? a : null;
}
const entryOf = (a, studentId) => a.assignedTo.find(x => String(x.student?._id || x.student) === String(studentId));
const blank = { status: 'in_progress', answers: {}, marks: {}, annotations: [], redo: [], comment: '' };
// lean() adds no schema defaults, so anything a stored book lacks is filled in from a blank one
const workOf = async (a, studentId) => ({ ...blank, ...(await ClassifiedWork.findOne({ assignment: a._id, student: studentId }).lean()) });
const about = (a) => ({ id: String(a._id), title: a.title, dueDate: a.dueDate, instructions: a.instructions || '', chapter: a.classified.chapter, maxScore: a.maxScore });
const answersOf = (work) => Object.fromEntries(Object.entries(work.answers || {}).map(([k, v]) => [k, unpack(v)]));
/** The teacher's mark where they gave one, otherwise the mark scheme's. */
const final = (work, uid, auto) => (typeof work.marks?.[uid] === 'number' ? work.marks[uid] : auto);

// ---- student ----------------------------------------------------------------------------------------------------

// @route GET /api/theory-quiz/student/classified-homework/:id
const open = async (req, res) => {
  try {
    const a = await homework(req.params.id, req.user.id);
    if (!a) return no(res, 404, 'That homework is not available');
    const work = await workOf(a, req.user.id);
    const rows = await chapterQuestions(a.classified.chapter, a.classified.numbers);
    const returned = work.status === 'marked' || work.status === 'redo';
    const answers = answersOf(work);
    // the mark and scheme of a question open once it is returned, but not while it is reopened
    const results = returned ? Object.fromEntries(rows.filter(r => !work.redo.includes(String(r.q._id))).map(r => {
      const uid = String(r.q._id);
      const s = scheme(r.q, r.page, answers[uid]);
      return [uid, { score: final(work, uid, s.auto), max: r.q.marks, model: s.model, tip: s.tip }];
    })) : {};
    return res.json({ status: 'success', data: { homework: about(a), items: rows.map(toSheet), answers, status: work.status, redo: work.redo, comment: returned ? work.comment : '', annotations: returned ? work.annotations : [], results } });
  } catch (error) {
    return fail(res, error, 'opening your homework');
  }
};

/** Which questions the student may still write in. */
const editable = (work, uid) => work.status === 'in_progress' || (work.status === 'redo' && work.redo.includes(uid));

// @route PUT /api/theory-quiz/student/classified-homework/:id   { id: questionId, answer }
const save = async (req, res) => {
  try {
    const a = await homework(req.params.id, req.user.id);
    if (!a) return no(res, 404, 'That homework is not available');
    const uid = String(req.body?.id || '');
    const rows = await chapterQuestions(a.classified.chapter, a.classified.numbers);
    if (!rows.some(r => String(r.q._id) === uid)) return no(res, 400, 'That question is not in this homework');
    const work = await workOf(a, req.user.id);
    if (!editable(work, uid)) return no(res, 409, 'This book has been handed in, so it can no longer be changed');
    await ClassifiedWork.updateOne({ assignment: a._id, student: req.user.id }, { $set: { [`answers.${uid}`]: pack(cleanAnswer(req.body.answer)) }, $setOnInsert: { status: 'in_progress' } }, { upsert: true });
    if (entryOf(a, req.user.id)?.status === 'assigned') {
      await Assignment.updateOne({ _id: a._id, 'assignedTo.student': req.user.id }, { $set: { 'assignedTo.$.status': 'in_progress' } });
    }
    return res.json({ status: 'success' });
  } catch (error) {
    return fail(res, error, 'saving your answer');
  }
};

// @route POST /api/theory-quiz/student/classified-homework/:id/submit
const submit = async (req, res) => {
  try {
    const a = await homework(req.params.id, req.user.id);
    if (!a) return no(res, 404, 'That homework is not available');
    const work = await workOf(a, req.user.id);
    if (!['in_progress', 'redo'].includes(work.status)) return no(res, 409, 'You have already handed this in');
    const now = new Date();
    await ClassifiedWork.updateOne({ assignment: a._id, student: req.user.id }, { $set: { status: 'submitted', submittedAt: now, redo: [] } }, { upsert: true });
    await Assignment.updateOne({ _id: a._id, 'assignedTo.student': req.user.id }, { $set: { 'assignedTo.$.status': 'submitted', 'assignedTo.$.submissionDate': now, 'assignedTo.$.isLate': now > a.dueDate } });
    return res.json({ status: 'success' });
  } catch (error) {
    return fail(res, error, 'handing in your book');
  }
};

// ---- teacher ----------------------------------------------------------------------------------------------------

// @route GET /api/theory-quiz/teacher/classified-chapters
const chapters = (req, res) => res.json({ status: 'success', data: { chapters: bank.chapters().map(c => ({ key: c.key, title: c.title })) } });

// @route GET /api/theory-quiz/teacher/classified-chapters/:chapter  (to choose the questions of a new homework)
const chapterList = async (req, res) => {
  try {
    const rows = await chapterQuestions(req.params.chapter);
    const text = (page) => page.blocks.filter(b => b.t === 'p').map(b => b.runs.map(r => r[0]).join('')).join(' ').slice(0, 140);
    res.json({ status: 'success', data: { questions: rows.map(r => ({ number: r.page.n, marks: r.q.marks, text: text(r.page) })) } });
  } catch (error) {
    fail(res, error, 'loading the chapter');
  }
};

// @route GET /api/theory-quiz/teacher/classified-homework
const list = async (req, res) => {
  try {
    const set = await Assignment.find({ isActive: true, 'classified.chapter': { $exists: true } })
      .populate('assignedTo.student', 'firstName lastName studentInfo.group').sort({ createdAt: -1 }).limit(60).lean();
    const works = await ClassifiedWork.find({ assignment: { $in: set.map(a => a._id) } }).select('assignment student status').lean();
    const status = new Map(works.map(w => [`${w.assignment}:${w.student}`, w.status]));
    res.json({
      status: 'success',
      data: {
        homework: set.map(a => ({
          ...about(a),
          count: a.classified.numbers.length,
          students: a.assignedTo.filter(x => x.student).map(x => ({
            id: String(x.student._id),
            name: `${x.student.firstName || ''} ${x.student.lastName || ''}`.trim(),
            group: x.student.studentInfo?.group || '',
            status: status.get(`${a._id}:${x.student._id}`) || 'in_progress',
            score: x.status === 'graded' ? x.score : null
          }))
        }))
      }
    });
  } catch (error) {
    fail(res, error, 'loading the books');
  }
};

/** One student's book with the mark scheme's mark on every question. */
async function book(a, studentId) {
  const work = await workOf(a, studentId);
  const answers = answersOf(work);
  const rows = await chapterQuestions(a.classified.chapter, a.classified.numbers);
  const results = Object.fromEntries(rows.map(r => {
    const uid = String(r.q._id);
    const s = scheme(r.q, r.page, answers[uid]);
    return [uid, { auto: s.auto, score: final(work, uid, s.auto), max: r.q.marks, model: s.model, tip: s.tip }];
  }));
  return { work, rows, answers, results };
}

// @route GET /api/theory-quiz/teacher/classified-homework/:id/:studentId
const openBook = async (req, res) => {
  try {
    const a = await homework(req.params.id);
    if (!a || !entryOf(a, req.params.studentId)) return no(res, 404, 'That book is not available');
    const { work, rows, answers, results } = await book(a, req.params.studentId);
    return res.json({ status: 'success', data: { homework: about(a), items: rows.map(toSheet), answers, results, status: work.status, redo: work.redo, comment: work.comment, annotations: work.annotations, submittedAt: work.submittedAt } });
  } catch (error) {
    return fail(res, error, 'opening the book');
  }
};

const unit = (n) => Math.round(Math.min(1, Math.max(0, Number(n) || 0)) * 10000) / 10000;
const STICKERS = ['question', 'tick', 'cross', 'star'];
/** Stickers { q, type, x, y } and pen lines { q, type: 'pen', points } in fractions of their question. */
function cleanAnnotations(list_, ids) {
  return (Array.isArray(list_) ? list_ : []).slice(0, 600).flatMap(n => {
    if (!ids.has(n?.q)) return [];
    if (STICKERS.includes(n.type)) return [{ q: n.q, type: n.type, x: unit(n.x), y: unit(n.y) }];
    if (n.type !== 'pen' || !Array.isArray(n.points) || n.points.length < 2) return [];
    return [{ q: n.q, type: 'pen', points: n.points.slice(0, 400).map(p => [unit(p?.[0]), unit(p?.[1])]) }];
  });
}

// @route PUT /api/theory-quiz/teacher/classified-homework/:id/:studentId   { marks, annotations, comment, redo, action }
const saveMarking = async (req, res) => {
  try {
    const { studentId } = req.params;
    const a = await homework(req.params.id);
    if (!a || !entryOf(a, studentId)) return no(res, 404, 'That book is not available');
    const action = ['save', 'return', 'redo'].includes(req.body?.action) ? req.body.action : 'save';
    const { work, rows, results } = await book(a, studentId);
    if (work.status === 'in_progress') return no(res, 409, 'This student has not handed the book in yet');
    const ids = new Set(Object.keys(results));

    // only marks that differ from the mark scheme's are the teacher's own
    const marks = {};
    Object.entries(req.body.marks || {}).forEach(([uid, v]) => {
      if (!ids.has(uid) || v === null || v === '' || !Number.isFinite(Number(v))) return;
      const given = half(Math.min(results[uid].max, Math.max(0, Number(v))));
      if (given !== results[uid].auto) marks[uid] = given;
    });
    const redo = action === 'redo' ? [...new Set(req.body.redo || [])].filter(id => ids.has(id)) : [];
    if (action === 'redo' && !redo.length) return no(res, 400, 'Choose at least one question to send back');
    const comment = String(req.body.comment || '').trim().slice(0, 2000);
    const status = action === 'return' ? 'marked' : action === 'redo' ? 'redo' : work.status;
    const lost = rows.flatMap(({ q, page }) => {
      const uid = String(q._id);
      const given = uid in marks ? marks[uid] : results[uid].auto;
      return given < results[uid].max ? [{ number: page.n, chapter: a.classified.chapter, topic: q.topic || '', score: given, max: results[uid].max }] : [];
    });
    await ClassifiedWork.updateOne({ assignment: a._id, student: studentId }, {
      $set: { ...(action !== 'save' && { lost }), marks, redo: action === 'save' ? work.redo : redo, comment, status, annotations: cleanAnnotations(req.body.annotations, ids), ...(action !== 'save' && { markedAt: new Date() }) }
    });

    const score = half(Object.entries(results).reduce((n, [uid, r]) => n + (uid in marks ? marks[uid] : r.auto), 0));
    const entry = entryOf(a, studentId);
    const url = '/student-dashboard/work/assignments';
    if (action === 'return') {
      entry.status = 'graded';
      entry.score = Math.min(score, a.maxScore);
      entry.feedback = comment;
      entry.gradedDate = new Date();
      await a.save();
      notify([studentId], { type: 'hw_graded', title: 'Your Classified was marked', body: `${a.title}: ${entry.score}/${a.maxScore}`, url, dedupeKey: `graded:${a._id}:${studentId}:${Date.now()}` });
      try {
        const pts = calculateAssignmentPoints(entry.score, a.maxScore, entry.submissionDate || new Date(), a.dueDate);
        await awardPoints(studentId, { source: 'assignment', sourceId: a._id, title: a.title, basePoints: pts.base, bonusPoints: pts.bonusPoints, total: pts.total, onTime: pts.onTime });
      } catch (e) {
        console.error('Classified points error:', e.message);
      }
    } else if (action === 'redo') {
      entry.status = 'in_progress';
      entry.score = undefined;
      entry.feedback = comment;
      entry.gradedDate = new Date(); // "in progress" with a marking date is how the card knows it was sent back
      await a.save();
      notify([studentId], { type: 'hw_graded', title: 'Your Classified was sent back', body: `${a.title}: redo ${redo.length} question${redo.length === 1 ? '' : 's'}`, url, dedupeKey: `redo:${a._id}:${studentId}:${Date.now()}` });
    }
    return res.json({ status: 'success', data: { score, status } });
  } catch (error) {
    return fail(res, error, 'saving your marking');
  }
};

module.exports = { open, save, submit, chapters, chapterList, list, openBook, saveMarking };
