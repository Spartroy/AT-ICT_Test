import React, { createContext, forwardRef, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Clock, ArrowLeftRight, Bug, Phone, ShieldCheck, Video, BookOpen, Calculator, ChevronDown, CircuitBoard, Cpu, Database, Disc, Globe, GripVertical, HardDrive, Keyboard, Lightbulb, Link as LinkIcon, Link2, Lock, Network, Pencil, Play, Plus, Printer, RotateCcw, Router, Trash2, UploadCloud, Volume2, Wifi, X } from 'lucide-react';
import { Dialog, DialogHeader } from '../../components/portal/PortalUI';
import { ACTIVITY_TAGS, cleanHtml, isActivity, kindOf } from './guideLogic';
import { applyOverrides, collectTexts, loadDemos, watchOverrides } from './activityText';
import { beginDrag, sortAttrs } from './sortable';
import { markTried, useTried } from './triedStore';
import '../../styles/guide.css';

/**
 * The guide is drawn by one set of components for both audiences. With `editing` off it is the page
 * students read. With it on, every piece of text becomes editable in place and items get controls.
 * Edits go through the actions on this context; paths are arrays into the guide document.
 */
export const GuideCtx = createContext({ editing: false });
export const useGuide = () => useContext(GuideCtx);

const Icon = ({ as: I }) => <I className="sg-i" aria-hidden="true" />;

// ---------- editable text ----------

/** A piece of text that can be clicked and typed over. Bold and italic survive; everything else is stripped. */
function EditableText({ v, onCommit, as: Tag = 'span', className = '', ph = 'Type here' }) {
  const ref = useRef(null);
  const html = cleanHtml(v);
  // Sync from the document unless the teacher is typing in this very box.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.innerHTML !== html && document.activeElement !== el) el.innerHTML = html;
  }, [html]);
  return (
    <Tag
      ref={ref}
      className={`${className} sg-ed`}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      data-ph={ph}
      onBlur={(e) => {
        const next = cleanHtml(e.currentTarget.innerHTML);
        if (next !== html) onCommit(next);
      }}
      onKeyDown={(e) => {
        // Inside a list, Enter starts the next item and Tab / Shift+Tab move it in and out
        const node = window.getSelection()?.anchorNode;
        const item = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('li');
        const inList = !!item && e.currentTarget.contains(item);
        if (e.key === 'Tab' && inList) { e.preventDefault(); document.execCommand(e.shiftKey ? 'outdent' : 'indent'); return; }
        if (e.key === 'Enter' && !e.shiftKey && !inList) { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.currentTarget.innerHTML = html; e.currentTarget.blur(); }
      }}
      onPaste={(e) => {
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' '));
      }}
    />
  );
}

/** Text at `path`: plain markup for students, click-to-edit for the teacher. */
export function T({ v, path, as: Tag = 'span', className = '', ph }) {
  const { editing, set } = useGuide();
  if (editing) return <EditableText v={v} as={Tag} className={className} ph={ph} onCommit={(next) => set(path, next)} />;
  const html = cleanHtml(v);
  if (!html) return null;
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

// ---------- editing controls ----------

/** Drag handle for item `i` of the list at `list`. Arrow keys move it too, for keyboard users. */
export function Grip({ list, i, label = 'Drag to reorder' }) {
  const { move } = useGuide();
  return (
    <button
      type="button"
      className="sg-grip"
      title={`${label} (or use the up and down arrow keys)`}
      aria-label={label}
      onPointerDown={(e) => beginDrag(e, list, i, move)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') { e.preventDefault(); move(list, i, i - 1); }
        if (e.key === 'ArrowDown') { e.preventDefault(); move(list, i, i + 1); }
      }}
    ><Icon as={GripVertical} /></button>
  );
}

/** Drag handle and remove button for item `i` of the list at `list`. Draws nothing for students. */
export function ItemBar({ list, i, className = '', children }) {
  const { editing, remove } = useGuide();
  if (!editing) return null;
  return (
    <span className={`sg-ib ${className}`} role="group" aria-label="Item controls">
      <Grip list={list} i={i} />
      {children}
      <button type="button" className="x" title="Remove" aria-label="Remove" onClick={() => remove(list, i)}><Icon as={X} /></button>
    </span>
  );
}

