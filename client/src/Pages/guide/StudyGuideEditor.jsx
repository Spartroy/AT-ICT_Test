import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, BookOpen, Bold, ClipboardList, Columns3, Eye, EyeOff, HelpCircle, IndentDecrease, IndentIncrease, Italic, LayoutGrid, Lightbulb, List, ListOrdered, MoreHorizontal, Network, Palette, Play, Plus, Puzzle, Redo2, Search, Send, Table2, Tags, Type, Underline, Undo2 } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { api } from '../../lib/api';
import { API_ENDPOINTS } from '../../config/api';
import { ErrorNote, Ic, Loading, fmtDateTime } from '../../components/portal/kit';
import { Dialog, DialogHeader, useConfirm, useToast } from '../../components/portal/PortalUI';
import { apiError } from '../teacher/modals/form';
import { GuideCtx } from './GuideBlocks';
import ChapterView from './GuideChapter';
import GuideNav from './GuideNav';
import GuideScreen from './GuideScreen';
import FloatingToolbox from './FloatingToolbox';
import { scrollToSection } from './StudyGuideReader';
import { AUTO_COLOR, BLOCK_KINDS, GUIDE_KINDS, TEXT_COLORS, TEXT_SIZES, insertAt, isActivity, moveItem, newBlock, newSection, removeAt, setIn } from './guideLogic';
import PracticalEditorPage from './practical/PracticalEditorPage';

const HISTORY_LIMIT = 80;
const AUTOSAVE_MS = 1200;

/** Undo history for the document. Edits with the same `key` in quick succession (a dragged slider) count as one. */
function useHistory(initial) {
  const [state, setState] = useState({ past: [], present: initial, future: [] });
  const last = useRef({ key: null, at: 0 });

  const commit = useCallback((fn, key) => {
    setState((s) => {
      const next = fn(s.present);
      if (next === s.present) return s;
      const now = Date.now();
      const merge = key && last.current.key === key && now - last.current.at < 1000;
      last.current = { key: key || null, at: now };
      return { past: merge ? s.past : [...s.past, s.present].slice(-HISTORY_LIMIT), present: next, future: [] };
    });
  }, []);
  const undo = useCallback(() => setState(s => (s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s)), []);
  const redo = useCallback(() => setState(s => (s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s)), []);
  const reset = useCallback((doc) => { last.current = { key: null, at: 0 }; setState({ past: [], present: doc, future: [] }); }, []);
  return { doc: state.present, canUndo: state.past.length > 0, canRedo: state.future.length > 0, commit, undo, redo, reset };
}

const STATUS = {
  saved: 'All changes saved',
  dirty: 'Unsaved changes…',
  saving: 'Saving…',
  error: 'Could not save. Retrying on your next change.'
};

const KIND_ICONS = {
  ptask: ClipboardList, ptip: Lightbulb, psteps: ListOrdered, pmist: AlertTriangle,
  def: BookOpen, cards: LayoutGrid, flow: ListOrdered, tree: Network, table: Table2, tabs: Columns3, parts: Puzzle,
  chips: Tags, meter: BarChart3, hint: Lightbulb, mis: AlertTriangle, qc: HelpCircle
};
const GROUP_INFO = {
  Notes: 'Explain and organise the content',
  'Exam help': 'Tips, mistakes and quick questions',
  'Practical activities': 'Interactive demos students can try',
  'Task layout': 'Header, pro tip, numbered steps and common mistakes'
};

