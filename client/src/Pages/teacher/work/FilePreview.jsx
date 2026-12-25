import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/api';
import { Loading } from '../../../components/portal/kit';

/** What the browser can show without downloading. The type comes from the extension, never from the upload. */
const TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', txt: 'text/plain', csv: 'text/plain' };
const extOf = (name) => String(name).split('.').pop().toLowerCase();

/**
 * A Word file drawn on the page. It is a student's upload, so it goes into a frame that cannot run
 * scripts, links are switched off, and embedded HTML chunks are not rendered.
 */
function WordPreview({ blob, name, zoom }) {
  const frame = useRef(null);
  const scale = useRef(zoom);
  scale.current = zoom;
  const [state, setState] = useState('loading');
  const watch = useRef(null);
  useEffect(() => () => watch.current?.disconnect(), []);
  /** Sizes the pages like the books: a comfortable reading width in the middle of the desk, then the chosen zoom. */
  const fit = () => {
    const doc = frame.current?.contentDocument;
    const sheet = doc?.querySelector('section.docx');
    if (!sheet) return;
    doc.body.style.zoom = 1;
    const wide = sheet.getBoundingClientRect().width;
    if (wide) doc.body.style.zoom = Math.min((frame.current.clientWidth - 40) / wide, 900 / wide) * scale.current;
  };
  useEffect(fit, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  const draw = async () => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    try {
      const { renderAsync } = await import('docx-preview');
      const page = document.createElement('div');
      const styles = document.createElement('div');
      await renderAsync(blob, page, styles, { renderAltChunks: false, useBase64URL: true });
      page.querySelectorAll('a[href]').forEach(a => a.removeAttribute('href'));
      const tight = document.createElement('style');
      tight.textContent = '.docx-wrapper{padding:10px 0 0!important}.docx-wrapper>section.docx{margin-bottom:10px!important}';
      doc.body.replaceChildren(styles, tight, page);
      fit();
      if (window.ResizeObserver) {
        watch.current = new window.ResizeObserver(fit);
        watch.current.observe(frame.current);
      }
      setState('done');
    } catch {
      setState('failed');
    }
  };
  if (state === 'failed') return <p className="pr-none" role="alert">This Word file couldn't be opened here. Use Download instead.</p>;
  return (
    <>
      {state === 'loading' && <Loading label="Opening the document…" />}
      <iframe ref={frame} title={name} sandbox="allow-same-origin" srcDoc="<!doctype html><body style='margin:0'></body>" onLoad={draw} />
    </>
  );
}

export default function FilePreview({ file, zoom = 1 }) {
  const ext = extOf(file.name);
  const type = TYPES[ext];
  const word = ext === 'docx';
  const [state, setState] = useState({});
  useEffect(() => {
    if (!type && !word) return undefined;
    let url;
    let gone = false;
    setState({ loading: true });
    (async () => {
      try {
        const blob = await (await api.raw(file.url)).blob();
        if (gone) return;
        if (word) setState({ doc: blob });
        else if (type === 'text/plain') setState({ text: await blob.text() });
        else {
          url = window.URL.createObjectURL(new Blob([blob], { type }));
          setState({ src: url });
        }
      } catch {
        if (!gone) setState({ failed: true });
      }
    })();
    return () => { gone = true; if (url) window.URL.revokeObjectURL(url); };
  }, [file.url, type, word]);

  if (!type && !word) return <p className="pr-none">.{ext} files can't be shown here yet. Use Download to open this one.</p>;
  if (state.failed) return <p className="pr-none" role="alert">This file is no longer on the server. Ask the student to upload it again.</p>;
  if (state.text !== undefined) return <pre className="pr-text">{state.text}</pre>;
  if (state.doc) return <WordPreview blob={state.doc} name={file.name} zoom={zoom} />;
  if (!state.src) return <Loading label="Opening the file…" />;
  // #view=FitH opens a PDF at full width, without the thumbnail column
  return type.startsWith('image/') ? <img src={state.src} alt={file.name} /> : <iframe src={type === 'application/pdf' ? `${state.src}#view=FitH&navpanes=0` : state.src} title={file.name} />;
}

/** Fills the window straight away; real fullscreen follows where the device allows it. */
export function useFullscreen(ref) {
  const [full, setFull] = useState(false);
  // Leaving fullscreen with Esc has to put the button back too
  useEffect(() => {
    const sync = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = () => {
    setFull(!full);
    if (full) { if (document.fullscreenElement) document.exitFullscreen(); } else ref.current?.requestFullscreen?.()?.catch(() => {});
  };
  return [full, toggle];
}