/** "+ Add ..." under a list. Draws nothing for students. */
export function AddItem({ list, at, make, label }) {
  const { editing, add } = useGuide();
  if (!editing) return null;
  return (
    <button type="button" className="sg-add" onClick={() => add(list, at, make())}><Icon as={Plus} />Add {label}</button>
  );
}

// ---------- blocks ----------

function BlockTitle({ b, path }) {
  const { editing } = useGuide();
  if (!b.title && !editing) return null;
  return <T as="h3" className="sg-btitle" v={b.title} path={[...path, 'title']} ph="Heading" />;
}

function Def({ b, path }) {
  return (
    <div className="sg-def">
      <T as="div" className="sg-def-l" v={b.l} path={[...path, 'l']} ph="Term" />
      <T as="p" className="sg-def-h" v={b.h} path={[...path, 'h']} ph="Meaning" />
    </div>
  );
}

function Flow({ b, path }) {
  const list = [...path, 'steps'];
  return (
    <>
      <BlockTitle b={b} path={path} />
      <ol className="sg-flow">
        {b.steps.map((s, i) => (
          <li key={i} className="sg-li" {...sortAttrs(list, i)}>
            <span className="sg-step-n">{i + 1}</span>
            <T as="b" className="sg-step-h" v={s[0]} path={[...list, i, 0]} ph="Step" />
            <T as="span" className="sg-step-d" v={s[1]} path={[...list, i, 1]} ph="What happens" />
            <ItemBar list={list} i={i} />
          </li>
        ))}
      </ol>
      <AddItem list={list} at={b.steps.length} make={() => ['New step', 'What happens']} label="step" />
    </>
  );
}

function Tree({ b, path }) {
  const list = [...path, 'kids'];
  return (
    <div className="sg-tree">
      <T as="div" className="sg-tree-root" v={b.root} path={[...path, 'root']} ph="Topic" />
      <div className="sg-tree-kids">
        {b.kids.map((k, i) => {
          const leaves = [...list, i, 1];
          return (
            <div key={i} className="sg-tree-kid sg-li" {...sortAttrs(list, i)}>
              <T as="h4" v={k[0]} path={[...list, i, 0]} ph="Branch" />
              <ul>
                {k[1].map((x, j) => (
                  <li key={j} className="sg-li" {...sortAttrs(leaves, j)}>
                    <T v={x} path={[...leaves, j]} ph="Point" />
                    <ItemBar list={leaves} i={j} />
                  </li>
                ))}
              </ul>
              <AddItem list={leaves} at={k[1].length} make={() => 'New point'} label="point" />
              <ItemBar list={list} i={i} className="sg-ib-corner" />
            </div>
          );
        })}
      </div>
      <AddItem list={list} at={b.kids.length} make={() => ['New branch', ['Point']]} label="branch" />
    </div>
  );
}

function Cards({ b, path }) {
  const list = [...path, 'items'];
  return (
    <>
      <BlockTitle b={b} path={path} />
      <div className="sg-cards">
        {b.items.map((it, i) => (
          <div key={i} className="sg-card sg-li" {...sortAttrs(list, i)}>
            <T as="h4" v={it[0]} path={[...list, i, 0]} ph="Heading" />
            <T as="p" v={it[1]} path={[...list, i, 1]} ph="Detail" />
            <ItemBar list={list} i={i} className="sg-ib-corner" />
          </div>
        ))}
      </div>
      <AddItem list={list} at={b.items.length} make={() => ['New card', 'Detail']} label="card" />
    </>
  );
}

function Parts({ b, path }) {
  const list = [...path, 'items'];
  return (
    <>
      <BlockTitle b={b} path={path} />
      <dl className="sg-parts">
        {b.items.map((it, i) => (
          <div key={i} className="sg-part sg-li" {...sortAttrs(list, i)}>
            <T as="dt" v={it[0]} path={[...list, i, 0]} ph="Part" />
            <T as="dd" v={it[1]} path={[...list, i, 1]} ph="What it is" />
            <ItemBar list={list} i={i} className="sg-ib-corner" />
          </div>
        ))}
      </dl>
      <AddItem list={list} at={b.items.length} make={() => ['New part', 'What it is']} label="part" />
    </>
  );
}