/** Picks the kind of block to add: grouped, searchable tiles with an icon each. */
function BlockPicker({ onPick, onClose, kind }) {
  const [q, setQ] = useState('');
  const groups = kind === 'practical' ? ['Task layout', 'Notes'] : ['Notes', 'Exam help', 'Practical activities'];
  const needle = q.trim().toLowerCase();
  const match = (k) => !needle || `${k.label} ${k.hint}`.toLowerCase().includes(needle);
  const shown = groups.map(g => ({ g, kinds: BLOCK_KINDS.filter(k => k.group === g && match(k)) })).filter(x => x.kinds.length);
  return (
    <Dialog open size="wide" className="sg-pk" onClose={onClose} labelledBy="picker-title">
      <DialogHeader id="picker-title" icon={Plus} title="Add a block" sub="Pick what to add. It starts with sample text you can click and change." onClose={onClose} />
      <div className="sg-pk-search">
        <Ic as={Search} />
        <input type="search" className="inp" value={q} onChange={e => setQ(e.target.value)} placeholder="Search blocks: table, tip, quiz…" aria-label="Search blocks" autoFocus />
      </div>
      <div className="sg-pk-body">
        {shown.length === 0 && <p className="sg-pk-none">No block matches “{q}”.</p>}
        {shown.map(({ g, kinds }) => (
          <section key={g} className="sg-pk-group" aria-label={g}>
            <header><h4>{g}</h4><span>{GROUP_INFO[g]}</span></header>
            <div className="sg-pk-grid">
              {kinds.map(k => (
                <button key={k.t} type="button" className={`sg-pk-tile ${isActivity(k.t) ? 'act' : ''}`} onClick={() => onPick(k.t)}>
                  <span className="sg-pk-ic"><Ic as={KIND_ICONS[k.t] || Play} /></span>
                  <span className="sg-pk-tx"><b>{k.label}</b><small>{k.hint}</small></span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

/** Small popover button for the formatting toolbar. Keeps the text selection while it is used. */
function ToolMenu({ icon, label, disabled, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span className="sg-menu" ref={ref}>
      <button type="button" title={label} aria-label={label} aria-expanded={open} disabled={disabled} className="in-menu"
        onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(o => !o)}><Ic as={icon} /></button>
      {open && <div className="sg-menu-pop" role="menu" onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(false)}>{children}</div>}
    </span>
  );
}

/** Library › Study guide: the teacher edits the revision guide that students read in Labs. Opens full screen. */
export default function StudyGuideEditor({ onClose, kind = 'theory' }) {
  const info = GUIDE_KINDS[kind];
  const EP = kind === 'practical' ? API_ENDPOINTS.GUIDE.PRACTICAL : API_ENDPOINTS.GUIDE;
  const toast = useToast();
  const confirm = useConfirm();
  const loaded = useApi(EP.EDIT, (b) => b.data);
  const history = useHistory(null);
  const { doc, commit, undo, redo, reset } = history;

  const [meta, setMeta] = useState({ hasDraft: false, publishedAt: null, draftSavedAt: null });
  const [status, setStatus] = useState('saved');
  const [chapter, setChapter] = useState(0);
  const [preview, setPreview] = useState(false);
  const [picker, setPicker] = useState(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const saved = useRef(null); // the version the server has: when `doc` is a different object, there is something to save
  const latest = useRef(null);
  latest.current = doc;

  // First load fills the editor once.
  useEffect(() => {
    if (loaded.data && !doc) {
      saved.current = loaded.data.content;
      reset(loaded.data.content);
      setMeta({ hasDraft: loaded.data.hasDraft, publishedAt: loaded.data.publishedAt, draftSavedAt: loaded.data.draftSavedAt });
    }
  }, [loaded.data, doc, reset]);

  // Autosave the working copy shortly after the last change. Nothing reaches students until Publish.
  useEffect(() => {
    if (!doc) return undefined;
    if (doc === saved.current) { setStatus('saved'); return undefined; }
    setStatus('dirty');
    const timer = setTimeout(async () => {
      setStatus('saving');
      try {
        const res = await api.put(EP.DRAFT, { content: doc });
        saved.current = doc;
        setMeta(m => ({ ...m, hasDraft: true, draftSavedAt: res.data?.draftSavedAt }));
        if (latest.current === doc) setStatus('saved');
      } catch (err) {
        setStatus('error');
        toast(apiError(err));
      }
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [doc, toast, EP]);

  // Warn before leaving with edits that have not reached the server.
  useEffect(() => {
    const warn = (e) => { if (status === 'dirty' || status === 'saving') { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [status]);

  const edit = commit;

  // Ctrl+Z / Ctrl+Y outside of a text box undo and redo the whole document; inside a box the browser handles the text.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const actions = useMemo(() => ({
    editing: !preview,
    set: (path, value, key) => edit(d => setIn(d, path, value), key),
    remove: (list, i) => { edit(d => removeAt(d, list, i)); toast('Removed. Undo is in the toolbar.'); },
    add: (list, at, item) => edit(d => insertAt(d, list, at, item)),
    move: (list, from, to) => edit(d => moveItem(d, list, from, to)),
    addSection: (ci) => edit(d => insertAt(d, ['chapters', ci, 'secs'], d.chapters[ci].secs.length, newSection(d.chapters[ci]))),
    pickBlock: (list, at) => setPicker({ list, at })
  }), [preview, edit, toast]);

  // Leaving saves anything still waiting for the autosave, so closing never loses an edit.
  const requestClose = async () => {
    if (doc && doc !== saved.current) {
      try {
        await api.put(EP.DRAFT, { content: doc });
        saved.current = doc;
      } catch (err) {
        toast(`${apiError(err)} Your latest edits were not saved.`);
        return;
      }
    }
    // Saved, but students only see what is published: say so before leaving
    if (doc && (meta.hasDraft || status !== 'saved')) setLeaving(true);
    else onClose();
  };
  const screen = (children) => (
    <GuideScreen title={info.editorTitle} backLabel="Library" onClose={requestClose} escCloses={false} editor pdf>{children}</GuideScreen>
  );

  if (loaded.loading && !doc) return screen(<Loading label="Opening the guide editor…" />);
  if (loaded.error) return screen(<ErrorNote error={loaded.error} onRetry={loaded.reload} />);
  if (!doc) return null;

  const chapters = doc.chapters;
  const ci = Math.min(chapter, chapters.length - 1);
  const unpublished = meta.hasDraft || status !== 'saved';

  const addBlock = (type) => {
    edit(d => insertAt(d, picker.list, picker.at, newBlock(type)));
    setPicker(null);
  };

  const publish = async () => {
    const ok = await confirm({ title: `Publish the ${info.noun}?`, body: 'Students will see this version in their Labs tab straight away.', confirmLabel: 'Publish' });
    if (ok) await send();
  };

  const send = async () => {
    setBusy(true);
    try {
      const res = await api.post(EP.PUBLISH, { content: doc });
      saved.current = doc;
      setStatus('saved');
      setMeta({ hasDraft: false, publishedAt: res.data?.publishedAt, draftSavedAt: null });
      toast(res.message || 'Published');
      return true;
    } catch (err) {
      toast(apiError(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    const ok = await confirm({ title: 'Discard your changes?', body: 'The guide goes back to what students see now. Unpublished edits are lost.', confirmLabel: 'Discard changes' });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await api.del(EP.DRAFT);
      saved.current = res.data.content;
      reset(res.data.content);
      setMeta(m => ({ ...m, hasDraft: false, draftSavedAt: null }));
      setStatus('saved');
      toast('Changes discarded');
    } catch (err) {
      toast(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const resetOriginal = async () => {
    const ok = await confirm({ title: 'Restore the original guide?', body: 'Every edit you have published or drafted is removed, for you and for students. This cannot be undone.', confirmLabel: 'Restore original' });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await api.post(EP.RESET, {});
      saved.current = res.data.content;
      reset(res.data.content);
      setMeta({ hasDraft: false, publishedAt: null, draftSavedAt: null });
      setStatus('saved');
      toast(res.message || 'Original restored');
    } catch (err) {
      toast(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  // Keeps the text selection when the toolbar buttons are pressed.
  const keepSelection = (e) => e.preventDefault();
  const format = (command, value) => document.execCommand(command, false, value);

  return screen(
    <>
      <FloatingToolbox>
        <div className="sg-ebar">
          <div className="sg-ebar-l">
            <span className={`sg-status ${status}`} role="status">{STATUS[status]}</span>
            <span className="sg-muted">
              {unpublished ? 'Draft: students do not see these edits yet.' : meta.publishedAt ? `Live since ${fmtDateTime(meta.publishedAt)}.` : 'Students see the original guide.'}
            </span>
          </div>
          <div className="sg-ebar-r">
            <div className="sg-tools" role="toolbar" aria-label="Editing tools">
              <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!history.canUndo || preview} onClick={undo}><Ic as={Undo2} /></button>
              <button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!history.canRedo || preview} onClick={redo}><Ic as={Redo2} /></button>
              <span className="sep" />
              <button type="button" title="Bold the selected text (Ctrl+B)" aria-label="Bold" disabled={preview} onMouseDown={keepSelection} onClick={() => format('bold')}><Ic as={Bold} /></button>
              <button type="button" title="Italic the selected text (Ctrl+I)" aria-label="Italic" disabled={preview} onMouseDown={keepSelection} onClick={() => format('italic')}><Ic as={Italic} /></button>
              <button type="button" title="Underline the selected text (Ctrl+U)" aria-label="Underline" disabled={preview} onMouseDown={keepSelection} onClick={() => format('underline')}><Ic as={Underline} /></button>
              <button type="button" title="Bulleted list (Enter adds an item)" aria-label="Bulleted list" disabled={preview} onMouseDown={keepSelection} onClick={() => format('insertUnorderedList')}><Ic as={List} /></button>
              <button type="button" title="Numbered list" aria-label="Numbered list" disabled={preview} onMouseDown={keepSelection} onClick={() => format('insertOrderedList')}><Ic as={ListOrdered} /></button>
              <button type="button" title="Indent (Tab inside a list)" aria-label="Indent" disabled={preview} onMouseDown={keepSelection} onClick={() => format('indent')}><Ic as={IndentIncrease} /></button>
              <button type="button" title="Outdent (Shift+Tab inside a list)" aria-label="Outdent" disabled={preview} onMouseDown={keepSelection} onClick={() => format('outdent')}><Ic as={IndentDecrease} /></button>
              <span className="sep" />
              <ToolMenu icon={Type} label="Text size" disabled={preview}>
                {TEXT_SIZES.map(sz => (
                  <button key={sz.id} type="button" role="menuitem" className={`sg-size sg-size-${sz.id}`} onClick={() => format('fontSize', sz.size)}>{sz.label}</button>
                ))}
              </ToolMenu>
              <ToolMenu icon={Palette} label="Text colour" disabled={preview}>
                <div className="sg-swatches">
                  <button type="button" role="menuitem" className="sg-swatch auto" title="Automatic: crimson when bold, normal text otherwise" aria-label="Automatic colour" onClick={() => format('foreColor', AUTO_COLOR)}>A</button>
                  {TEXT_COLORS.map(c => (
                    <button key={c.id} type="button" role="menuitem" className="sg-swatch" style={{ background: c.hex }} title={c.label} aria-label={c.label} onClick={() => format('foreColor', c.hex)} />
                  ))}
                </div>
                <small className="sg-swatch-hint">Bold text is crimson unless you pick another colour.</small>
              </ToolMenu>
            </div>
            <button type="button" className="btn o sm" onClick={() => setPreview(p => !p)} aria-pressed={preview}>
              <Ic as={preview ? EyeOff : Eye} />{preview ? 'Back to editing' : 'Preview as student'}
            </button>
            <details className="sg-more">
              <summary className="btn o sm" aria-label="More options"><Ic as={MoreHorizontal} /></summary>
              <div className="sg-more-menu">
                <button type="button" onClick={discard} disabled={busy || !unpublished}>Discard unpublished changes</button>
                <button type="button" className="dng" onClick={resetOriginal} disabled={busy}>Restore the original guide</button>
              </div>
            </details>
            <button type="button" className="btn p sm" onClick={publish} disabled={busy || !unpublished}><Ic as={Send} />Publish</button>
          </div>
        </div>
      </FloatingToolbox>
      {!preview && <p className="sg-help">Click any text to change it, then press Enter. Select words to make them bold, underlined, bigger or a different colour, and use the list and indent buttons for bullets (Shift+Enter starts a new line). Drag the grip beside any item, card or block to reorder it, and use the cross to remove it. Everything saves as a draft until you press Publish.</p>}

      {kind === 'practical' ? (
        <GuideCtx.Provider value={actions}><PracticalEditorPage chapters={chapters} /></GuideCtx.Provider>
      ) : (
        <div className="sg-layout">
          <GuideNav chapters={chapters} current={ci} onSelect={setChapter} onSection={scrollToSection} groupTitle={info.groupTitle} />
          <main className="sg-paper">
            <GuideCtx.Provider value={actions}>
              <ChapterView key={chapters[ci].id} ch={chapters[ci]} ci={ci} />
            </GuideCtx.Provider>
          </main>
        </div>
      )}
      <Dialog open={leaving} onClose={() => setLeaving(false)} labelledBy="sg-leave">
        <div className="mbody">
          <h3 id="sg-leave">Your work is saved as a draft</h3>
          <p className="sub">Students do not see these edits until you publish them.</p>
          <div className="mfoot">
            <button type="button" className="btn o" onClick={() => setLeaving(false)}>Keep editing</button>
            <button type="button" className="btn o" onClick={onClose}>Leave as draft</button>
            <button type="button" className="btn p" disabled={busy} onClick={async () => { if (await send()) onClose(); }}>Publish and leave</button>
          </div>
        </div>
      </Dialog>
      {picker && <BlockPicker kind={kind} onPick={addBlock} onClose={() => setPicker(null)} />}
    </>
  );
}
