// Pure rules for the Content Scheduler (no database), so they can be unit tested.
const HOUR = 3600 * 1000;

const STATUSES = ['planned', 'posted', 'skipped'];
// planned -> posted or skipped; either can be undone back to planned. posted <-> skipped must go through planned.
const TRANSITIONS = { planned: ['posted', 'skipped'], posted: ['planned'], skipped: ['planned'] };
const canTransition = (from, to) => from === to || (TRANSITIONS[from] || []).includes(to);

/** Library types a post of this format may use. Proof posts are placeholders and cannot hold an item. */
const COMPATIBLE = { Reel: ['Reel', 'Motion'], Carousel: ['Carousel'], Single: ['Single'], Proof: [] };
const compatibleTypes = (format) => COMPATIBLE[format] || [];

/**
 * Swap rule: the new item must fit the post's format and must not already sit in another post.
 * Returns an error message or null. The old item needs no handling: an item is "in the Bank" simply when no post points at it.
 */
function validateSwap(post, item, usedBy) {
  if (!item) return 'That library item does not exist';
  if (!compatibleTypes(post.format).includes(item.itemType)) {
    return post.format === 'Proof' ? 'Proof posts are placeholders and cannot hold an item' : `A ${post.format} post needs a ${compatibleTypes(post.format).join(' or ')} item`;
  }
  if (usedBy && usedBy.n !== post.n) return `${item.itemId} is already scheduled in post ${usedBy.n}`;
  return null;
}

/** A new date must be valid and not in the past, unless the post is already posted (history may be corrected). */
function validateReschedule(post, newDate, now = new Date()) {
  const d = new Date(newDate);
  if (Number.isNaN(d.getTime())) return 'That date and time is not valid';
  if (post.status !== 'posted' && d.getTime() < now.getTime() - 60 * 1000) return 'That time is in the past';
  return null;
}

/** Other planned or posted posts within `hours` of `date`. */
function findConflicts(posts, n, date, hours = 3) {
  const t = new Date(date).getTime();
  return posts.filter(p => p.n !== n && p.status !== 'skipped' && Math.abs(new Date(p.scheduledFor).getTime() - t) < hours * HOUR);
}

/** The next post still to publish: the earliest planned one (it may be overdue). */
function upNext(posts) {
  return posts.filter(p => p.status === 'planned').sort((a, b) => new Date(a.scheduledFor) - new Date(b.scheduledFor))[0] || null;
}

/** True when a flagged, unresolved item is scheduled within `hours` from now (a red banner on the Up next bar). */
function warnsSoon(post, item, now = new Date(), hours = 48) {
  if (!item || !item.warning || item.warningResolved?.at || post.status !== 'planned') return false;
  const t = new Date(post.scheduledFor).getTime();
  return t <= now.getTime() + hours * HOUR;
}

module.exports = { STATUSES, canTransition, compatibleTypes, validateSwap, validateReschedule, findConflicts, upNext, warnsSoon };
