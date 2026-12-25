// What a student should work on, week by week: skills behind the practical steps sent back, Classified questions that
// lost marks, and how long each practical guide or task took against the book time.
const PracticalProgress = require('../models/PracticalProgress');
const PracticalTime = require('../models/PracticalTime');
const ClassifiedWork = require('../models/ClassifiedWork');
const rules = require('./practicalTime');

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** One week of the raw records, grouped for reading. `minutesOf` gives a guide's book time. */
function summarise(start, { weak = [], books = [], times = [] }, minutesOf) {
  const from = new Date(start).getTime();
  const within = (at) => at && new Date(at).getTime() >= from && new Date(at).getTime() < from + WEEK;

  const skills = new Map();
  weak.filter(w => within(w.at)).forEach(w => {
    const key = `${w.guide}:${w.skill || w.step}`;
    const s = skills.get(key) || { guide: w.guide, name: w.name || '', steps: [], fixed: true };
    s.steps.push(w.step);
    s.fixed = s.fixed && !!w.fixedAt;
    skills.set(key, s);
  });

  const topics = new Map();
  books.filter(b => within(b.markedAt)).forEach(b => (b.lost || []).forEach(q => {
    const key = `${q.chapter}:${q.topic}`;
    const t = topics.get(key) || { chapter: q.chapter, topic: q.topic, lost: 0, numbers: [] };
    t.lost += q.max - q.score;
    t.numbers.push(q.number);
    topics.set(key, t);
  }));

  return {
    skills: [...skills.values()],
    topics: [...topics.values()].sort((a, b) => b.lost - a.lost),
    times: times.flatMap(row => {
      const done = (row.runs || []).filter(r => within(r.at));
      return done.length ? [{ guide: row.guide, seconds: done[done.length - 1].seconds, tries: done.length, minutes: minutesOf(row.guide) }] : [];
    })
  };
}

/** The focus of each of the given weeks, in the same order. */
async function focusFor(studentId, weeks) {
  if (!weeks.length) return [];
  const [progress, books, times] = await Promise.all([
    PracticalProgress.findOne({ student: studentId }).select('weak').lean(),
    ClassifiedWork.find({ student: studentId, markedAt: { $ne: null } }).select('lost markedAt').lean(),
    PracticalTime.find({ student: studentId }).select('guide runs').lean()
  ]);
  let content = null;
  if (times.some(t => t.runs?.length)) content = await require('../controllers/practicalTimeController').liveGuide();
  const minutesOf = (guide) => (content ? rules.bookMinutes(content, guide) || 0 : 0);
  return weeks.map(start => summarise(start, { weak: progress?.weak || [], books, times }, minutesOf));
}

module.exports = { focusFor, summarise };