function Chips({ b, path }) {
  const { editing, remove } = useGuide();
  const list = [...path, 'items'];
  return (
    <>
      <BlockTitle b={b} path={path} />
      <ul className="sg-chips">
        {b.items.map((it, i) => (
          <li key={i}>
            <T v={it} path={[...list, i]} ph="Tag" />
            {editing && <button type="button" className="sg-chip-x" aria-label="Remove" title="Remove" onClick={() => remove(list, i)}><Icon as={X} /></button>}
          </li>
        ))}
      </ul>
      <AddItem list={list} at={b.items.length} make={() => 'New tag'} label="tag" />
    </>
  );
}

function Meter({ b, path }) {
  const { editing, set } = useGuide();
  const list = [...path, 'items'];
  return (
    <>
      <BlockTitle b={b} path={path} />
      <div className="sg-meter">
        {b.items.map((m, i) => (
          <div key={i} className="sg-meter-row sg-li" {...sortAttrs(list, i)}>
            <T as="span" className="sg-meter-n" v={m[0]} path={[...list, i, 0]} ph="Item" />
            <span className="sg-meter-bar" aria-hidden="true"><i style={{ width: `${Math.max(Number(m[1]) || 0, 4)}%` }} /></span>
            <T as="span" className="sg-meter-l" v={m[2]} path={[...list, i, 2]} ph="Label" />
            {editing && (
              <input type="range" min="0" max="100" className="sg-range" aria-label={`${m[0]} bar length`} value={Number(m[1]) || 0} onChange={(e) => set([...list, i, 1], Number(e.target.value), `m${path.join('.')}${i}`)} />
            )}
            <ItemBar list={list} i={i} />
          </div>
        ))}
      </div>
      <AddItem list={list} at={b.items.length} make={() => ['New item', 50, 'Medium']} label="row" />
    </>
  );
}

/** A cell holding just this arrow is merged into the cell on its left. */
const MERGE = '←';
const spanAt = (cells, c) => {
  let span = 1;
  while (cells[c + span] === MERGE) span += 1;
  return span > 1 ? { gridColumn: `span ${span}` } : undefined;
};

function Table({ b, path }) {
  const { editing, remove, add } = useGuide();
  const cols = b.head.length;
  const rows = [...path, 'rows'];
  return (
    <>
      <BlockTitle b={b} path={path} />
      <div className={`sg-table-wrap ${cols > 6 ? 'wide' : ''}`}>
        <div className="sg-table" style={{ gridTemplateColumns: `repeat(${cols}, minmax(${cols > 6 ? 'min-content' : '88px'}, 1fr))${editing ? ' 84px' : ''}` }} role="table">
          {b.head.map((h, c) => (!editing && h === MERGE ? null : (
            <div key={`h${c}`} className="sg-th sg-li" role="columnheader" style={editing ? undefined : spanAt(b.head, c)}>
              <T v={h} path={[...path, 'head', c]} ph="Column" />
              {editing && cols > 1 && (
                <button type="button" className="sg-col-x" title="Remove this column" aria-label="Remove this column" onClick={() => {
                  remove([...path, 'head'], c);
                  b.rows.forEach((_, r) => remove([...rows, r], c));
                }}><Icon as={X} /></button>
              )}
            </div>
          )))}
          {editing && <div className="sg-th" aria-hidden="true" />}
          {b.rows.map((row, r) => (
            <React.Fragment key={r}>
              {row.map((cell, c) => (!editing && cell === MERGE ? null : (
                <div key={c} className={`sg-td ${r % 2 ? 'alt' : ''} ${c === 0 ? 'first' : ''}`} role="cell" style={editing ? undefined : spanAt(row, c)} {...sortAttrs(rows, r)}>
                  <T v={cell} path={[...rows, r, c]} ph="Cell" />
                </div>
              )))}
              {editing && <div className={`sg-td sg-td-bar ${r % 2 ? 'alt' : ''}`} {...sortAttrs(rows, r)}><ItemBar list={rows} i={r} /></div>}
            </React.Fragment>
          ))}
        </div>
      </div>
      {editing && (
        <div className="sg-add-row">
          <AddItem list={rows} at={b.rows.length} make={() => b.head.map(() => '')} label="row" />
          <button type="button" className="sg-add" onClick={() => {
            add([...path, 'head'], cols, 'New column');
            b.rows.forEach((_, r) => add([...rows, r], cols, ''));
          }}><Icon as={Plus} />Add column</button>
        </div>
      )}
    </>
  );
}

