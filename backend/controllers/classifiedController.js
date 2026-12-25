// The Classified book as students practise it in Labs, one chapter at a time. Questions go out without answers;
// checking one marks it and returns the mark scheme, unless it is part of homework that is still to be marked.
const mongoose = require('mongoose');
const Assignment = require('../models/Assignment');
const ClassifiedWork = require('../models/ClassifiedWork');
const TheoryQuestion = require('../models/TheoryQuestion');
const bank = require('../services/theoryQuiz/bank');
const { IN_BOOK, numberOf, printed, chapterQuestions, toSheet, mark } = require('../services/classifiedBook');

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

// @route GET /api/theory-quiz/student/classified
const listChapters = async (req, res) => {
  try {
    await bank.ensureBank();
    const rows = await TheoryQuestion.find(IN_BOOK).select('chapterKey qNo srcId').lean();
    const counts = rows.filter(r => printed(r.chapterKey, numberOf(r))).reduce((m, r) => ({ ...m, [r.chapterKey]: (m[r.chapterKey] || 0) + 1 }), {});
    res.json({ status: 'success', data: { chapters: bank.chapters().filter(c => counts[c.key]).map(c => ({ key: c.key, n: c.n, title: c.title, count: counts[c.key] })) } });
  } catch (error) {
    fail(res, error, 'loading the chapters');
  }
};

// @route GET /api/theory-quiz/student/classified/:chapter
const getChapter = async (req, res) => {
  try {
    const rows = await chapterQuestions(req.params.chapter);
    res.json({ status: 'success', data: { items: rows.map(toSheet) } });
  } catch (error) {
    fail(res, error, 'loading the chapter');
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
    return res.json({ status: 'success', data: { grade: mark(q, page, answer || {}), model: q.model || '', tip: q.tip || '' } });
  } catch (error) {
    return fail(res, error, 'checking your answer');
  }
};

module.exports = { listChapters, getChapter, checkAnswer };
