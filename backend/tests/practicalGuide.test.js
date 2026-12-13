const { sanitizeGuide } = require('../validators/studyGuide');
const practical = require('../data/practicalGuideDefault.json');
const { _internal } = require('../controllers/theoryQuizTeacherController');

describe('practical guidance document', () => {
  it('is a valid study-guide document, one chapter per application', () => {
    expect(sanitizeGuide(practical).error).toBeUndefined();
    expect(practical.chapters.map(c => c.key)).toEqual(['word', 'powerpoint', 'access', 'excel', 'sharepoint']);
    practical.chapters.forEach(c => expect(c.secs.length).toBeGreaterThan(1));
  });
});

describe('quiz grading setting', () => {
  it('keeps manual and falls back to auto', () => {
    expect(_internal.cleanSettings({ grading: 'manual' }).settings.grading).toBe('manual');
    expect(_internal.cleanSettings({ grading: 'nonsense' }).settings.grading).toBe('auto');
    expect(_internal.cleanSettings({}).settings.grading).toBe('auto');
  });
});