function Tabs({ b, path }) {
  const { editing, remove } = useGuide();
  const list = [...path, 'tabs'];
  return (
    <>
      <BlockTitle b={b} path={path} />
      <div className="sg-panels">
        {b.tabs.map((t, i) => {
          const at = [...list, i];
          const pros = t.p || [];
          const cons = t.c || [];
          const extras = t.x || [];
          return (
            <div key={i} className="sg-panel sg-li" {...sortAttrs(list, i)}>
              <T as="h4" v={t.n} path={[...at, 'n']} ph="Name" />
              {(t.d || editing) && <T as="div" className="sg-panel-d" v={t.d} path={[...at, 'd']} ph="Description" />}
              {(t.u || editing) && (
                <p className="sg-panel-u"><b>Uses:</b> <T v={t.u} path={[...at, 'u']} ph="Where it is used" /></p>
              )}
              {(extras.length > 0 || editing) && (
                <>
                  <ul className="sg-chips sg-chips-sm">
                    {extras.map((x, j) => (
                      <li key={j}><T v={x} path={[...at, 'x', j]} ph="Tag" />
                        {editing && <button type="button" className="sg-chip-x" aria-label="Remove" onClick={() => remove([...at, 'x'], j)}><Icon as={X} /></button>}
                      </li>
                    ))}
                  </ul>
                  <AddItem list={[...at, 'x']} at={extras.length} make={() => 'New tag'} label="tag" />
                </>
              )}
              <div className="sg-procon">
                <div className="sg-pro">
                  <T as="b" v={t.pl || 'Advantages'} path={[...at, 'pl']} />
                  <ul>
                    {pros.map((x, j) => (
                      <li key={j} className="sg-li" {...sortAttrs([...at, 'p'], j)}><T v={x} path={[...at, 'p', j]} ph="Point" /><ItemBar list={[...at, 'p']} i={j} /></li>
                    ))}
                  </ul>
                  <AddItem list={[...at, 'p']} at={pros.length} make={() => 'New point'} label="point" />
                </div>
                {(cons.length > 0 || editing) && (
                  <div className="sg-con">
                    <T as="b" v={t.cl || 'Disadvantages'} path={[...at, 'cl']} />
                    <ul>
                      {cons.map((x, j) => (
                        <li key={j} className="sg-li" {...sortAttrs([...at, 'c'], j)}><T v={x} path={[...at, 'c', j]} ph="Point" /><ItemBar list={[...at, 'c']} i={j} /></li>
                      ))}
                    </ul>
                    <AddItem list={[...at, 'c']} at={cons.length} make={() => 'New point'} label="point" />
                  </div>
                )}
              </div>
              <ItemBar list={list} i={i} className="sg-ib-corner" />
            </div>
          );
        })}
      </div>
      <AddItem list={list} at={b.tabs.length} make={() => ({ n: 'New panel', d: '', p: ['Point'], c: [] })} label="panel" />
    </>
  );}

function Hint({ b, path }) {
  return (
    <div className="sg-note sg-tip">
      <span className="sg-note-ic"><Icon as={Lightbulb} /></span>
      <div>
        <div className="sg-note-k">Exam tip</div>
        <T as="p" v={b.h} path={[...path, 'h']} ph="Tip" />
      </div>
    </div>
  );
}

function Mistake({ b, path }) {
  return (
    <div className="sg-note sg-mis">
      <span className="sg-note-ic"><Icon as={AlertTriangle} /></span>
      <div className="sg-mis-body">
        <div className="sg-note-k">Common mistake</div>
        <div className="sg-mis-row bad"><span>Students write</span><T as="p" v={b.w} path={[...path, 'w']} ph="What students write" /></div>
        <div className="sg-mis-row good"><span>Correct</span><T as="p" v={b.r} path={[...path, 'r']} ph="The correct answer" /></div>
      </div>
    </div>
  );
}

