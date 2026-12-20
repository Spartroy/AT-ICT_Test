import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LogOut, Maximize, Minimize, ShieldAlert, Users, Square, Eye } from 'lucide-react';
import { loadJitsi } from '../../lib/jitsi';
import useClassGuard from './useClassGuard';
import LiveMonitor, { useFocusBoard } from './LiveMonitor';
import '../../styles/liveroom.css';

const exitFullscreen = () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };

/** Asks the student to accept the rules, then starts the class from their click (browsers only allow full screen from a click). */
export function LiveNotice({ session, error, busy, onJoin, onCancel }) {
  return createPortal(
    <div className="atp lrm lrm-modal" role="dialog" aria-modal="true" aria-labelledby="lrm-n-title">
      <div className="lrm-card">
        <span className="lrm-ic"><ShieldAlert size={22} aria-hidden="true" /></span>
        <h3 id="lrm-n-title">Before you join: {session.title}</h3>
        <p>This class runs inside the website and your focus is monitored so everyone can learn without distraction.</p>
        <ul>
          <li><Maximize size={16} aria-hidden="true" /> The class opens in <b>full screen</b>. Stay in it.</li>
          <li><Eye size={16} aria-hidden="true" /> Switching tabs, minimising, clicking into another window or leaving full screen is recorded as a <b>foul</b> and covers the class until you return.</li>
          <li><Users size={16} aria-hidden="true" /> Your teacher sees live whether you are in the class, your fouls, and when your camera or microphone changes.</li>
          <li><ShieldAlert size={16} aria-hidden="true" /> The class can only be open in one tab or device at a time.</li>
        </ul>
        {error && <p className="lrm-err" role="alert">{error}</p>}
        <div className="lrm-act">
          <button type="button" className="btn o" onClick={onCancel} disabled={busy}>Not now</button>
          <button type="button" className="btn p" onClick={onJoin} disabled={busy}>{busy ? 'Joining…' : 'I understand, join the class'}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

const CAUSE_TEXT = {
  tab_hidden: 'You switched to another tab or minimised the window.',
  window_blur: 'You clicked away from the class window.',
  fullscreen_exit: 'You left full screen.'
};

/**
 * The class, inside the site. Students are guarded (full screen, tab, focus, one tab only) and everything is logged;
 * the teacher gets the same room as moderator, with a live panel of who is focused.
 */
export default function LiveRoom({ session, embed, role, initialFouls = 0, onClose, onEnd }) {
  const teacher = role === 'teacher';
  const host = useRef(null);
  const apiRef = useRef(null);
  const joinedAt = useRef(0);
  const [inRoom, setInRoom] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [panel, setPanel] = useState(teacher);
  const [fs, setFs] = useState(!!document.fullscreenElement);
  const guard = useClassGuard({ sessionId: session.id, enabled: !teacher, inRoom, initialFouls });
  const { log } = guard;
  const board = useFocusBoard(session.id, { enabled: teacher, every: 8000 });
  const hot = (board.data?.students || []).filter(s => s.status === 'away' || s.status === 'windowed').length;
  const mountVideo = teacher || guard.gate === 'open';

  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  // The class itself
  useEffect(() => {
    if (!mountVideo || !host.current) return undefined;
    let dead = false;
    let api;
    loadJitsi(embed.scriptUrl).then((Jitsi) => {
      if (dead || !host.current) return;
      api = new Jitsi(embed.domain, {
        roomName: embed.room,
        parentNode: host.current,
        width: '100%',
        height: '100%',
        jwt: embed.jwt,
        userInfo: { displayName: embed.displayName },
        configOverwrite: {
          prejoinConfig: { enabled: false },
          prejoinPageEnabled: false,
          disableDeepLinking: true,
          startWithAudioMuted: !teacher,
          disableInviteFunctions: true,
          // Students can talk, show video, chat and raise a hand; they cannot share a screen or invite others
          toolbarButtons: teacher
            ? ['microphone', 'camera', 'desktop', 'chat', 'raisehand', 'participants-pane', 'tileview', 'settings', 'mute-everyone', 'security', 'hangup']
            : ['microphone', 'camera', 'chat', 'raisehand', 'tileview', 'settings', 'hangup']
        },
        interfaceConfigOverwrite: { MOBILE_APP_PROMO: false, SHOW_JITSI_WATERMARK: false }
      });
      apiRef.current = api;
      const early = () => Date.now() - joinedAt.current < 2500; // the first mute states are just the starting state
      api.addListener('videoConferenceJoined', () => { joinedAt.current = Date.now(); setInRoom(true); if (!teacher) log('entered'); });
      api.addListener('videoConferenceLeft', () => setInRoom(false));
      api.addListener('readyToClose', () => onClose?.());
      if (!teacher) {
        api.addListener('audioMuteStatusChanged', (e) => { if (!early()) log(e.muted ? 'mic_off' : 'mic_on'); });
        api.addListener('videoMuteStatusChanged', (e) => { if (!early()) log(e.muted ? 'camera_off' : 'camera_on'); });
        api.addListener('screenSharingStatusChanged', (e) => log(e.on ? 'screen_share_on' : 'screen_share_off'));
        api.addListener('raiseHandUpdated', (e) => log(e.handRaised ? 'hand_raised' : 'hand_lowered'));
      }
    }).catch((err) => { if (!dead) setLoadError(err.message); });
    return () => {
      dead = true;
      try { api?.dispose(); } catch { /* already gone */ }
      apiRef.current = null;
      setInRoom(false);
    };
  }, [mountVideo, embed, teacher]); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = async () => {
    if (!teacher) await guard.leave();
    exitFullscreen();
    onClose?.();
  };
  const toggleFs = () => { if (document.fullscreenElement) exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); };

  const cause = guard.blocked?.cause;
  return createPortal(
    <div className={`atp lrm lrm-room ${panel && teacher ? 'with-side' : ''}`} role="region" aria-label={`Live class: ${session.title}`}>
      <header className="lrm-bar">
        <span className="lrm-live"><i aria-hidden="true" />Live</span>
        <b className="lrm-title">{session.title}</b>
        {!teacher && (
          <span className={`lrm-fouls ${guard.fouls >= 3 ? 'hot' : guard.fouls ? 'warn' : ''}`} title="Times you left the class screen">
            {guard.fouls} foul{guard.fouls === 1 ? '' : 's'}
          </span>
        )}
        <span className="lrm-gap" />
        {teacher && <button type="button" className="lrm-btn" onClick={() => setPanel(p => !p)}><Users size={16} aria-hidden="true" />Activity{hot ? <em>{hot}</em> : null}</button>}
        {guard.fullscreenSupported !== false && document.fullscreenEnabled && (
          <button type="button" className="lrm-btn" onClick={toggleFs} aria-label={fs ? 'Exit full screen' : 'Enter full screen'}>{fs ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}</button>
        )}
        {teacher && onEnd && <button type="button" className="lrm-btn dng" onClick={onEnd}><Square size={15} aria-hidden="true" />End class</button>}
        <button type="button" className="lrm-btn" onClick={leave}><LogOut size={16} aria-hidden="true" />{teacher ? 'Close' : 'Leave class'}</button>
      </header>

      <div className="lrm-main">
        <div className="lrm-video" ref={host}>
          {loadError && <div className="lrm-center"><p className="lrm-err">{loadError}</p><button type="button" className="btn p" onClick={leave}>Close</button></div>}
          {!loadError && !inRoom && <div className="lrm-center"><span className="lrm-spin" aria-hidden="true" /><p>{mountVideo ? 'Opening the class…' : 'Checking your connection…'}</p></div>}
        </div>
        {teacher && panel && <LiveMonitor sessionId={session.id} onClose={() => setPanel(false)} />}
      </div>

      {!teacher && guard.gate === 'duplicate' && (
        <div className="lrm-cover" role="alertdialog" aria-labelledby="lrm-d-title">
          <div className="lrm-card">
            <span className="lrm-ic"><ShieldAlert size={22} aria-hidden="true" /></span>
            <h3 id="lrm-d-title">This class is already open somewhere else</h3>
            <p>It can only be open in one tab or device at a time. Close the other one and this will open by itself within a few seconds.</p>
            <div className="lrm-act"><button type="button" className="btn o" onClick={leave}>Cancel</button></div>
          </div>
        </div>
      )}

      {!teacher && cause && guard.gate === 'open' && !guard.ended && (
        <div className="lrm-cover" role="alertdialog" aria-labelledby="lrm-b-title" aria-describedby="lrm-b-text">
          <div className="lrm-card">
            <span className="lrm-ic hot"><ShieldAlert size={22} aria-hidden="true" /></span>
            <h3 id="lrm-b-title">Warning {guard.fouls}: you left the class</h3>
            <p id="lrm-b-text">{CAUSE_TEXT[cause]} This was recorded and your teacher can see it.{guard.fouls >= 3 ? ' Your teacher has been flagged because this keeps happening.' : ''}</p>
            <div className="lrm-act">
              <button type="button" className="btn p" autoFocus onClick={guard.returnToClass}><Maximize size={16} aria-hidden="true" />{document.fullscreenElement || !guard.fullscreenSupported ? 'Back to class' : 'Return to full screen'}</button>
            </div>
          </div>
        </div>
      )}

      {!teacher && guard.ended && (
        <div className="lrm-cover" role="alertdialog" aria-labelledby="lrm-e-title">
          <div className="lrm-card">
            <h3 id="lrm-e-title">The teacher ended the class</h3>
            <p>Thank you for joining.</p>
            <div className="lrm-act"><button type="button" className="btn p" onClick={leave}>Close</button></div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
