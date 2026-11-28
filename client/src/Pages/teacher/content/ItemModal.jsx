import React, { useId, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Check, Copy, Download, Undo2 } from 'lucide-react';
import { Dialog, DialogHeader } from '../../../components/portal/PortalUI';
import { Ic } from '../../../components/portal/kit';
import { cairoToUtc, dateKey, fmtCairoDayLong, timeKey } from '../../../lib/cairoTime';
import { PROOF_TEXT, itemKey, nearby } from './contentLogic';
import { FormatPill, Thumb, fileUrl } from './parts';

/** Copies text. Falls back to a hidden textarea when the clipboard API is blocked; returns false if both fail. */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to the textarea method */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  let done = false;
  try { done = document.execCommand('copy'); } catch { done = false; }
  ta.remove();
  return done;
}

const Lines = ({ title, lines }) => (lines && lines.length ? (
  <div className="sch-script-part"><h5>{title}</h5>{lines.map((l, i) => <p key={i} dir="auto">{l}</p>)}</div>
) : null);

/**
 * One dialog for a post (calendar, list, Up next) or a library item. Focus is trapped, Esc closes and focus returns to the opener
 * (Dialog from the portal UI). Captions and voice-over use dir="auto" so each line follows its own language.
 */
export default function ItemModal({ item, post, items, posts, onClose, patchPost, resolveWarning, openPostModal }) {
  const titleId = useId();
  const [copied, setCopied] = useState('');
  const [copyFail, setCopyFail] = useState('');
  const [igUrl, setIgUrl] = useState(post ? post.igUrl || '' : '');
  const [when, setWhen] = useState(() => (post ? { date: dateKey(post.scheduledFor), time: timeKey(post.scheduledFor) } : null));
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapQ, setSwapQ] = useState('');
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = useRef();

  const isProof = post && post.format === 'Proof' && !item;
  const title = item ? item.title : post ? post.title : '';
  const caption = item ? item.caption : (post && post.placeholder && post.placeholder.caption) || '';
  const tags = item ? item.hashtags : (post && post.placeholder && post.placeholder.hashtags) || '';
  const both = [caption, tags].filter(Boolean).join('\n\n');
  const unresolved = item && item.warning && !item.warningResolved;

  const copy = async (what, text) => {
    const ok = await copyText(text);
    clearTimeout(timer.current);
    if (ok) { setCopied(what); setCopyFail(''); timer.current = setTimeout(() => setCopied(''), 2200); } else setCopyFail('Your browser blocked copying. Select the text in the box and press Ctrl+C.');
  };

  const run = async (fn) => { setBusy(true); try { return await fn(); } finally { setBusy(false); } };
  const markPosted = () => run(() => patchPost(post.n, { status: 'posted', igUrl: igUrl.trim() || undefined }));
  const saveWhen = () => {
    const iso = cairoToUtc(when.date, when.time).toISOString();
    return run(() => patchPost(post.n, { scheduledFor: iso }));
  };
  const close = nearby(posts, post ? post.n : 0, when && when.date ? cairoToUtc(when.date, when.time) : new Date(0));
  const compatible = post ? (post.format === 'Reel' ? ['Reel', 'Motion'] : [post.format]) : [];
  const candidates = swapOpen
    ? items.filter(i => compatible.includes(i.itemType) && !i.scheduled && `${i.itemId} ${i.title}`.toLowerCase().includes(swapQ.trim().toLowerCase())).slice(0, 30)
    : [];
  const swap = async (i) => { const ok = await run(() => patchPost(post.n, { swap: { itemType: i.itemType, itemId: i.itemId } })); if (ok) { setSwapOpen(false); openPostModal(post.n); } };
  const resolve = async () => { const ok = await run(() => resolveWarning(item, note.trim())); if (ok) { setResolving(false); setNote(''); } };

  const downloads = item ? [...item.files, ...item.pptx] : [];

  return (
    <Dialog open onClose={onClose} size="wide" labelledBy={titleId} className="sch-modal">
      <DialogHeader id={titleId} title={title} sub={item ? `${item.itemType} ${item.itemId}` : post ? `Post ${post.n}` : ''} onClose={onClose} />
      <div className="mbody sch-mbody">
        <div className="sch-mtop">
          <Thumb item={item} post={post} size="lg" />
          <div className="sch-chips">
            <FormatPill type={item ? item.itemType : post.format} />
            {post && <span className="sch-chip">{fmtCairoDayLong(post.scheduledFor)}</span>}
            {post && <span className="sch-chip">{timeKey(post.scheduledFor)} Cairo</span>}
            <span className="sch-chip">{item ? item.audience : post && post.audience}</span>
            {item && <span className="sch-chip">ID {item.itemId}</span>}
            {item && item.batch && <span className="sch-chip">Filming batch {item.batch}</span>}
            {post && post.status === 'posted' && <span className="sch-chip ok"><Ic as={Check} />Posted</span>}
            {item && !post && <span className="sch-chip">{item.scheduled ? `Scheduled in post ${item.scheduled.n}` : 'In the Bank'}</span>}
          </div>
        </div>

        {isProof && <p className="sch-proof">{PROOF_TEXT}.</p>}

        {unresolved && (
          <div className="sch-warn" role="alert">
            <p><Ic as={AlertTriangle} /><b>Check before posting:</b> {item.warning}</p>
            {!resolving ? <button type="button" className="btn o sm" onClick={() => setResolving(true)}>Resolve</button> : (
              <div className="sch-resolve">
                <label>How did you resolve it?<input className="inp" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="e.g. Unhid the slides in the PPTX" /></label>
                <button type="button" className="btn p sm" disabled={busy || !note.trim()} onClick={resolve}>Save as resolved</button>
                <button type="button" className="btn o sm" onClick={() => setResolving(false)}>Cancel</button>
              </div>
            )}
          </div>
        )}
        {item && item.warningResolved && <p className="sch-resolved"><Ic as={Check} />Warning resolved: {item.warningResolved.note}</p>}
        {item && item.sourceNote && <p className="sch-source"><b>Source:</b> {item.sourceNote}</p>}

        {(caption || tags) && (
          <>
            <div className="sch-copyrow">
              <button type="button" className="btn p sm" onClick={() => copy('both', both)}><Ic as={Copy} />Copy caption + hashtags</button>
              <button type="button" className="btn o sm" onClick={() => copy('caption', caption)}>Copy caption</button>
              <button type="button" className="btn o sm" onClick={() => copy('tags', tags)}>Copy hashtags</button>
              <span className="sch-copied" role="status" aria-live="polite">{copied && <><Ic as={Check} />Copied</>}</span>
            </div>
            {copyFail && <p className="sch-copyfail" role="alert">{copyFail}</p>}
            <h5 className="sch-label">Caption</h5>
            <div className="sch-box" dir="auto" tabIndex={0} aria-label="Caption">{caption}</div>
            <h5 className="sch-label">Hashtags</h5>
            <div className="sch-box" dir="auto" tabIndex={0} aria-label="Hashtags">{tags}</div>
          </>
        )}

        {item && item.script && (
          <section className="sch-script"><h4>Script</h4><Lines title="Hook" lines={item.script.hook} /><Lines title="Say" lines={item.script.say} /><Lines title="End" lines={item.script.end} />
            {!item.script.end?.length && <p className="sch-note">This script has no ending yet.</p>}
          </section>
        )}
        {item && item.itemType === 'Motion' && (
          <section className="sch-script">
            <h4>Voice-over (Egyptian Arabic){item.duration ? ` · ${item.duration}` : ''}</h4>
            <div className="sch-box" dir="auto" tabIndex={0} aria-label="Voice-over">{item.voiceoverAr}</div>
            <h5 className="sch-label">Beats</h5>
            <ul className="sch-beats">{(item.beats || []).map((b, i) => <li key={i}>{b}</li>)}</ul>
          </section>
        )}

        {downloads.length > 0 && (
          <section className="sch-dl" aria-label="Download this item">
            <h4>Download this item</h4>
            <ul>{downloads.map(f => (
              <li key={f.id}><a className="btn o sm" href={fileUrl(f.url)} download={f.filename}><Ic as={Download} />{f.label}</a><small>{f.filename}</small></li>
            ))}</ul>
          </section>
        )}

        {post && (
          <section className="sch-manage" aria-label="Manage this post">
            <h4>Post {post.n}</h4>
            {post.status !== 'posted' ? (
              <div className="sch-postrow">
                <label>Instagram link (optional)<input className="inp" type="url" inputMode="url" value={igUrl} onChange={e => setIgUrl(e.target.value)} placeholder="https://www.instagram.com/p/…" /></label>
                <button type="button" className="btn p" disabled={busy} onClick={markPosted}><Ic as={Check} />Mark as posted</button>
              </div>
            ) : (
              <div className="sch-postrow">
                <p>Posted{post.igUrl ? <> · <a href={post.igUrl} target="_blank" rel="noopener noreferrer">open on Instagram</a></> : ''}</p>
                <button type="button" className="btn o" disabled={busy} onClick={() => run(() => patchPost(post.n, { status: 'planned' }))}><Ic as={Undo2} />Undo</button>
              </div>
            )}

            {when && (
              <div className="sch-when">
                <label>Date<input className="inp" type="date" value={when.date} onChange={e => setWhen(w => ({ ...w, date: e.target.value }))} /></label>
                <label>Time (Cairo)<input className="inp" type="time" value={when.time} onChange={e => setWhen(w => ({ ...w, time: e.target.value }))} /></label>
                <button type="button" className="btn o" disabled={busy || !when.date || !when.time || (dateKey(post.scheduledFor) === when.date && timeKey(post.scheduledFor) === when.time)} onClick={saveWhen}>Reschedule</button>
                {close.length > 0 && <p className="sch-copyfail" role="status">Within 3 hours of post {close.map(c => c.n).join(', ')}. You can still save.</p>}
              </div>
            )}

            {post.format !== 'Proof' && (
              <div className="sch-swap">
                <button type="button" className="btn o sm" aria-expanded={swapOpen} onClick={() => setSwapOpen(o => !o)}><Ic as={ArrowLeftRight} />Swap content</button>
                {swapOpen && (
                  <div className="sch-swap-panel">
                    <p className="sch-sub">Pick another {compatible.join(' or ').toLowerCase()} from the Bank. The current one goes back to the Bank.</p>
                    <input className="inp" value={swapQ} onChange={e => setSwapQ(e.target.value)} placeholder="Search id or title" aria-label="Search the Bank" />
                    <ul>{candidates.map(i => (
                      <li key={itemKey(i.itemType, i.itemId)}><button type="button" className="sch-pick" disabled={busy} onClick={() => swap(i)}><b>{i.itemId}</b> {i.title}</button></li>
                    ))}</ul>
                    {candidates.length === 0 && <p className="sch-sub">Nothing in the Bank matches.</p>}
                  </div>
                )}
              </div>
            )}

            {post.audit && post.audit.length > 0 && (
              <details className="sch-audit"><summary>Recent changes</summary>
                <ul>{post.audit.map((a, i) => <li key={i}>{new Date(a.at).toLocaleString('en-GB', { timeZone: 'Africa/Cairo' })}: {a.action} {a.from ? `${a.from} → ` : ''}{a.to}</li>)}</ul>
              </details>
            )}
          </section>
        )}
      </div>
    </Dialog>
  );
}