function QuickCheck({ b, path }) {
  const { editing } = useGuide();
  const [open, setOpen] = useState(false);
  const show = open || editing;
  return (
    <div className="sg-note sg-qc">
      <div className="sg-note-k">Quick check</div>
      <T as="p" className="sg-qc-q" v={b.q} path={[...path, 'q']} ph="Question" />
      {!editing && <button type="button" className="sg-btn" onClick={() => setOpen(o => !o)} aria-expanded={open}>{open ? 'Hide answer' : 'Reveal answer'}</button>}
      {show && <T as="p" className="sg-qc-a" v={b.a} path={[...path, 'a']} ph="Answer" />}
    </div>
  );
}

// ---------- practical guidance layout ----------

/** Title strip of a task: "WORD · CLASS GUIDE", its number, the brief, the time and the topics it practises. */
/** The skills a guide practises: a stack of cards that fans out on hover and lays out side by side when pressed. */
function SkillStack({ tags }) {
  const [open, setOpen] = useState(false);
  if (!tags.length) return null;
  return (
    <button type="button" className={`sg-skills ${open ? 'open' : ''}`} aria-expanded={open} title={open ? 'Stack the skills' : 'Show all skills'} onClick={() => setOpen(o => !o)}>
      {tags.map((t, i) => <span key={i} style={{ zIndex: tags.length - i }} dangerouslySetInnerHTML={{ __html: cleanHtml(t) }} />)}
    </button>
  );
}

function PTask({ b, path }) {
  const { editing, set, remove } = useGuide();
  const list = [...path, 'tags'];
  const tags = b.tags || [];
  return (
    <header className="sg-ptask">
      <T as="div" className="sg-pt-k" v={b.kicker} path={[...path, 'kicker']} ph="WORD · CLASS GUIDE" />
      <div className="sg-pt-main">
        <T as="span" className="sg-pt-no" v={b.no} path={[...path, 'no']} ph="1" />
        <div>
          <T as="div" className="sg-pt-label" v={b.label} path={[...path, 'label']} ph="Class Guide" />
        </div>
      </div>
      <div className="sg-pt-meta">
        <span className="sg-pt-time"><Icon as={Clock} />
          {editing
            ? <><input type="number" min="0" className="sg-pt-min" aria-label="Minutes" value={b.minutes ?? ''} onChange={(e) => set([...path, 'minutes'], Number(e.target.value) || 0, `min${path.join('.')}`)} /> min</>
            : <>{b.minutes >= 60 && b.minutes % 60 === 0 ? `${b.minutes / 60} h` : `${b.minutes} min`}</>}
        </span>
        {editing ? (
          <ul className="sg-chips sg-chips-sm">
            {tags.map((t, i) => (
              <li key={i}><T v={t} path={[...list, i]} ph="Topic" />
                <button type="button" className="sg-chip-x" aria-label="Remove" onClick={() => remove([...list], i)}><Icon as={X} /></button>
              </li>
            ))}
          </ul>
        ) : <SkillStack tags={tags} />}
        <AddItem list={list} at={tags.length} make={() => 'New topic'} label="topic" />
      </div>
      {editing && (
        <div className="sg-pt-files">
          <b>Files to hand in</b>
          <ul className="sg-chips sg-chips-sm">
            {(b.files || []).map((t, i) => (
              <li key={i}><T v={t} path={[...path, 'files', i]} ph="Evidence document" />
                <button type="button" className="sg-chip-x" aria-label="Remove required file" onClick={() => remove([...path, 'files'], i)}><Icon as={X} /></button>
              </li>
            ))}
          </ul>
          <AddItem list={[...path, 'files']} at={(b.files || []).length} make={() => 'New file'} label="file" />
        </div>
      )}
    </header>
  );
}

function PTip({ b, path }) {
  return (
    <div className="sg-note sg-tip sg-ptip">
      <span className="sg-note-ic"><Icon as={Lightbulb} /></span>
      <div>
        <div className="sg-note-k">Pro tip</div>
        <T as="p" v={b.h} path={[...path, 'h']} ph="Tip" />
      </div>
    </div>
  );
}

/** The numbered steps. Each step can carry a "take a screenshot" box for the evidence document. */
/** Identifies a step by its wording, so ticks stay with it when steps are added or moved. */
export const stepKey = (block, text) => {
  let h = 0;
  for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return `${block}:${(h >>> 0).toString(36)}`;
};

