// The Classified book as students solve it in Labs, one chapter at a time. The wording, tables and answer lines are
// the printed book's (data/classifiedBook.json, see scripts/buildClassifiedBook.py); the mark scheme is the quiz
// bank's, matched by chapter and question number. Answers only come back once a question is checked.
const mongoose = require('mongoose');
const TheoryQuestion = require('../models/TheoryQuestion');
const bank = require('../services/theoryQuiz/bank');
const { toItem } = require('../services/theoryQuiz/generator');
const { gradeItem } = require('../services/theoryQuiz/grader');
const book = require('../data/classifiedBook.json');

const fail = (res, error, what) => {
  console.error(`Classified ${what} error:`, error);
  res.status(500).json({ status: 'error', message: `Server error ${what}` });
};

const IN_BOOK = { source: 'classified', hidden: { $ne: true } };
/** "Q12" → 12, the number printed in the book. */
const numberOf = (q) => parseInt(String(q.qNo || q.srcId || '').split('q').pop().replace(/\D/g, ''), 10) || 0;
// the site splits the book's chapter 6 into "6a" and "6b"; its numbering runs on through both
const printed = (chapter, number) => book.chapters.find(c => c.key === String(parseInt(chapter, 10)))?.questions.find(q => q.n === number);

const clip = (x) => String(x ?? '').trim().slice(0, 6000);
// The dotted blanks printed inside a sentence; the page draws a box for each (ClassifiedQuestion.jsx splits the same way)
const GAP = /(?:…{2,}|\.{4,})[.…]*/g;
const partOf = (block) => (block.runs[0]?.[0].match(/^\s*\(([a-z]|[ivx]+)\)/) || [])[1];

/** What the student put on the page, in the order it is printed, each with the (a)/(b) part it sits under. */
function written(page, answer) {
  const lines = [];
  const tables = [];
  const gaps = [];
  let part = '';
  page.blocks.forEach((b, i) => {
    if (b.t === 'p') {
      part = partOf(b) || part;
      const found = b.runs.flatMap(([text]) => text.match(GAP) || []);
      found.forEach((_, k) => {
        const blank = { part, text: clip(answer.lines?.[`${i}.g${k}`]) };
        gaps.push(blank);
        lines.push(blank);
      });
    }
    if (b.t === 'a') lines.push({ part, text: clip(answer.lines?.[i]) });
    if (b.t !== 'table') return;
    const ticks = b.head.some(h => h.includes('✓'));
    tables.push({
      part,
      head: b.head,
      rows: b.rows.map((row, r) => {
        const col = Number(answer.ticks?.[`${i}.${r}`]) || 0;
        const cells = row.map((cell, c) => (cell ? '' : clip(answer.lines?.[`${i}.${r}.${c}`]))).filter(Boolean);
        const said = ticks ? (col ? [row[0], b.head.length > 2 ? b.head[col] : ''] : []) : (cells.length ? [row[0], ...cells] : []);
        return { label: row[0], col, cells, text: said.filter(Boolean).join(' — ') };
      })
    });
  });
  return { lines, tables, gaps };
}

const bare = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Marks what was written on the printed page against the quiz bank's version of the question. */
function mark(q, page, answer) {
  const item = { ...toItem(q), uid: String(q._id) };
  const { lines, tables, gaps } = written(page, answer);
  const rows = tables.flatMap(t => t.rows.map(r => ({ ...r, head: t.head })));
  const typed = [...lines.map(l => l.text), ...rows.map(r => r.text)].filter(Boolean);
  const asWritten = () => gradeItem({ ...item, type: 'written', model: q.model }, typed.join('\n'));
  const chosen = Array.isArray(answer.chosen) ? answer.chosen.slice(0, 30).map(clip) : [];

  if (item.type === 'pick') return gradeItem(item, [...new Set([...chosen, ...rows.filter(r => r.col).map(r => r.label), ...lines.map(l => l.text).filter(Boolean)])]);
  if (item.type === 'tf' && rows.length === item.items.length) return gradeItem(item, rows.map(r => (r.col ? /true/i.test(r.head[r.col]) : undefined)));
  if (item.type === 'tick' && rows.length === item.items.length) {
    return gradeItem(item, rows.map(r => (r.col ? item.columns.find(c => bare(r.head[r.col]).includes(bare(c))) || item.columns[r.col - 1] : '')));
  }
  if (item.type === 'fill' || item.type === 'match') {
    // only when the page has exactly one space per marked blank can they be matched up one to one
    const spaces = [gaps, lines, rows.map(r => ({ text: r.cells.join(' ') }))].find(list => list.length === item.items.length);
    return spaces ? gradeItem(item, spaces.map(s => s.text)) : asWritten();
  }
  if (item.type === 'multi') {
    return gradeItem(item, item.parts.map((p, i) => {
      const under = [...lines.filter(l => l.part === p.label).map(l => l.text), ...tables.filter(t => t.part === p.label).flatMap(t => t.rows.map(r => r.text))];
      return (under.length ? under.filter(Boolean).join('\n') : lines[i]?.text) || '';
    }));
  }
  if (item.type === 'written') return gradeItem(item, typed.join('\n'));
  return asWritten();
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
    await bank.ensureBank();
    const rows = await TheoryQuestion.find({ ...IN_BOOK, chapterKey: String(req.params.chapter) }).lean();
    const items = rows.sort((a, b) => numberOf(a) - numberOf(b)).flatMap(q => {
      const page = printed(q.chapterKey, numberOf(q));
      return page ? [{ uid: String(q._id), number: page.n, page: page.page, marks: q.marks, type: q.type, blocks: page.blocks }] : [];
    });
    res.json({ status: 'success', data: { items } });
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
    res.json({ status: 'success', data: { grade: mark(q, page, answer || {}), model: q.model || '', tip: q.tip || '' } });
  } catch (error) {
    fail(res, error, 'checking your answer');
  }
};

module.exports = { listChapters, getChapter, checkAnswer, mark };
