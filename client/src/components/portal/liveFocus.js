// Words for what a student's browser reports during an in-site class.

export const EVENT_LABEL = {
  tab_hidden: 'Switched to another tab or minimised',
  window_blur: 'Clicked away from the class window',
  fullscreen_exit: 'Left full screen',
  duplicate_tab: 'Tried to open the class a second time',
  entered: 'Entered the room',
  returned: 'Came back to the class',
  left_room: 'Left the room',
  camera_on: 'Turned camera on',
  camera_off: 'Turned camera off',
  mic_on: 'Unmuted',
  mic_off: 'Muted',
  screen_share_on: 'Started sharing screen',
  screen_share_off: 'Stopped sharing screen',
  hand_raised: 'Raised hand',
  hand_lowered: 'Lowered hand'
};

export const FOUL_TYPES = ['tab_hidden', 'window_blur', 'fullscreen_exit', 'duplicate_tab'];

export const STATUS_LABEL = {
  focused: 'Focused',
  windowed: 'Not full screen',
  away: 'Away',
  lobby: 'Not in room',
  offline: 'Offline'
};

/** 4s · 2m 10s · 1h 5m */
export function fmtAway(ms) {
  const s = Math.round((ms || 0) / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export const fmtClock = (d) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