function PSteps({ b, path }) {
  const { editing, ticks, flags, add, set } = useGuide();
  const list = [...path, 'items'];
  // Steps whose evidence box was opened with the camera button but not typed in yet
  const [opened, setOpened] = useState({});
  const start = Number(b.start) || 1;
  // A step that has just been added opens up into place
  const [fresh, setFresh] = useState(-1);
  const before = useRef(b.items);
  useLayoutEffect(() => {
    const old = before.current;
    before.current = b.items;
    if (b.items.length === old.length + 1) setFresh(b.items.findIndex((s, i) => s !== old[i]));
  }, [b.items]);
  // Each bullet inside a step gets its own small tick. The bullets are part of the step's text, so they are wired up here.
  const rows = useRef(null);
  useEffect(() => {
    rows.current?.querySelectorAll('.sg-pstep').forEach((row, i) => {
      row.querySelectorAll('.sg-pstep-t li').forEach((li, j) => {
        if (!ticks || !b.items[i]) return;
        li.classList.add('sg-sub');
        li.dataset.tick = `${stepKey(b.id, b.items[i][0])}.${j}`;
        li.setAttribute('role', 'checkbox');
        li.setAttribute('tabindex', '0');
        li.setAttribute('aria-checked', String(ticks.has(li.dataset.tick)));
      });
    });
  });
  const tickBullet = (e) => {
    const li = e.target.closest?.('li[data-tick]');
    if (!li || !ticks || (e.type === 'keydown' && e.key !== ' ' && e.key !== 'Enter')) return;
    e.preventDefault();
    ticks.toggle(li.dataset.tick);
  };
  return (
    <>
      <ol ref={rows} className="sg-psteps" start={start} onClick={tickBullet} onKeyDown={tickBullet}>
        {b.items.map((s, i) => (
          <li key={i} className={`sg-li sg-pstep ${ticks ? 'tickable' : ''} ${ticks?.has(stepKey(b.id, s[0])) ? 'done' : ''} ${flags?.has(start + i) ? 'flagged' : ''} ${editing && fresh === i ? 'sg-new' : ''}`} onAnimationEnd={(e) => { if (e.animationName === 'sg-new') setFresh(-1); }} {...sortAttrs(list, i)}>
            <span key={start + i} className="sg-pstep-n">{start + i}</span>
            <div className="sg-pstep-b">
              {flags?.has(start + i) && <small className="sg-flag">Your teacher asked you to check this step again</small>}<T as="p" className="sg-pstep-t" v={s[0]} path={[...list, i, 0]} ph="Step" />
              {(s[1] || (editing && opened[`${b.items.length}:${i}`])) && (
                <div className="sg-evid">
                  <Icon as={Camera} /><T as="span" v={s[1]} path={[...list, i, 1]} ph="What to screenshot" />
                  {editing && (
                    <button type="button" className="sg-evid-x" title="Remove the screenshot box" aria-label={`Remove the screenshot box of step ${start + i}`} onClick={() => { setOpened(o => ({ ...o, [`${b.items.length}:${i}`]: false })); if (s[1]) set([...list, i, 1], ''); }}><Icon as={X} /></button>
                  )}
                </div>
              )}
            </div>
            {ticks && <input type="checkbox" className="sg-check" checked={ticks.has(stepKey(b.id, s[0]))} onChange={() => ticks.toggle(stepKey(b.id, s[0]))} aria-label={`I have done step ${start + i}`} />}
            <ItemBar list={list} i={i}>
              {!s[1] && !opened[`${b.items.length}:${i}`] && (
                <button type="button" className="sg-evid-add" title="Add evidence to screenshot" aria-label={`Add evidence to step ${start + i}`} onClick={() => setOpened(o => ({ ...o, [`${b.items.length}:${i}`]: true }))}><Icon as={Camera} /></button>
              )}
            </ItemBar>
            {editing && <button type="button" className="sg-step-add" title="Add a step here" aria-label={`Add a step after step ${start + i}`} onClick={() => add(list, i + 1, ['New step', ''])}><Icon as={Plus} /></button>}
          </li>
        ))}
      </ol>
      <AddItem list={list} at={b.items.length} make={() => ['New step', '']} label="step" />
    </>
  );
}

