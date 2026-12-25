jest.mock('../models/Assignment', () => ({ findOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/ClassifiedWork', () => ({ findOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/TheoryQuestion', () => ({ find: jest.fn() }));
jest.mock('../services/theoryQuiz/bank', () => ({ ensureBank: jest.fn(), chapters: () => [] }));
jest.mock('../services/notifications', () => ({ notify: jest.fn() }));
jest.mock('../utils/pointsHelper', () => ({ calculateAssignmentPoints: () => ({}), awardPoints: jest.fn() }));

const Assignment = require('../models/Assignment');
const ClassifiedWork = require('../models/ClassifiedWork');
const TheoryQuestion = require('../models/TheoryQuestion');
const h = require('../controllers/classifiedHomeworkController');
const seed = require('../data/theoryBank.json');

const aid = 'a'.repeat(24);
const sid = 'b'.repeat(24);
const qid = 'c'.repeat(24);
const q = { ...seed.questions.find(x => x.chapter === 1 && x.qNo === 'Q1'), _id: qid, chapterKey: '1' };
const res = () => { const r = { status: jest.fn(() => r), json: jest.fn() }; return r; };
const lean = (v) => ({ lean: async () => v });
const sent = (r) => r.json.mock.calls[0][0];

let entry;
let work;
beforeEach(() => {
  jest.clearAllMocks();
  entry = { student: sid, status: 'assigned' };
  work = null;
  Assignment.findOne.mockImplementation(async () => ({ _id: aid, title: 'Classified', maxScore: q.marks, dueDate: new Date('2030-01-01'), classified: { chapter: '1', numbers: [1] }, assignedTo: [entry], save: jest.fn() }));
  ClassifiedWork.findOne.mockImplementation(() => lean(work));
  TheoryQuestion.find.mockReturnValue(lean([q]));
});

const student = (body) => ({ params: { id: aid }, user: { id: sid }, body });

test('a student sees no mark scheme before the book is returned, and cannot write after handing in', async () => {
  const r = res();
  await h.open(student(), r);
  expect(sent(r).data.results).toEqual({});
  expect(JSON.stringify(sent(r).data)).not.toContain('model');

  work = { status: 'submitted', answers: {}, marks: {}, redo: [], annotations: [] };
  const late = res();
  await h.save(student({ id: qid, answer: { lines: { 1: 'x' } } }), late);
  expect(late.status).toHaveBeenCalledWith(409);
  expect(ClassifiedWork.updateOne).not.toHaveBeenCalled();
});

test('returning a book gives the teacher\'s mark over the mark scheme\'s', async () => {
  work = { status: 'submitted', answers: {}, marks: {}, redo: [], annotations: [] };
  const r = res();
  await h.saveMarking({ params: { id: aid, studentId: sid }, body: { action: 'return', marks: { [qid]: 99 }, comment: 'Good', annotations: [{ q: qid, type: 'question', x: 2, y: 0.5 }, { q: 'other', type: 'tick' }] } }, r);
  expect(sent(r).data).toEqual({ score: q.marks, status: 'marked' }); // clamped to what the question is out of
  expect(entry).toMatchObject({ status: 'graded', score: q.marks, feedback: 'Good' });
  expect(ClassifiedWork.updateOne.mock.calls[0][1].$set.annotations).toEqual([{ q: qid, type: 'question', x: 1, y: 0.5 }]);
});

test('a book stored with only its answers opens, and can still be written in', async () => {
  work = { answers: {} };
  const r = res();
  await h.open(student(), r);
  expect(sent(r).data).toMatchObject({ status: 'in_progress', redo: [] });

  const saved = res();
  await h.save(student({ id: qid, answer: { lines: { 1: 'more' } } }), saved);
  expect(saved.status).not.toHaveBeenCalled();
  expect(ClassifiedWork.updateOne.mock.calls[0][1].$setOnInsert).toEqual({ status: 'in_progress' });
});
