const focus = require('../services/liveFocus');
const jitsi = require('../services/jitsi');

describe('events a student browser may report', () => {
  const now = Date.parse('2026-12-20T10:00:00Z');

  it('keeps known types and drops unknown ones', () => {
    const out = focus.cleanEvents([{ type: 'tab_hidden', at: now }, { type: 'format_disk', at: now }, null, { type: 'camera_off', at: now }], now);
    expect(out.map(e => e.type)).toEqual(['tab_hidden', 'camera_off']);
  });

  it('uses the server clock when the student clock is far off', () => {
    const [future] = focus.cleanEvents([{ type: 'tab_hidden', at: now + 3600e3 }], now);
    const [old] = focus.cleanEvents([{ type: 'tab_hidden', at: now - 3600e3 }], now);
    expect(future.at.getTime()).toBe(now);
    expect(old.at.getTime()).toBe(now);
  });

  it('keeps a believable time and clamps the duration', () => {
    const [e] = focus.cleanEvents([{ type: 'returned', at: now - 5000, durationMs: 99 * 3600e3 }], now);
    expect(e.at.getTime()).toBe(now - 5000);
    expect(e.durationMs).toBe(4 * 3600e3);
    expect(focus.cleanEvents([{ type: 'returned', durationMs: -5 }], now)[0].durationMs).toBe(0);
  });

  it('caps one request at a batch', () => {
    const many = Array.from({ length: 100 }, () => ({ type: 'camera_on' }));
    expect(focus.cleanEvents(many, now)).toHaveLength(focus.MAX_BATCH);
    expect(focus.cleanEvents('nope', now)).toEqual([]);
  });
});

describe('what the teacher sees for a student', () => {
  const now = Date.parse('2026-12-20T10:00:00Z');
  const seen = (over = {}) => ({ lastSeen: new Date(now - 3000), inRoom: true, hidden: false, focused: true, fullscreen: true, ...over });

  it('is focused when everything is fine', () => expect(focus.statusOf(seen(), now)).toBe('focused'));
  it('is offline with no recent heartbeat', () => {
    expect(focus.statusOf(null, now)).toBe('offline');
    expect(focus.statusOf(seen({ lastSeen: new Date(now - 60000) }), now)).toBe('offline');
  });
  it('is away when the tab is hidden or the window lost focus', () => {
    expect(focus.statusOf(seen({ hidden: true }), now)).toBe('away');
    expect(focus.statusOf(seen({ focused: false }), now)).toBe('away');
  });
  it('is windowed when full screen was left, but not when the browser cannot do full screen', () => {
    expect(focus.statusOf(seen({ fullscreen: false }), now)).toBe('windowed');
    expect(focus.statusOf(seen({ fullscreen: null }), now)).toBe('focused');
  });
  it('is in the lobby before the room is open', () => expect(focus.statusOf(seen({ inRoom: false }), now)).toBe('lobby'));
});

describe('fouls and time away', () => {
  it('counts only fouls, and adds up the time returned from', () => {
    const events = [
      { type: 'entered' }, { type: 'tab_hidden' }, { type: 'returned', durationMs: 4000 },
      { type: 'fullscreen_exit' }, { type: 'returned', durationMs: 6000 }, { type: 'camera_off' }
    ];
    expect(focus.summarise(events)).toEqual({ fouls: 2, awayMs: 10000 });
  });
});

describe('Jitsi rooms', () => {
  it('reads a public room link', () => {
    expect(jitsi.parseRoom('https://meet.jit.si/ATICT-A-3f9c2b7e1a')).toMatchObject({ domain: 'meet.jit.si', room: 'ATICT-A-3f9c2b7e1a' });
  });
  it('reads a JaaS link with its app id', () => {
    expect(jitsi.parseRoom('https://8x8.vc/vpaas-magic-cookie-abc/Room1')).toMatchObject({ domain: '8x8.vc', room: 'vpaas-magic-cookie-abc/Room1', appId: 'vpaas-magic-cookie-abc' });
  });
  it('refuses Zoom, Meet, plain http and junk', () => {
    ['https://zoom.us/j/123', 'https://meet.google.com/abc-defg-hij', 'http://meet.jit.si/Room', 'https://meet.jit.si/', 'nope', ''].forEach(u => expect(jitsi.parseRoom(u)).toBeNull());
  });
  it('makes a public room when JaaS is not set up', () => {
    expect(jitsi.roomUrl('A', 'abc')).toBe('https://meet.jit.si/ATICT-A-abc');
  });
  it('gives the embed what it needs, with no token on the public server', () => {
    const e = jitsi.embedFor('https://meet.jit.si/Room1', { _id: 'u1', firstName: 'Sara', lastName: 'Ali' });
    expect(e).toMatchObject({ domain: 'meet.jit.si', room: 'Room1', scriptUrl: 'https://meet.jit.si/external_api.js', displayName: 'Sara Ali' });
    expect(e.jwt).toBeUndefined();
    expect(jitsi.embedFor('https://zoom.us/j/1', {})).toBeNull();
  });
});