function PMist({ b, path }) {
  const list = [...path, 'items'];
  return (
    <div className="sg-note sg-mis sg-pmist">
      <span className="sg-note-ic"><Icon as={AlertTriangle} /></span>
      <div className="sg-mis-body">
        <div className="sg-note-k"><T v={b.title} path={[...path, 'title']} ph="Common mistakes" /> <small><T v={b.sub} path={[...path, 'sub']} ph="watch out for these" /></small></div>
        <ul>
          {b.items.map((x, i) => (
            <li key={i} className="sg-li" {...sortAttrs(list, i)}><T v={x} path={[...list, i]} ph="A mistake to avoid" /><ItemBar list={list} i={i} /></li>
          ))}
        </ul>
        <AddItem list={list} at={b.items.length} make={() => 'New mistake'} label="mistake" />
      </div>
    </div>
  );
}

// ---------- practical activities ----------

/** Mounts one activity element and keeps the teacher's reworded labels applied to it. */
const DemoHost = forwardRef(function DemoHost({ tag, map }, hostRef) {
  const [state, setState] = useState('loading');
  const mapRef = useRef(map);
  mapRef.current = map || {};
  const elRef = useRef(null);

  useEffect(() => {
    let live = true;
    loadDemos().then(() => live && setState('ready'), () => live && setState('error'));
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (state !== 'ready') return undefined;
    const el = elRef.current;
    if (!el?.shadowRoot) return undefined;
    return watchOverrides(el.shadowRoot, () => mapRef.current);
  }, [state]);

  useEffect(() => {
    if (state === 'ready' && elRef.current?.shadowRoot) applyOverrides(elRef.current.shadowRoot, map || {});
  }, [map, state]);

  if (state === 'error') return <p className="sg-muted">This activity could not be loaded. Check your connection and reload the page.</p>;
  if (state === 'loading') return <p className="sg-muted">Loading the activity…</p>;
  return React.createElement(tag, { ref: (el) => { elRef.current = el; if (hostRef) hostRef.current = el; } });
});

const ACTIVITY_ICON = {
  ipo: Calculator, compiler: Cpu, linker: Link2, keyboard: Keyboard, printer3d: Printer, speaker: Volume2, actuator: CircuitBoard,
  access: Database, hdd: HardDrive, cd: Disc, wifi: Wifi, hubswitch: Network, router: Router, protocol: ArrowLeftRight,
  http: Lock, ftp: UploadCloud, urlgame: LinkIcon, webterms: BookOpen, browser: Globe,
  audioconf: Phone, videoconf: Video, virus: Bug, virussigns: AlertTriangle, antivirus: ShieldCheck
};

/** A practical activity as a bold card that stands out from the notes: icon, what to do, a Start button. The demo opens below it. */
function TryIt({ b, path }) {
  const { editing, set } = useGuide();
  const [open, setOpen] = useState(editing);
  const [mounted, setMounted] = useState(editing);
  const [wording, setWording] = useState(false);
  const hostRef = useRef(null);
  const done = useTried().has(b.id);
  const toggle = () => {
    setMounted(true);
    setOpen(o => !o);
    if (!editing && !open) markTried(b.id);
  };
  const Glyph = ACTIVITY_ICON[b.t] || Play;

  return (
    <div className={`sg-try ${open ? 'open' : ''} ${done && !editing ? 'done' : ''}`} id={`act-${b.id}`}>
      <div className="sg-try-head">
        <span className="sg-try-ic" aria-hidden="true"><Glyph className="sg-i" /></span>
        <div className="sg-try-text">
          <span className="sg-try-tag">
            <Icon as={Play} />Hands-on activity
          </span>
          <T as="h3" v={b.title} path={[...path, 'title']} ph="Activity title" />
          <T as="p" v={b.ins} path={[...path, 'ins']} ph="What should students do?" />
        </div>
        <button type="button" className="sg-try-go" onClick={toggle} aria-expanded={open}>
          {open ? 'Close' : done && !editing ? 'Try again' : 'Start'}<Icon as={open ? ChevronDown : Play} />
        </button>
      </div>
      {mounted && (
        <div className="sg-try-body" hidden={!open}>
          <DemoHost tag={ACTIVITY_TAGS[b.t]} map={b.tx} ref={hostRef} />
          {editing && (
            <div className="sg-try-edit">
              <button type="button" className="sg-btn" onClick={() => setWording(true)}><Icon as={Pencil} />Edit the wording inside this activity</button>
              {b.tx && Object.keys(b.tx).length > 0 && <span className="sg-muted">{Object.keys(b.tx).length} label{Object.keys(b.tx).length === 1 ? '' : 's'} reworded</span>}
            </div>
          )}
        </div>
      )}
      {wording && <ActivityWording host={hostRef} value={b.tx || {}} onClose={() => setWording(false)} onSave={(map) => { set([...path, 'tx'], map); setWording(false); }} />}
    </div>
  );
}

