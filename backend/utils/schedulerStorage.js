// Private file storage for the Content Scheduler. Files are drafts of unpublished posts, so they live outside any
// public folder and are only streamed by an auth-checked route, or through short-lived signed links (for <img> and
// plain downloads, which cannot send the Authorization header).
const crypto = require('crypto');
const path = require('path');

const root = () => path.resolve(process.env.SCHEDULER_FILES_DIR || path.join(__dirname, '..', 'private', 'scheduler'));

/** Absolute path for a stored relative path; null when it would leave the storage folder. */
function resolveSafe(rel) {
  const base = root();
  const full = path.resolve(base, rel);
  return full.startsWith(base + path.sep) ? full : null;
}

const secret = () => process.env.JWT_SECRET || 'fallback_jwt_secret_for_development';
const mac = (id, exp) => crypto.createHmac('sha256', secret()).update(`scheduler-file:${id}:${exp}`).digest('hex');

/** { exp, sig } good for `ttlSeconds`; verify with verifySignature(id, exp, sig). */
function sign(id, ttlSeconds = 6 * 3600, now = Date.now()) {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  return { exp, sig: mac(String(id), exp) };
}

function verifySignature(id, exp, sig, now = Date.now()) {
  const e = Number(exp);
  if (!Number.isFinite(e) || e * 1000 < now || typeof sig !== 'string') return false;
  const want = Buffer.from(mac(String(id), e));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** Relative API URL for a file record id, with a signature. */
const signedUrl = (id, opts) => { const { exp, sig } = sign(id, opts); return `/api/scheduler/files/${id}?exp=${exp}&sig=${sig}`; };

const CONTENT_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const contentTypeFor = (name) => CONTENT_TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream';

module.exports = { root, resolveSafe, sign, verifySignature, signedUrl, contentTypeFor };
