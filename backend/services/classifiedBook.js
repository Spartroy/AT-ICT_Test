// The printed Classified (data/classifiedBook.json, see scripts/buildClassifiedBook.py) joined to the quiz bank's
// mark scheme by chapter and question number, and the marking of what a student wrote on a printed page.
const TheoryQuestion = require('../models/TheoryQuestion');
const bank = require('./theoryQuiz/bank');
const { toItem } = require('./theoryQuiz/generator');
const { gradeItem, itemScore } = require('./theoryQuiz/grader');
const book = require('../data/classifiedBook.json');

const IN_BOOK = { source: 'classified', hidden: { $ne: true } };
/** "Q12" → 12, the number printed in the book. */
const numberOf = (q) => parseInt(String(q.qNo || q.srcId || '').split('q').pop().replace(/\D/g, ''), 10) || 0;
// the site splits the book's chapter 6 into "6a" and "6b"; its numbering runs on through both
const printed = (chapter, number) => book.chapters.find(c => c.key === String(parseInt(chapter, 10)))?.questions.find(q => q.n === number);

/** A chapter's questions (optionally only the chosen numbers) in the book's order, each with its printed page. */
async function chapterQuestions(chapter, numbers) {
  await bank.ensureBank();
  const rows = await TheoryQuestion.find({ ...IN_BOOK, chapterKey: String(chapter) }).lean();
  const wanted = numbers?.length ? new Set(numbers) : null;
  return rows.sort((a, b) => numberOf(a) - numberOf(b)).flatMap(q => {
    const page = printed(q.chapterKey, numberOf(q));
    return page && (!wanted || wanted.has(page.n)) ? [{ q, page }] : [];
  });
}

/** What the page draws: the print, never the mark scheme. */
const toSheet = ({ q, page }) => ({ uid: String(q._id), number: page.n, page: page.page, marks: q.marks, type: q.type, blocks: page.blocks });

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
function mark(q, page, answer = {}) {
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

/** The mark scheme's mark for an answer, with the scheme itself. */
const scheme = (q, page, answer) => {
  const grade = mark(q, page, answer);
  return { grade, auto: itemScore(grade), model: q.model || '', tip: q.tip || '' };
};

/** Handwriting: strokes as the page draws them, within limits that keep a whole book far below a document's size. */
function cleanInk(ink) {
  let room = 12000; // points for one question
  const unit = (n) => Math.round(Math.min(1, Math.max(0, Number(n) || 0)) * 10000) / 10000;
  return (Array.isArray(ink) ? ink : []).slice(-600).flatMap(s => {
    if (!['pen', 'pencil', 'hl'].includes(s?.t) || !/^#[0-9a-f]{6}$/i.test(s.c) || !Array.isArray(s.p) || !s.p.length || room <= 0) return [];
    const p = s.p.slice(0, Math.min(1200, room)).map(pt => [unit(pt?.[0]), unit(pt?.[1])]);
    room -= p.length;
    return [{ t: s.t, c: s.c, w: Math.min(40, Math.max(0.5, Number(s.w) || 2)), p }];
  });
}
const inked = (ink) => (ink?.length ? { ink } : {});

/** Only the shapes the page sends are kept: keys like "3", "2.g0", "4.0.1", and short strings. */
function cleanAnswer(answer) {
  const pick = (from, keep, value) => Object.fromEntries(Object.entries(from && typeof from === 'object' ? from : {}).filter(([k]) => keep.test(k)).slice(0, 80).map(([k, v]) => [k, value(v)]));
  return {
    lines: pick(answer?.lines, /^\d{1,3}(\.g\d{1,2}|\.\d{1,3}\.\d{1,2})?$/, v => String(v ?? '').slice(0, 6000)),
    ticks: pick(answer?.ticks, /^\d{1,3}\.\d{1,3}$/, v => Math.max(0, Math.min(20, Number(v) || 0))),
    chosen: Array.isArray(answer?.chosen) ? answer.chosen.slice(0, 30).map(clip) : [],
    ...inked(cleanInk(answer?.ink))
  };
}
/** Is there handwriting and nothing typed or ticked? That cannot be marked automatically. */
const onlyInk = (a) => !!a?.ink?.length && !Object.values(a.lines || {}).some(v => String(v).trim()) && !Object.values(a.ticks || {}).some(Boolean) && !a.chosen?.length;
// MongoDB treats a dot in a key as a path, so answers are stored with "_" instead
const swap = (obj, from, to) => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k.split(from).join(to), v]));
const pack = (a) => ({ lines: swap(a.lines, '.', '_'), ticks: swap(a.ticks, '.', '_'), chosen: a.chosen || [], ...inked(a.ink) });
const unpack = (a) => (a ? { lines: swap(a.lines, '_', '.'), ticks: swap(a.ticks, '_', '.'), chosen: a.chosen || [], ...inked(a.ink) } : {});

module.exports = { IN_BOOK, numberOf, printed, chapterQuestions, toSheet, mark, scheme, cleanAnswer, onlyInk, pack, unpack };
