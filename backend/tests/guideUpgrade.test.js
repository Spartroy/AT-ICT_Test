const { upgradeGuide, fingerprint } = require('../services/guideUpgrade');
const book = require('../data/practicalGuideDefault.json');
const old = require('../data/practicalGuideOldPages.json');

const copy = () => JSON.parse(JSON.stringify(book));
const first = (g) => g.chapters[0].secs[0];

describe('saved copies of the practical guidance', () => {
  it('replaces untouched old pages and keeps the pages the teacher changed', () => {
    const saved = copy();
    first(saved).blocks = [{ id: 'x', t: 'psteps', items: [['An old step', '']] }];
    saved.chapters[0].secs[1].blocks = [{ id: 'y', t: 'psteps', items: [['My own wording', '']] }];
    const history = { ...old, [first(saved).id]: [fingerprint(first(saved))] };
    const out = upgradeGuide(saved, book, history);
    expect(first(out)).toEqual(first(book));
    expect(out.chapters[0].secs[1].blocks[0].items[0][0]).toBe('My own wording');
  });

  it('replaces a page that still has an unreadable table, even if edited', () => {
    const saved = copy();
    first(saved).blocks.push({ id: 'z', t: 'table', title: 'Table from the PDF: tidy up the columns', head: ['Row'], rows: [['a | b']] });
    expect(first(upgradeGuide(saved, book, old))).toEqual(first(book));
  });

  it('keeps lists from the editor', () => {
    const { cleanString } = require('../validators/studyGuide');
    expect(cleanString('<ul style="x"><li onclick="y">a</li></ul><div>b</div>')).toBe('<ul><li>a</li></ul><br>b');
  });
});
