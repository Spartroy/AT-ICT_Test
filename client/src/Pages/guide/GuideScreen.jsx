import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Minus, Plus } from 'lucide-react';
import { Ic } from '../../components/portal/kit';
import { usePortalUI } from '../../components/portal/PortalUI';
import '../../styles/guide.css';

const ZOOMS = [0.75, 0.9, 1, 1.15, 1.3, 1.5];

/**
 * The guide opens full screen over the portal, like the notes and videos viewers: a slim top bar
 * (back, title, actions) and the whole document below it. Dialogs and toasts stay above it.
 * `escCloses` is off for the editor, where Esc already means "undo this edit".
 * `pdf` lays the document out like a PDF reader: white pages on a grey desk, with zoom.
 */
export default function GuideScreen({ title, onClose, backLabel = 'Back', actions, escCloses = true, editor = false, pdf = false, children }) {
  const { layer } = usePortalUI();
  const rootRef = useRef(null);
  const bodyRef = useRef(null);

  const [zoom, setZoom] = useState(ZOOMS.indexOf(1));

  // The page behind does not scroll while the guide is open, and the winter decorations stay out of the way of reading.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('sg-reading');
    return () => { document.body.style.overflow = prev; document.body.classList.remove('sg-reading'); };
  }, []);

  useEffect(() => { rootRef.current?.focus(); }, [layer]);

  useEffect(() => {
    if (!escCloses) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.target.isContentEditable) return;
      // A dialog (confirm, picker) closes itself first.
      const dialogs = layer ? [...layer.querySelectorAll('[role="dialog"], [role="alertdialog"]')].filter(d => d !== rootRef.current) : [];
      if (dialogs.length) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, escCloses, layer]);

  if (!layer) return null;
  return createPortal(
    <div ref={rootRef} style={pdf ? { '--sg-zoom': ZOOMS[zoom] } : undefined} className={`sg-screen ${pdf ? 'sg-pdf' : ''}`} role="dialog" aria-modal="false" aria-label={title} tabIndex={-1}>
      <header className="sg-screen-top">
        <button type="button" className="btn o sm" onClick={onClose}><Ic as={ArrowLeft} />{backLabel}</button>
        <h2 className="sg-screen-title">{title}</h2>
        <div className="sg-screen-acts">{pdf && (
            <div className="sg-zoom" role="group" aria-label="Zoom">
              <button type="button" aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom(z => z - 1)}><Ic as={Minus} /></button>
              <button type="button" className="pct" title="Back to 100%" onClick={() => setZoom(ZOOMS.indexOf(1))}>{Math.round(ZOOMS[zoom] * 100)}%</button>
              <button type="button" aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(z => z + 1)}><Ic as={Plus} /></button>
            </div>
          )}
          {actions}</div>
      </header>
      <div ref={bodyRef} className="sg-screen-body">
        <div className={`sg sg-screen-inner${editor ? ' sg-editor' : ''}`}>{children}</div>
      </div>
    </div>,
    layer
  );
}
