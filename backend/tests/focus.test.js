const { summarise } = require('../services/focus');

test('a week shows the skills sent back, the topics that lost marks and the last time of each guide', () => {
  const got = summarise('2026-12-21', {
    weak: [
      { guide: 'word-cg1', step: 3, skill: 'word.font.bold', name: 'Bold', at: '2026-12-22' },
      { guide: 'word-cg1', step: 5, skill: 'word.font.bold', name: 'Bold', at: '2026-12-22', fixedAt: '2026-12-23' },
      { guide: 'word-cg1', step: 9, name: 'Old', at: '2026-12-10' }
    ],
    books: [{ markedAt: '2026-12-24', lost: [{ chapter: '1', topic: 'Interfaces', number: 4, score: 1, max: 4 }] }],
    times: [{ guide: 'word-cg1', runs: [{ seconds: 900, at: '2026-12-21' }, { seconds: 700, at: '2026-12-26' }] }, { guide: 'word-ht1', runs: [{ seconds: 5, at: '2026-11-01' }] }]
  }, () => 20);
  expect(got.skills).toEqual([{ guide: 'word-cg1', name: 'Bold', steps: [3, 5], fixed: false }]);
  expect(got.topics).toEqual([{ chapter: '1', topic: 'Interfaces', lost: 3, numbers: [4] }]);
  expect(got.times).toEqual([{ guide: 'word-cg1', seconds: 700, tries: 2, minutes: 20 }]);
});
