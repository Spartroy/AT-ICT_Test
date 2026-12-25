import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Bell, LogOut, MoreHorizontal } from 'lucide-react';
import useLiquidPill from '../../hooks/useLiquidPill';
import { PortalUIProvider } from './PortalUI';
import ChangePasswordDialog from './ChangePasswordDialog';
import ThemeToggle from '../ThemeToggle';
import SnowToggle from '../SnowToggle';
import { LogoTile, initials } from './kit';
import { clearAuth } from '../../utils/auth';
import { API_ENDPOINTS } from '../../config/api';
import { api } from '../../lib/api';
import { useLang } from '../../i18n/context';
import '../../styles/generated/portal.css';
import '../../styles/portal-extra.css';

/**
 * Shared portal layout: 248px sticky sidebar (desktop) / bottom tab bar (≤900px), sticky top bar.
 * nav: [{ to, label, icon, badge?, end?, tour? }] (tour = data-tour hook for the guided tour). `aside` renders under the nav (points card, etc.).
 * meTo: optional link for the profile pill (the teacher's Settings).
 */
/** Profile pill that opens "Change password" (students and parents). */
function ProfilePill({ user }) {
  const [open, setOpen] = useState(false);
  const { t } = useLang();
  return (
    <>
      <button type="button" className="me me-link" aria-label={`${user?.name}: ${t('change password')}`} onClick={() => setOpen(true)}>
        <span className="av" aria-hidden="true">{initials(user?.name)}</span>
        <div><b>{user?.name}</b><small>{user?.sub}</small></div>
      </button>
      <ChangePasswordDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const MAX_TABS = 5;

/** Sidebar link list with the liquid pill. */
function SideNav({ label, children }) {
  const ref = useRef(null);
  const { pathname } = useLocation();
  useLiquidPill(ref, 'a.on', [pathname, React.Children.count(children)]);
  return <nav ref={ref} aria-label={label}>{children}</nav>;
}

/**
 * Mobile bottom bar: floats above the page. With more than five destinations the first four stay as tabs and the rest
 * move into a "More" sheet (bottom-nav best practice: 3-5 tabs, everything else one tap away).
 */
function TabBar({ nav, t }) {
  const ref = useRef(null);
  const { pathname } = useLocation();
  const [sheet, setSheet] = useState(false);
  const split = nav.length > MAX_TABS;
  const tabs = split ? nav.slice(0, MAX_TABS - 1) : nav;
  const rest = split ? nav.slice(MAX_TABS - 1) : [];
  const moreOn = rest.some(n => (n.end ? pathname === n.to : pathname === n.to || pathname.startsWith(`${n.to}/`)));
  const moreBadge = rest.reduce((sum, n) => sum + (Number(n.badge) || 0), 0);
  const cols = tabs.length + (split ? 1 : 0);

  useLiquidPill(ref, '.on', [pathname, cols, moreOn, sheet]);
  useEffect(() => { setSheet(false); }, [pathname]);
  useEffect(() => {
    if (!sheet) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setSheet(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sheet]);

  return (
    <>
      <nav ref={ref} className="tabbar" aria-label={t('Main (mobile)')} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {tabs.map(n => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive && !sheet ? 'on' : '')} data-tour={n.tour}>
            <n.icon className="i" aria-hidden="true" />
            <span>{t(n.label)}</span>
            {!!n.badge && <span className="bd" aria-label={`${n.badge} ${t('new')}`}>{n.badge}</span>}
          </NavLink>
        ))}
        {split && (
          <button type="button" className={moreOn || sheet ? 'on' : ''} aria-haspopup="dialog" aria-expanded={sheet} onClick={() => setSheet(o => !o)}>
            <MoreHorizontal className="i" aria-hidden="true" />
            <span>{t('More')}</span>
            {moreBadge > 0 && <span className="bd" aria-label={`${moreBadge} ${t('new')}`}>{moreBadge}</span>}
          </button>
        )}
      </nav>
      {split && sheet && (
        <div className="more-wrap" role="presentation">
          <button type="button" className="more-bd" aria-label={t('Close')} tabIndex={-1} onClick={() => setSheet(false)} />
          <div className="more-sheet" role="dialog" aria-modal="true" aria-label={t('More')}>
            <span className="more-grab" aria-hidden="true" />
            <div className="more-grid">
              {rest.map(n => (
                <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `more-i ${isActive ? 'on' : ''}`} onClick={() => setSheet(false)}>
                  <n.icon className="i" aria-hidden="true" />
                  <span>{t(n.label)}</span>
                  {!!n.badge && <span className="bd" aria-label={`${n.badge} ${t('new')}`}>{n.badge}</span>}
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function PortalShell({ variant, nav, user, tagline, aside, bell, bellSlot, meTo, children }) {
  const navigate = useNavigate();
  const { t, dir, lang } = useLang();
  // Moving to another page of the portal plays the same entrance as a tab does, without mounting anything again
  const { pathname } = useLocation();
  const section = pathname.split('/')[2] || '';
  const page = useRef(null);
  useLayoutEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    page.current?.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' });
  }, [section]);

  const logout = async () => {
    try {
      await api.post(API_ENDPOINTS.AUTH.LOGOUT);
    } catch {
      // Logging out locally is enough if the server call fails.
    }
    clearAuth();
    navigate('/signin', { replace: true });
  };

  const navClass = (base) => ({ isActive }) => `${base} ${isActive ? 'on' : ''}`.trim();

  return (
    <div className={`atp atp-${variant}`} dir={dir} lang={lang}>
      <PortalUIProvider>
        <a href="#main-content" className="pt-skip">{t('Skip to content')}</a>
        <div className="app">
          <aside className="side" aria-label={t('Sidebar')}>
            <div className="brand"><LogoTile /></div>
            {tagline && <small className="tp">{t(tagline)}</small>}
            <SideNav label={t('Main')}>
              {nav.map(n => (
                <NavLink key={n.to} to={n.to} end={n.end} className={navClass('nv')} data-tour={n.tour}>
                  <n.icon className="i" aria-hidden="true" />
                  <span>{t(n.label)}</span>
                  {!!n.badge && <span className="bd" aria-label={`${n.badge} ${t('new')}`}>{n.badge}</span>}
                </NavLink>
              ))}
            </SideNav>
            {aside}
          </aside>
          <div className="main">
            <header className="top">
              <LogoTile mark className="mlogo" />
              <span className="sp" />
              {bellSlot || (bell && (
                <button type="button" className="ib" aria-label={bell.label || t('Notifications')} onClick={bell.onClick}>
                  <Bell className="i" aria-hidden="true" />
                  {bell.dot && <span className="dot" />}
                </button>
              ))}
              <SnowToggle className="ib" />
              <ThemeToggle label={[t('Switch to light mode'), t('Switch to dark mode')]} />
              <button type="button" className="ib" aria-label={t('Log out')} onClick={logout}>
                <LogOut className="i" aria-hidden="true" />
              </button>
              {meTo ? (
                <NavLink to={meTo} className="me me-link" aria-label={`${user?.name}, ${t('settings')}`}>
                  <span className="av" aria-hidden="true">{initials(user?.name)}</span>
                  <div><b>{user?.name}</b><small>{user?.sub}</small></div>
                </NavLink>
              ) : (
                <ProfilePill user={user} />
              )}
            </header>
            <main id="main-content" tabIndex={-1}>
              <section ref={page} className="view on">{children}</section>
            </main>
          </div>
        </div>
        <TabBar nav={nav} t={t} />
      </PortalUIProvider>
    </div>
  );
}