/** Lists the words visible inside an activity so each can be reworded: original on the left, your wording on the right. */
function ActivityWording({ host, value, onClose, onSave }) {
  const [texts] = useState(() => (host.current?.shadowRoot ? collectTexts(host.current.shadowRoot) : []));
  const [draft, setDraft] = useState(() => Object.fromEntries(texts.map(t => [t, value[t] ?? t])));
  const isChanged = (t) => (draft[t] ?? t).trim() !== t;
  const changed = texts.filter(isChanged).length;
  const save = () => {
    const out = {};
    texts.forEach((t) => { const next = (draft[t] || '').trim(); if (next && next !== t) out[t] = next; });
    onSave(out);
  };
  return (
    <Dialog open size="wide" className="sg-wd" onClose={onClose} labelledBy="wording-title">
      <DialogHeader id="wording-title" icon={Pencil} title="Edit the wording" sub="Change any label, caption or step shown in this activity. Step through the activity to reveal more of its text." onClose={onClose} />
      <div className="sg-wd-body">
        {texts.length === 0 && (
          <div className="sg-wd-empty">
            <b>Nothing to edit yet</b>
            <p>Open the activity and press its buttons so more text appears, then come back here.</p>
          </div>
        )}
        {texts.length > 0 && (
          <>
            <div className="sg-wd-cols" aria-hidden="true"><span>Original</span><span>Your wording</span></div>
            {texts.map((t) => (
              <div key={t} className={`sg-wd-row ${isChanged(t) ? 'changed' : ''}`}>
                <p className="sg-wd-orig">{t}</p>
                <textarea
                  className="inp"
                  rows={Math.min(6, Math.max(1, Math.ceil(t.length / 44)))}
                  value={draft[t] ?? ''}
                  aria-label={`Wording for “${t}”`}
                  onChange={(e) => setDraft(d => ({ ...d, [t]: e.target.value }))}
                />
                {isChanged(t) && (
                  <button type="button" className="sg-wd-undo" title="Put the original back" aria-label="Put the original wording back" onClick={() => setDraft(d => ({ ...d, [t]: t }))}><Icon as={RotateCcw} /></button>
                )}
              </div>
            ))}
          </>
        )}
      </div>
      <div className="sg-wd-foot">
        <span className="sg-wd-count">{changed ? `${changed} changed` : 'No changes yet'}</span>
        <button type="button" className="btn o" onClick={() => onSave({})}>Restore all original</button>
        <button type="button" className="btn o" onClick={onClose}>Cancel</button>
        <button type="button" className="btn p" onClick={save} disabled={!texts.length}>Save wording</button>
      </div>
    </Dialog>
  );
}

// ---------- one block, with its editing bar ----------

const VIEWS = { def: Def, flow: Flow, tree: Tree, cards: Cards, parts: Parts, chips: Chips, meter: Meter, table: Table, tabs: Tabs, ptask: PTask, ptip: PTip, psteps: PSteps, pmist: PMist, hint: Hint, mis: Mistake, qc: QuickCheck };

export function BlockView({ b, path, index }) {
  const ctx = useGuide();
  const View = isActivity(b.t) ? TryIt : VIEWS[b.t];
  if (!View) return null;
  const list = path.slice(0, -1);
  return (
    <article className={`sg-block sg-b-${isActivity(b.t) ? 'try' : b.t}`} data-id={b.id} {...sortAttrs(list, index)}>
      {ctx.editing && (
        <div className="sg-bbar" role="group" aria-label={`${kindOf(b.t)?.label || b.t} block controls`}>
          <span className="sg-bbar-k">{kindOf(b.t)?.label || b.t}</span>
          <Grip list={list} i={index} label="Drag to move this block" />
          <button type="button" className="x" title="Delete this block" aria-label="Delete this block" onClick={() => ctx.remove(list, index)}><Icon as={Trash2} /></button>
        </div>
      )}
      <View b={b} path={path} />
    </article>
  );
}
