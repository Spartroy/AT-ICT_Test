const StudyGuide = require('../models/StudyGuide');

describe('StudyGuide.getMain', () => {
  afterEach(() => jest.restoreAllMocks());

  it('loads each guide from its own document', () => {
    const find = jest.spyOn(StudyGuide, 'findOneAndUpdate').mockReturnValue(null);
    StudyGuide.getMain('practical');
    StudyGuide.getMain();
    expect(find.mock.calls.map(c => c[0])).toEqual([{ key: 'practical' }, { key: 'main' }]);
  });
});
