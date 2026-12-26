jest.mock('../models/TheoryQuestion', () => ({ find: jest.fn(), findOne: jest.fn() }));
jest.mock('../services/theoryQuiz/bank', () => ({ ensureBank: jest.fn(), chapters: () => [] }));

const TheoryQuestion = require('../models/TheoryQuestion');
const { getChapter, checkAnswer } = require('../controllers/classifiedController');
const { mark, pack, unpack, cleanAnswer } = require('../services/classifiedBook');
const book = require('../data/classifiedBook.json');
const seed = require('../data/theoryBank.json');

const id = 'a'.repeat(24);
const bankQ = (chapter, n) => ({ ...seed.questions.find(q => q.chapter === chapter && q.qNo === `Q${n}`), _id: id, chapterKey: String(chapter) });
const page = (chapter, n) => book.chapters.find(c => c.key === String(chapter)).questions[n - 1];
const res = () => { const r = { status: jest.fn(() => r), json: jest.fn() }; return r; };
const lean = (v) => ({ lean: async () => v });
const inputs = (chapter, n) => page(chapter, n).blocks.map((b, i) => [b, i]).filter(([b]) => b.t === 'a').map(([, i]) => i);

test('every bank question has its printed page, with somewhere to answer', () => {
  seed.questions.forEach(q => {
    const printed = page(q.chapter, Number(q.qNo.slice(1)));
    expect(printed.n).toBe(Number(q.qNo.slice(1)));
    expect(printed.blocks.some(b => ['a', 'table', 'bank'].includes(b.t) || (b.t === 'p' && /\.{4,}|…{2,}/.test(b.runs.map(r => r[0]).join(''))))).toBe(true);
  });
});

test('the page is sent in the book\'s words without the mark scheme, and checking it marks it', async () => {
  const q = bankQ(1, 2);
  TheoryQuestion.find.mockReturnValue(lean([q]));
  const sent = res();
  await getChapter({ params: { chapter: '1' } }, sent);
  const [item] = sent.json.mock.calls[0][0].data.items;
  expect(item.blocks[0].runs[0][0]).toBe('Complete the following sentences using the most appropriate words from the list below.');
  expect(JSON.stringify(item)).not.toMatch(/answers|model/);

  TheoryQuestion.findOne.mockReturnValue(lean(q));
  const marked = res();
  const lines = Object.fromEntries(inputs(1, 2).map((i, k) => [i, q.items[k].answers[0]]));
  await checkAnswer({ body: { id, answer: { lines } } }, marked);
  const { grade } = marked.json.mock.calls[0][0].data;
  expect(grade.awarded).toBe(grade.max);
});

test('ticks on the printed table and tapped word bank choices are marked', () => {
  const tick = bankQ(1, 20);
  const table = page(1, 20).blocks.findIndex(b => b.t === 'table');
  const ticks = Object.fromEntries(tick.items.map((r, row) => [`${table}.${row}`, tick.columns.indexOf(r.answer) + 1]));
  expect(mark(tick, page(1, 20), { ticks }).awarded).toBe(tick.marks);

  const pick = bankQ(2, 3);
  expect(mark(pick, page(2, 3), { chosen: pick.answers }).awarded).toBe(pick.marks);
});

test('both halves of the Networks chapter find their printed pages', async () => {
  const halves = seed.questions.filter(q => q.chapter === 6);
  for (const key of ['6a', '6b']) {
    const mine = halves.filter(q => q.chapterKey === key).map(q => ({ ...q, _id: id }));
    expect(mine.length).toBeGreaterThan(0);
    TheoryQuestion.find.mockReturnValue(lean(mine));
    const sent = res();
    await getChapter({ params: { chapter: key } }, sent);
    expect(sent.json.mock.calls[0][0].data.items).toHaveLength(mine.length);
  }
});

test('dotted blanks inside a sentence are marked', () => {
  const q = bankQ(3, 22);
  const blanks = page(3, 22).blocks.flatMap((b, i) => (b.t === 'p' && /\.{4,}|…{2,}/.test(b.runs.map(r => r[0]).join('')) ? [`${i}.g0`] : []));
  expect(blanks).toHaveLength(q.items.length);
  const lines = Object.fromEntries(blanks.map((key, k) => [key, q.items[k].answers[0]]));
  expect(mark(q, page(3, 22), { lines }).awarded).toBe(q.marks);
});

test('an empty page scores nothing on every question', () => {
  seed.questions.forEach(q => {
    const n = Number(q.qNo.slice(1));
    expect(mark({ ...q, _id: id, chapterKey: String(q.chapter) }, page(q.chapter, n), {}).awarded).toBe(0);
  });
});

test('answers are kept in the shape the page sends them, with nothing else', () => {
  const sent = { lines: { 3: 'typed', '2.g0': 'blank', '4.0.1': 'cell', 'bad.key$': 'x' }, ticks: { '5.0': 2 }, chosen: ['Mouse'], extra: 1 };
  const clean = cleanAnswer(sent);
  expect(Object.keys(clean.lines).sort()).toEqual(['2.g0', '3', '4.0.1']);
  expect(Object.keys(pack(clean).lines).some(k => k.includes('.'))).toBe(false);
  expect(unpack(pack(clean))).toEqual(clean);
});

test('handwriting is kept with the answer, and is not marked as a blank answer', () => {
  const { onlyInk } = require('../services/classifiedBook');
  const ink = [{ t: 'pen', c: '#111111', w: 2, p: [[0.1, 2]] }, { t: 'spray', c: 'red', p: [] }];
  const clean = cleanAnswer({ ink });
  expect(clean.ink).toEqual([{ t: 'pen', c: '#111111', w: 2, p: [[0.1, 1]] }]);
  expect(unpack(pack(clean)).ink).toEqual(clean.ink);
  expect(onlyInk(clean)).toBe(true);
  expect(onlyInk(cleanAnswer({ lines: { 1: 'typed' }, ink }))).toBe(false);
});
