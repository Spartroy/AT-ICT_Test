import React from 'react';
import { API } from '../../../lib/api';
import { FORMATS } from './contentLogic';

/** Signed API links are relative; make them absolute for <img src> and downloads. */
export const fileUrl = (url) => (url ? `${API}${url}` : '');

export const FormatPill = ({ type, children }) => {
  const f = FORMATS[type] || FORMATS.Single;
  return <span className="sch-pill" style={{ '--c': f.color }}>{children || f.label}</span>;
};

/** Preview image, or a coloured tile with the id for reels and motion graphics (they have no image). */
export function Thumb({ item, post, size = 'md' }) {
  const type = item ? item.itemType : (post && post.format) || 'Single';
  const color = (FORMATS[type] || FORMATS.Single).color;
  const url = item ? item.thumbUrl : post && post.thumbUrl;
  if (url) return <img className={`sch-thumb ${size}`} src={fileUrl(url)} alt="" loading="lazy" decoding="async" />;
  return (
    <span className={`sch-thumb ph ${size}`} style={{ '--c': color }} aria-hidden="true">
      {item ? item.itemId : post && post.itemId && post.itemId !== 'PROOF' ? post.itemId : (post && post.format) || ''}
    </span>
  );
}

export const Skeleton = ({ rows = 4 }) => (
  <div className="sch-skel" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <span key={i} />)}</div>
);
