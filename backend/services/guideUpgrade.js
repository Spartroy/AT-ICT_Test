// A saved copy of the practical guidance hides later corrections to the book. Pages the teacher never changed
// (or that still carry the old unreadable tables) are therefore served from the current book; edited pages stay.
const crypto = require('crypto');
const { cleanString } = require('../validators/studyGuide');

const BROKEN_TABLE = 'Table from the PDF: tidy up the columns';

const canon = (v) => {
  if (typeof v === 'string') return cleanString(v);
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])]));
  return v;
};

const fingerprint = (sec) => crypto.createHash('sha1').update(JSON.stringify(canon(sec.blocks))).digest('hex').slice(0, 16);

const isBroken = (sec) => sec.blocks.some(b => b.t === 'table' && b.title === BROKEN_TABLE && b.head?.length === 1);

/** `old` maps a section id to the fingerprints of its earlier shipped versions. */
function upgradeGuide(content, book, old) {
  if (!content?.chapters) return content;
  const current = new Map(book.chapters.flatMap(c => c.secs.map(s => [s.id, s])));
  // Pages saved before guides listed their files take the book's list.
  const withFiles = (sec) => {
    const files = current.get(sec.id)?.blocks.find(b => b.t === 'ptask')?.files;
    if (!files || !sec.blocks.some(b => b.t === 'ptask' && b.files === undefined)) return sec;
    return { ...sec, blocks: sec.blocks.map(b => (b.t === 'ptask' && b.files === undefined ? { ...b, files } : b)) };
  };
  return {
    ...content,
    chapters: content.chapters.map(ch => ({
      ...ch,
      secs: ch.secs.map(sec => {
        const next = current.get(sec.id);
        return next && (isBroken(sec) || old[sec.id]?.includes(fingerprint(sec))) ? next : withFiles(sec);
      })
    }))
  };
}

module.exports = { upgradeGuide, fingerprint };
