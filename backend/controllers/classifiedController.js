// The Classified book as students practise it in Labs, one chapter at a time. Questions go out without answers;
// checking one marks it and returns the mark scheme, unless it is part of homework that is still to be marked.
const mongoose = require('mongoose');
const Assignment = require('../models/Assignment');
const ClassifiedWork = require('../models/ClassifiedWork');
const ClassifiedPractice = require('../models/ClassifiedPractice');
const TheoryQuestion = require('../models/TheoryQuestion');
const bank = require('../services/theoryQuiz/bank');
const { IN_BOOK, numberOf, printed, chapterQuestions, toSheet, mark, cleanAnswer, onlyInk, pack, unpack } = require('../services/classifiedBook');

const fail = (res, error, what) => {
  console.error(`Classified ${what} error:`, error);
  res.status(500).json({ status: 'error', message: `Server error ${what}` });
};

/** Is this question in one of the student's Classified homeworks that has not been marked yet? */
async function inOpenHomework(studentId, chapter, number) {
  const set = await Assignment.find({ 'assignedTo.student': studentId, isActive: true, 'classified.chapter': String(chapter), 'classified.numbers': number }).select('_id').lean();
  if (!set.length) return false;
  const marked = await ClassifiedWork.countDocuments({ student: studentId, assignment: { $in: set.map(a => a._id) }, status: { $in: ['marked', 'redo'] } });
  return marked < set.length;
}

/** Keeps one question of a student's own practice; `entry` null clears it. */
const keep = (studentId, chapter, uid, entry) => ClassifiedPractice.updateOne(
  { student: studentId, chapter: String(chapter) },
  entry ? { $set: { [`entries.${uid}`]: entry } } : { $unset: { [`entries.${uid}`]: 1 } },
  { upsert: true }
);

// @route GET /api/theory-quiz/student/classified
const listChapters = async (req, res) => {
  try {
    await bank.ensureBank();
    const rows = await TheoryQuestion.find(IN_BOOK).select('chapterKey qNo srcId').lean();
    const counts = rows.filter(r => printed(r.chapterKey, numberOf(r))).reduce((m, r) => ({ ...m, [r.chapterKey]: (m[r.chapterKey] || 0) + 1 }), {});
    const work = req.user ? await ClassifiedPractice.find({ student: req.user.id }).select('chapter entries').lean() : [];
    const solved = Object.fromEntries(work.map(w => [w.chapter, Object.values(w.entries || {}).filter(e => e?.result).length]));
    res.json({ status: 'success', data: { chapters: bank.chapters().filter(c => counts[c.key]).map(c => ({ key: c.key, n: c.n, title: c.title, count: counts[c.key], solved: solved[c.key] || 0 })) } });
  } catch (error) {
    fail(res, error, 'loading the chapters');
  }
};

// @route GET /api/theory-quiz/student/classified/:chapter
const getChapter = async (req, res) => {
  try {
    const rows = await chapterQuestions(req.params.chapter);
    const work = req.user ? await ClassifiedPractice.findOne({ student: req.user.id, chapter: String(req.params.chapter) }).lean() : null;
    const saved = Object.fromEntries(Object.entries(work?.entries || {}).map(([uid, e]) => [uid, { answer: unpack(e.answer), ...(e.result && { result: e.result }) }]));
    res.json({ status: 'success', data: { items: rows.map(toSheet), saved } });
  } catch (error) {
    fail(res, error, 'loading the chapter');
  }
};

// @route PUT /api/theory-quiz/student/classified/:chapter   { id, answer }   (answer null: start the question again)
const saveAnswer = async (req, res) => {
  try {
    const { id, answer } = req.body || {};
    const chapter = String(req.params.chapter);
    const there = mongoose.isValidObjectId(id) && await TheoryQuestion.exists({ ...IN_BOOK, _id: id, chapterKey: chapter });
    if (!there) return res.status(404).json({ status: 'error', message: 'That question is no longer in the book' });
    await keep(req.user.id, chapter, String(id), answer ? { answer: pack(cleanAnswer(answer)) } : null);
    return res.json({ status: 'success' });
  } catch (error) {
    return fail(res, error, 'saving your answer');
  }
};

// @route POST /api/theory-quiz/student/classified/check   { id, answer: { lines, ticks, chosen } }
const checkAnswer = async (req, res) => {
  try {
    const { id, answer } = req.body || {};
    const q = mongoose.isValidObjectId(id) ? await TheoryQuestion.findOne({ ...IN_BOOK, _id: id }).lean() : null;
    const page = q && printed(q.chapterKey, numberOf(q));
    if (!page) return res.status(404).json({ status: 'error', message: 'That question is no longer in the book' });
    if (req.user && await inOpenHomework(req.user.id, q.chapterKey, page.n)) {
      return res.status(403).json({ status: 'error', message: 'This question is in your homework. Its answer opens once your teacher has marked it.' });
    }
    const clean = cleanAnswer(answer);
    const grade = onlyInk(clean) ? { handwritten: true, awarded: 0, max: q.marks, final: false } : mark(q, page, clean);
    const result = { grade, model: q.model || '', tip: q.tip || '' };
    if (req.user) await keep(req.user.id, q.chapterKey, String(q._id), { answer: pack(clean), result });
    return res.json({ status: 'success', data: result });
  } catch (error) {
    return fail(res, error, 'checking your answer');
  }
};

module.exports = { listChapters, getChapter, saveAnswer, checkAnswer };
