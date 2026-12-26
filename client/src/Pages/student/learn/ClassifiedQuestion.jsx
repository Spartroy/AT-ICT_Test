import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { InkLayer, useFittedPage } from './handwriting';

// The dotted blanks printed inside a sentence. The server splits on the same pattern to mark them.
const GAP = /((?:…{2,}|\.{4,})[.…]*)/;

const Marks = ({ n }) => <span className="cls-marks">{n} mark{n === 1 ? '' : 's'}</span>;

/** Is this word already written in one of the boxes? Whole words only: "hard" is not in "hardware". */
const written = (lines, word) => {
  const want = new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`, 'i');
  return Object.values(lines).some(text => want.test(text));
};

/** Restarts the "word arrives" animation on a box. */
const land = (box) => {
  box.classList.remove('cls-land');
  void box.offsetWidth; // eslint-disable-line no-void
  box.classList.add('cls-land');
};

/** A column heading on two lines at most: a short label never wraps, with its ✓ underneath. */
const Head = ({ text }) => {
  const tick = /\s*\(✓\)\s*$/.test(text);
  const label = text.replace(/\s*\(✓\)\s*$/, '');
  const short = label.length <= 16;
  return (
    <th className={short ? 'short' : 'long'}>
      {label}
      {tick && label && (short ? <span>(✓)</span> : ' (✓)')}
      {tick && !label && '(✓)'}
    </th>
  );
};

/** One question drawn as the book prints it: blanks, answer lines and boxes to fill, and a word bank to drag from. */
export default function ClassifiedQuestion({ item, value, onChange }) {
  const { lines = {}, ticks = {}, chosen = [], ink } = value || {};
  const set = (patch) => onChange({ lines, ticks, chosen, ...(ink && { ink }), ...patch });
  const { frame, style } = useFittedPage(!!ink?.length);
  const write = (key, text) => set({ lines: { ...lines, [key]: text } });
  const tick = (key, col) => set({ ticks: { ...ticks, [key]: ticks[key] === col ? 0 : col } });
  const toggle = (word) => set({ chosen: chosen.includes(word) ? chosen.filter(w => w !== word) : [...chosen, word] });

  // A word is dragged onto a box (mouse, pen or finger), or tapped and then the box is tapped.
  const root = useRef(null);
  const dragged = useRef(false);
  const [held, setHeld] = useState('');
  const [ghost, setGhost] = useState(null);
  const latest = useRef(write);
  latest.current = write;

  /**
   * A box holds one word: a new one takes the old one's place, and the old one goes back to the bank. Only a bank
   * with its own marks for several words and a single line ("circle two") collects them side by side.
   */
  const several = item.blocks.some((b, i) => b.t === 'bank' && item.blocks[i + 1]?.t === 'm' && item.blocks[i + 1].n > 1 && item.blocks[i + 2]?.t === 'a');
  const place = (box, word) => {
    const now = box.value.trim();
    latest.current(box.dataset.drop, several && box.tagName === 'TEXTAREA' && now ? `${now} ${word}` : word);
    land(box);
  };
  const boxAt = (e) => {
    const box = document.elementFromPoint?.(e.clientX, e.clientY)?.closest('[data-drop]');
    return box && root.current?.contains(box) ? box : null;
  };
  const grab = (word) => (down) => {
    if (down.button) return;
    dragged.current = false;
    let over = null;
    const move = (e) => {
      if (!dragged.current && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6) return;
      dragged.current = true;
      over?.classList.remove('cls-over');
      over = boxAt(e);
      over?.classList.add('cls-over');
      setGhost({ word, x: e.clientX, y: e.clientY });
    };
    const end = (e) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      over?.classList.remove('cls-over');
      setGhost(null);
      const box = dragged.current && e.type === 'pointerup' ? boxAt(e) : null;
      if (box) place(box, word);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const tap = (word) => () => {
    if (dragged.current) { dragged.current = false; return; }
    if (item.type === 'pick') toggle(word);
    else setHeld(h => (h === word ? '' : word));
  };
  const drop = (e) => {
    if (!held) return;
    place(e.currentTarget, held);
    setHeld('');
  };

  const box = (key, label) => ({ 'data-drop': key, 'aria-label': label, value: lines[key] || '', onChange: e => write(key, e.target.value), onClick: drop });

  const sentence = (b, i) => {
    let gap = 0;
    const alone = b.runs.every(([text]) => !text.replace(new RegExp(GAP, 'g'), '').trim());
    return b.runs.map(([text, bold], r) => {
      const parts = text.split(GAP).map((bit, j) => {
        if (!(j % 2)) return bit;
        const k = gap++;
        return <input key={j} type="text" autoComplete="off" className={`cls-gap ${alone ? 'wide' : ''}`} {...box(`${i}.g${k}`, `Blank ${k + 1}`)} />;
      });
      return bold ? <b key={r}>{parts}</b> : <React.Fragment key={r}>{parts}</React.Fragment>;
    });
  };

  // A word leaves the bank once it is used, unless there are more spaces than words (so a word is needed twice)
  const spaces = item.blocks.reduce((n, b) => {
    if (b.t === 'a') return n + 1;
    if (b.t === 'p') return n + b.runs.reduce((m, [text]) => m + Math.floor(text.split(GAP).length / 2), 0);
    if (b.t === 'table' && !b.head.some(h => h.includes('✓'))) return n + b.rows.flat().filter(c => !c).length;
    return n;
  }, 0);
  const used = (b, word) => item.type !== 'pick' && b.words.length >= spaces && written(lines, word);

  return (
    <div ref={frame}>
    <div ref={root} className={`cls-body ${held || ghost ? 'holding' : ''}`} style={style}>
      {item.blocks.map((b, i) => {
        if (b.t === 'x') return null; // a space the book printed twice
        // marks sit beside the text they belong to, as in the book
        if (b.t === 'p') return <p key={i} className="cls-p"><span>{sentence(b, i)}</span>{item.blocks[i + 1]?.t === 'm' && <Marks n={item.blocks[i + 1].n} />}</p>;
        if (b.t === 'm') return item.blocks[i - 1]?.t === 'p' ? null : <Marks key={i} n={b.n} />;
        if (b.t === 'a') {
          return (
            <label key={i} className="cls-write">
              {b.label && <em>{b.label}</em>}
              <textarea rows={b.rows} {...box(String(i), b.label ? `Answer ${b.label}` : 'Your answer')} />
            </label>
          );
        }
        if (b.t === 'bank') {
          return (
            <div key={i} className="cls-bank">
              <small>{item.type === 'pick' ? 'Tap your choices' : 'Word bank — drag a word into a box'}</small>
              {b.words.map(word => (
                <button key={word} type="button" className={`qz-word ${used(b, word) ? 'used' : ''}`} disabled={used(b, word)} aria-pressed={item.type === 'pick' ? chosen.includes(word) : held === word} onPointerDown={grab(word)} onClick={tap(word)}>{word}</button>
              ))}
            </div>
          );
        }
        const boxes = b.head.some(h => h.includes('✓'));
        return (
          <div key={i} className="cls-table">
            <table>
              <thead><tr>{b.head.map((h, c) => <Head key={c} text={h} />)}</tr></thead>
              <tbody>
                {b.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, c) => {
                      if (cell) return <td key={c}>{cell}</td>;
                      if (!boxes) return <td key={c}><input type="text" autoComplete="off" {...box(`${i}.${r}.${c}`, `${row[0] || `Row ${r + 1}`}: ${b.head[c]}`)} /></td>;
                      const on = ticks[`${i}.${r}`] === c;
                      return <td key={c} className="mid"><button type="button" role="checkbox" aria-checked={on} aria-label={`${row[0]}: ${b.head[c]}`} className={`qz-tickbox ${on ? 'on' : ''}`} onClick={() => tick(`${i}.${r}`, c)}>{on ? '✓' : ''}</button></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      {ghost && createPortal(<span className="cls-ghost" style={{ left: ghost.x, top: ghost.y }}>{ghost.word}</span>, document.body)}
      <InkLayer uid={item.uid} ink={ink} onInk={next => set({ ink: next })} />
    </div>
    </div>
  );
}
