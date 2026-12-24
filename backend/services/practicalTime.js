// Timing rules for the practical guides and tasks. Pure functions, so they can be unit-tested.
const MAX_PAUSES = 2;
const FLOOR = 0.2; // a time under this share of the book's minutes is too fast to be real, so it is not ranked
const STALE_MS = 12 * 60 * 60 * 1000; // a timer left running this long is forgotten

/** "word-cg2" → { app: 'word', kind: 'guide', number: 2, section: 'p-word-cg2' }, or null. */
function parseGuide(id) {
  const m = /^(word|powerpoint|access|excel|sharepoint)-(cg|ht)(\d{1,2})$/.exec(String(id || ''));
  return m ? { app: m[1], kind: m[2] === 'cg' ? 'guide' : 'task', number: Number(m[3]), section: `p-${m[0]}` } : null;
}

/** The minutes printed on the task, from the guide document students read. null when there is no such task. */
function bookMinutes(doc, id) {
  const g = parseGuide(id);
  if (!g) return null;
  for (const ch of doc?.chapters || []) {
    const sec = ch.secs.find(s => s.id === g.section);
    if (sec) return Number(sec.blocks.find(b => b.t === 'ptask')?.minutes) || 0;
  }
  return null;
}

const elapsedMs = (run, now = Date.now()) => Math.max(0, now - new Date(run.startedAt).getTime() - (run.pausedMs || 0) - (run.pausedAt ? now - new Date(run.pausedAt).getTime() : 0));

/** What the student's timer shows. */
function timerView(run, now = Date.now()) {
  if (!run || !run.startedAt) return { state: 'idle', seconds: 0, pausesLeft: MAX_PAUSES };
  const pausesLeft = Math.max(0, MAX_PAUSES - (run.pauses || 0));
  if (run.seconds != null) return { state: 'finished', seconds: run.seconds, pausesLeft };
  if (now - new Date(run.startedAt).getTime() > STALE_MS) return { state: 'idle', seconds: 0, pausesLeft: MAX_PAUSES };
  return { state: run.pausedAt ? 'paused' : 'running', seconds: Math.floor(elapsedMs(run, now) / 1000), pausesLeft };
}

/** The next timer after `action`, or { error }. */
function step(run, action, now = Date.now()) {
  const { state, pausesLeft } = timerView(run, now);
  if (action === 'reset') return { run: null };
  if (action === 'start') {
    if (state !== 'idle') return { error: 'The timer is already going' };
    return { run: { startedAt: new Date(now), pausedAt: null, pausedMs: 0, pauses: 0, seconds: null } };
  }
  const base = { startedAt: run?.startedAt, pausedAt: run?.pausedAt || null, pausedMs: run?.pausedMs || 0, pauses: run?.pauses || 0, seconds: null };
  const resumed = () => (base.pausedAt ? { ...base, pausedAt: null, pausedMs: base.pausedMs + (now - new Date(base.pausedAt).getTime()) } : base);
  if (action === 'pause') {
    if (state !== 'running') return { error: 'The timer is not running' };
    if (!pausesLeft) return { error: `You have used your ${MAX_PAUSES} pauses` };
    return { run: { ...base, pausedAt: new Date(now), pauses: base.pauses + 1 } };
  }
  if (action === 'resume') {
    if (state !== 'paused') return { error: 'The timer is not paused' };
    return { run: resumed() };
  }
  if (action === 'finish') {
    if (state !== 'running' && state !== 'paused') return { error: 'Start the timer first' };
    const done = resumed();
    return { run: { ...done, seconds: Math.max(1, Math.round(elapsedMs(done, now) / 1000)) } };
  }
  return { error: 'Unknown timer action' };
}

const ranks = (seconds, minutes) => seconds >= Math.round((minutes || 0) * 60 * FLOOR);

/** Grade against classmates: the share of the others this time beats. Equal times share a rank. */
function standing(times, mine) {
  const total = times.length;
  if (mine == null || !total) return null;
  const rank = times.filter(t => t < mine).length + 1;
  const beat = total > 1 ? times.filter(t => t > mine).length / (total - 1) : 1;
  const grade = beat >= 0.9 || rank === 1 ? 'A*' : beat >= 0.75 ? 'A' : beat >= 0.5 ? 'B' : beat >= 0.25 ? 'C' : 'D';
  return { rank, total, grade };
}

// Saudi Arabia, the UAE, Qatar, Kuwait, Bahrain and Oman
const GULF_CODES = ['+966', '+971', '+974', '+965', '+973', '+968'];
const isGulfNumber = (international) => GULF_CODES.some(c => String(international || '').startsWith(c));

module.exports = { MAX_PAUSES, parseGuide, bookMinutes, timerView, step, ranks, standing, isGulfNumber };

/** The items a guide asks students to upload, as listed on its title card. */
function requiredFiles(content, guide) {
  const sec = content?.chapters?.flatMap(c => c.secs).find(s => s.id === `p-${guide}`);
  const files = sec?.blocks.find(b => b.t === 'ptask')?.files?.filter(Boolean) || [];
  return files.length ? files : ['Evidence document'];
}
module.exports.requiredFiles = requiredFiles;
