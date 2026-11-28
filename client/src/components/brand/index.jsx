import React, { useEffect, useRef, useState } from 'react';

/* AT-ICT brand components. Styles: src/styles/brand.css. Usage: docs/brand-migration/components.md */

export const WHATSAPP_NUMBER_DISPLAY = '0127 458 4000';
export const WHATSAPP_URL = 'https://wa.me/201274584000?text=ICT';

const cx = (...a) => a.filter(Boolean).join(' ');

/** Section surface. kit: 'dark' | 'red' | 'cream'. dots: texture (dark/red only). mark: faint "AT" watermark. */
export function Surface({ kit = 'dark', as: Tag = 'section', dots = false, mark = false, className, children, ...rest }) {
  return (
    <Tag className={cx('at-surface', `kit-${kit}`, dots && kit !== 'cream' && 'has-dots', mark && 'has-mark', className)} {...rest}>
      {children}
    </Tag>
  );
}

export const Tag = ({ className, children, ...rest }) => <span className={cx('at-tag', className)} {...rest}>{children}</span>;

/** Headline. Wrap emphasis in <b>; pass `wavy` to underline one key word: <Headline wavy="understanding">…</Headline> is not
 *  needed, just nest <Wavy>word</Wavy>. `as` sets the heading level. */
export const Headline = ({ as: Tag = 'h2', className, children, ...rest }) => <Tag className={cx('at-h', className)} {...rest}>{children}</Tag>;
export const Wavy = ({ children }) => <span className="at-wavy">{children}</span>;

/** Pill CTA: small label plus the number in big Absans digits. The only contact route is WhatsApp. */
export function CtaWhatsApp({ label = 'Send the word ICT on WhatsApp', className, ...rest }) {
  return (
    <a className={cx('at-cta', className)} href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" {...rest}>
      <span className="at-cta-stack"><small>{label}</small><span className="at-cta-n">{WHATSAPP_NUMBER_DISPLAY}</span></span>
    </a>
  );
}

export const Avatar = ({ src, alt = '', size = 64, photo = false, className, style, ...rest }) => (
  <img className={cx(photo ? 'at-avatar-photo' : 'at-avatar', className)} src={src} alt={alt}
    style={photo ? style : { width: size, height: size, ...style }} {...rest} />
);

/** "Ahmad Tamer · IGCSE ICT · @at.ict" with a round avatar. */
export const BrandHeader = ({ src = '/brand/at-ict-mark.png', photo }) => (
  <div className="at-bh">
    <Avatar src={src} size={56} alt="" style={photo ? undefined : { padding: 6 }} />
    <div><b>Ahmad Tamer</b><span>IGCSE ICT · @at.ict</span></div>
  </div>
);

export const Card = ({ tag, title, children, className, as: Tag = 'div', ...rest }) => (
  <Tag className={cx('at-card', className)} {...rest}>
    {tag && <span className="at-tag">{tag}</span>}
    {title && <h3>{title}</h3>}
    {children}
  </Tag>
);

export const Button = ({ variant = 'primary', as: Tag = 'button', className, ...rest }) => (
  <Tag className={cx('at-btn', `at-btn-${variant}`, className)} {...(Tag === 'button' ? { type: rest.type || 'button' } : {})} {...rest} />
);

export const Chip = ({ on, className, ...rest }) => <button type="button" className={cx('at-chip', on && 'on', className)} aria-pressed={on} {...rest} />;
export const Badge = ({ tag, children, className }) => <span className={cx('at-badge', tag && 'is-tag', className)}>{children}</span>;

export const Field = ({ label, error, children, id }) => (
  <label className="at-field" htmlFor={id}>{label && <span>{label}</span>}{children}{error && <span className="at-err" role="alert">{error}</span>}</label>
);
export const Input = React.forwardRef((p, ref) => <input ref={ref} className={cx('at-input', p.className)} {...p} />);
export const Select = React.forwardRef((p, ref) => <select ref={ref} className={cx('at-select', p.className)} {...p} />);
export const Textarea = React.forwardRef((p, ref) => <textarea ref={ref} className={cx('at-textarea', p.className)} {...p} />);

/** Rounded track, accent fill, Absans value. The fill animates to `value` once, when first visible. */
export function ProgressBar({ value = 0, label, showValue = true }) {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  const v = Math.max(0, Math.min(100, value));
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setW(v); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setW(v); io.disconnect(); } });
    io.observe(el);
    return () => io.disconnect();
  }, [v]);
  return (
    <div className="at-progress" ref={ref}>
      <div className="at-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label}>
        <span className="at-progress-fill" style={{ width: `${w}%` }} />
      </div>
      {showValue && <span className="at-progress-v">{v}%</span>}
    </div>
  );
}

export const StatCard = ({ value, label, className }) => (
  <div className={cx('at-card at-stat', className)}><b>{value}</b><span>{label}</span></div>
);

/** Dotted route with round numbered nodes. steps: [{title, text}]. `timeline` swaps to the 6px accent left border. */
export const RouteTimeline = ({ steps, timeline = false }) => (
  <ol className={cx('at-route', timeline && 'is-timeline')}>
    {steps.map((s, i) => (
      <li key={s.title}><span className="at-route-n" aria-hidden="true">{i + 1}</span><h3>{s.title}</h3>{s.text && <p>{s.text}</p>}</li>
    ))}
  </ol>
);

export function Tabs({ tabs, value, onChange, label }) {
  return (
    <div className="at-tabs" role="tablist" aria-label={label}>
      {tabs.map(t => (
        <button key={t.id} type="button" role="tab" className="at-tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}

export const Table = ({ children, className }) => <div className="at-table-wrap"><table className={cx('at-table', className)}>{children}</table></div>;

export function Modal({ open, onClose, title, kit = 'dark', children }) {
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="at-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={cx('at-modal', `kit-${kit}`)} role="dialog" aria-modal="true" aria-label={title}>
        {title && <h3 className="at-h" style={{ fontSize: '1.7rem', marginBottom: 14 }}>{title}</h3>}
        {children}
      </div>
    </div>
  );
}

export const Toast = ({ children }) => <div className="at-toast" role="status">{children}</div>;

/** Empty state: a tag and one action. */
export const EmptyState = ({ tag = 'Nothing here yet', title, action }) => (
  <div className="at-empty"><span className="at-tag">{tag}</span>{title && <h3>{title}</h3>}{action}</div>
);

export const Skeleton = ({ height = 20, className, style }) => <div className={cx('at-skel', className)} style={{ height, ...style }} aria-hidden="true" />;

/** Footer strip: "Cambridge IGCSE ICT 0417" and the AT-ICT wordmark in JX. */
export const SiteFooterStrip = () => (
  <div className="at-strip at-foot-strip"><span>Cambridge IGCSE ICT 0417</span><span className="at-wordmark at-h">AT-ICT</span></div>
);
