import React from 'react';

/** Bold runs exactly where the book prints them. */
const Runs = ({ runs }) => runs.map(([text, bold], i) => (bold ? <b key={i}>{text}</b> : <React.Fragment key={i}>{text}</React.Fragment>));

const Marks = ({ n }) => <span className="cls-marks">{n} mark{n === 1 ? '' : 's'}</span>;

/** One question drawn as the book prints it, with its answer lines, boxes and word bank ready to use. */
export default function ClassifiedQuestion({ item, value, onChange }) {
  const { lines = {}, ticks = {}, chosen = [] } = value || {};
  const set = (patch) => onChange({ lines, ticks, chosen, ...patch });
  const write = (key, text) => set({ lines: { ...lines, [key]: text } });
  const tick = (key, col) => set({ ticks: { ...ticks, [key]: ticks[key] === col ? 0 : col } });
  const pick = (word) => set({ chosen: chosen.includes(word) ? chosen.filter(w => w !== word) : [...chosen, word] });

  return item.blocks.map((b, i) => {
    // marks sit beside the text they belong to, as in the book
    if (b.t === 'p') return <p key={i} className="cls-p"><span><Runs runs={b.runs} /></span>{item.blocks[i + 1]?.t === 'm' && <Marks n={item.blocks[i + 1].n} />}</p>;
    if (b.t === 'm') return item.blocks[i - 1]?.t === 'p' ? null : <Marks key={i} n={b.n} />;
    if (b.t === 'a') {
      return (
        <label key={i} className="cls-write">
          {b.label && <em>{b.label}</em>}
          <textarea rows={b.rows} aria-label={b.label ? `Answer ${b.label}` : 'Your answer'} value={lines[i] || ''} onChange={e => write(i, e.target.value)} />
        </label>
      );
    }
    if (b.t === 'bank') {
      return (
        <div key={i} className="cls-bank">
          <small>{item.type === 'pick' ? 'Tap your choices' : 'Word bank — choose from these'}</small>
          {b.words.map(word => (item.type === 'pick'
            ? <button key={word} type="button" className="qz-word" aria-pressed={chosen.includes(word)} onClick={() => pick(word)}>{word}</button>
            : <span key={word}>{word}</span>))}
        </div>
      );
    }
    const boxes = b.head.some(h => h.includes('✓'));
    return (
      <div key={i} className="cls-table">
        <table>
          <thead><tr>{b.head.map((h, c) => <th key={c}>{h}</th>)}</tr></thead>
          <tbody>
            {b.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => {
                  if (cell) return <td key={c}>{cell}</td>;
                  if (!boxes) return <td key={c}><input aria-label={`${row[0] || `Row ${r + 1}`}: ${b.head[c]}`} value={lines[`${i}.${r}.${c}`] || ''} onChange={e => write(`${i}.${r}.${c}`, e.target.value)} /></td>;
                  const on = ticks[`${i}.${r}`] === c;
                  return <td key={c} className="mid"><button type="button" role="checkbox" aria-checked={on} aria-label={`${row[0]}: ${b.head[c]}`} className={`qz-tickbox ${on ? 'on' : ''}`} onClick={() => tick(`${i}.${r}`, c)}>{on ? '✓' : ''}</button></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  });
}
