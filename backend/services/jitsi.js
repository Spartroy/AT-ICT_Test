/**
 * Jitsi rooms for classes held inside the website.
 * Works with the free public server (meet.jit.si). If JaaS keys are set (JAAS_APP_ID, JAAS_KID, JAAS_PRIVATE_KEY),
 * rooms are made on 8x8.vc and everyone gets a signed token, so the teacher is the moderator and there is no time limit.
 */
const jwt = require('jsonwebtoken');

const PUBLIC_DOMAIN = 'meet.jit.si';
const JAAS_DOMAIN = '8x8.vc';
const jaas = () => {
  const { JAAS_APP_ID: appId, JAAS_KID: kid, JAAS_PRIVATE_KEY: key } = process.env;
  return appId && kid && key ? { appId, kid, key: key.replace(/\\n/g, '\n') } : null;
};

/** The hosts an in-site class may use. */
const allowedHosts = () => [PUBLIC_DOMAIN, JAAS_DOMAIN, ...(process.env.JITSI_DOMAIN ? [process.env.JITSI_DOMAIN] : [])];

/** Splits a Jitsi link into what the embed needs. Returns null when it is not a Jitsi room. */
function parseRoom(url) {
  let u;
  try { u = new URL(String(url || '')); } catch { return null; }
  if (u.protocol !== 'https:' || !allowedHosts().includes(u.hostname)) return null;
  const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (u.hostname === JAAS_DOMAIN) {
    if (parts.length < 2) return null; // 8x8.vc/<appId>/<room>
    return { domain: JAAS_DOMAIN, room: `${parts[0]}/${parts[1]}`, appId: parts[0], name: parts[1] };
  }
  if (!parts.length) return null;
  return { domain: u.hostname, room: parts[0], name: parts[0] };
}

/** A fresh room link: on JaaS when it is set up, otherwise on the public server. */
function roomUrl(tag, random) {
  const g = jaas();
  return g ? `https://${JAAS_DOMAIN}/${g.appId}/ATICT-${tag}-${random}` : `https://${PUBLIC_DOMAIN}/ATICT-${tag}-${random}`;
}

/** What the browser needs to open the room. `user` is the person joining; teachers get moderator rights. */
function embedFor(url, user, { moderator = false } = {}) {
  const room = parseRoom(url);
  if (!room) return null;
  const embed = { domain: room.domain, room: room.room, scriptUrl: room.appId ? `https://${JAAS_DOMAIN}/${room.appId}/external_api.js` : `https://${room.domain}/external_api.js`, displayName: `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Student' };
  const g = jaas();
  if (g && room.appId && room.appId === g.appId) {
    const now = Math.floor(Date.now() / 1000);
    embed.jwt = jwt.sign({
      aud: 'jitsi', iss: 'chat', sub: g.appId, room: room.name,
      iat: now, nbf: now - 10, exp: now + 6 * 3600,
      context: {
        user: { id: String(user._id), name: embed.displayName, moderator: moderator ? 'true' : 'false' },
        features: { recording: 'false', livestreaming: 'false', transcription: 'false', 'outbound-call': 'false' }
      }
    }, g.key, { algorithm: 'RS256', header: { kid: g.kid, typ: 'JWT' } });
  }
  return embed;
}

module.exports = { PUBLIC_DOMAIN, JAAS_DOMAIN, parseRoom, roomUrl, embedFor, allowedHosts };
