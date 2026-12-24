const t = require('../services/practicalTime');
const doc = require('../data/practicalGuideDefault.json');

const at = (min) => Date.UTC(2026, 0, 1, 10, min);
const go = (run, action, min) => t.step(run, action, at(min)).run;

describe('practical timer', () => {
  it('leaves the paused time out and allows two pauses only', () => {
    let run = go(null, 'start', 0);
    run = go(run, 'pause', 5);
    run = go(run, 'resume', 15);
    run = go(run, 'pause', 20);
    run = go(run, 'resume', 21);
    expect(t.step(run, 'pause', at(22)).error).toMatch(/2 pauses/);
    run = go(run, 'finish', 30);
    expect(t.timerView(run, at(99))).toEqual({ state: 'finished', seconds: 19 * 60, pausesLeft: 0 });
  });

  it('refuses actions that do not fit the state', () => {
    expect(t.step(null, 'finish', at(0)).error).toBeTruthy();
    expect(t.step(go(null, 'start', 0), 'start', at(1)).error).toBeTruthy();
    expect(t.step(go(null, 'start', 0), 'reset', at(1))).toEqual({ run: null });
  });

  it('grades against classmates', () => {
    const times = [100, 200, 300, 400, 500];
    expect(times.map(x => t.standing(times, x).grade)).toEqual(['A*', 'A', 'B', 'C', 'D']);
    expect(t.standing([250], 250)).toEqual({ rank: 1, total: 1, grade: 'A*' });
    expect(t.standing([], null)).toBeNull();
  });

  it('knows the book minutes and ignores impossible times', () => {
    expect(t.bookMinutes(doc, 'word-ht2')).toBe(40);
    expect(t.bookMinutes(doc, 'word-ht99')).toBeNull();
    expect(t.ranks(60, 40)).toBe(false);
    expect(t.ranks(900, 40)).toBe(true);
  });

  it('spots Gulf phone numbers', () => {
    expect(t.isGulfNumber('+966 501234567')).toBe(true);
    expect(t.isGulfNumber('+20 1012345678')).toBe(false);
  });
});
