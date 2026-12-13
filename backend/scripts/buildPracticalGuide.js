// Builds backend/data/practicalGuideDefault.json from the "Practical Guidance" PDF (3rd edition).
// One chapter per application, one section per class guide / home task, in the PDF's own layout:
//   ptask (title strip: kind, number, brief, minutes, topics) -> ptip -> psteps (numbered, with evidence boxes)
//   -> table (house-style / field tables) -> pmist (common mistakes).
// The result is a first draft: the teacher fixes typos and tables in the editor (Library > Practical guidance).
//
//   node backend/scripts/buildPracticalGuide.js "C:/path/to/Practical Guidance.pdf"
// Needs `pdftotext` (poppler) on the PATH. A .txt made with `pdftotext -layout` is accepted instead of the PDF.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const SRC = process.argv[2];
if (!SRC) { console.error('Usage: node backend/scripts/buildPracticalGuide.js <Practical Guidance.pdf | layout.txt>'); process.exit(1); }
const text = /\.pdf$/i.test(SRC)
  ? execFileSync('pdftotext', ['-layout', SRC, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  : fs.readFileSync(SRC, 'utf8');
const clean = text.replace(/\r/g, '');

const APPS = [
  { id: 'word', name: 'Word', head: 'WORD', sub: 'Document production' },
  { id: 'powerpoint', name: 'PowerPoint', head: 'POWERPOINT', sub: 'Presentation authoring' },
  { id: 'access', name: 'Access', head: 'ACCESS', sub: 'Database design' },
  { id: 'excel', name: 'Excel', head: 'EXCEL', sub: 'Spreadsheets & data modelling' },
  { id: 'sharepoint', name: 'SharePoint', head: 'SHAREPOINT', sub: 'Web authoring & integration' }
];

const esc = (t) => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tidy = (t) => esc(String(t || '').replace(/["“”]\s{2,}["“”]/g, ' ').replace(/\uFFFD/g, '').replace(/\s+/g, ' ').trim());
const NOISE = /^\s*(\+20 127 458 4000|01274584000)\s*$/;
const HEADER = /^\s*(WORD|POWERPOINT|ACCESS|EXCEL|SHAREPOINT)\s*\S?\s*(CLASS GUIDE|HOME TASK)\s*$/;
const STEP = /^\s*(\d{1,2})\s+(\S.*)$/;
const EVIDENCE = /^\s*(take\s+(a\s+)?screenshots?|screenshots?\b|create an evidence document)/i;
const cells = (l) => l.trim().split(/\s{2,}/).filter(Boolean);

const guides = [];
let cur = null;
clean.split('\f').forEach((page) => {
  const lines = page.split('\n').filter(l => !NOISE.test(l) && !/^\s*\d{1,3}\s*$/.test(l));
  const head = lines.findIndex(l => HEADER.test(l));
  let from = 0;
  if (head >= 0) {
    const m = HEADER.exec(lines[head]);
    const app = APPS.find(a => a.head === m[1]);
    cur = { app, kind: /CLASS/.test(m[2]) ? 'Class Guide' : 'Home Task', lines: [] };
    guides.push(cur);
    from = head + 1;
  } else if (/^\s*MODULE \d/.test(lines.find(l => l.trim()) || '')) { cur = null; return; }
  if (cur) cur.lines.push(...lines.slice(from));
});

function parse(g) {
  const L = g.lines;
  let i = 0;
  const skipBlank = () => { while (i < L.length && !L[i].trim()) i++; };
  skipBlank();
  const no = Number((/^\s*(\d+)\s/.exec(L[i]) || [])[1]) || 0; i++;
  skipBlank();
  const brief = [];
  while (i < L.length && !/^\s*\d+\s*(min|h|hr|hrs)\b/i.test(L[i])) { if (L[i].trim()) brief.push(L[i].trim()); i++; }
  const mm = /^\s*(\d+)\s*(min|h|hr|hrs)\s*(.*)$/i.exec(L[i] || '');
  const minutes = mm ? Number(mm[1]) * (/^min/i.test(mm[2]) ? 1 : 60) : 0;
  const tags = mm ? cells(mm[3]) : [];
  i++;
  // more topic lines before the pro tip or the first step
  while (i < L.length && !/^\s*PRO TIP/.test(L[i]) && !STEP.test(L[i])) { if (L[i].trim()) tags.push(...cells(L[i])); i++; }

  const blocks = [{ t: 'ptask', kicker: `${g.app.head} · ${g.kind.toUpperCase()}`, no: String(no), label: g.kind, brief: tidy(brief.join(' ')), minutes, tags: tags.map(tidy) }];
  let tip = null;
  let steps = [];
  let start = 1;
  let table = null;
  let mist = null;
  let lastN = 0;
  let evidence = false;
  let prevBlank = false;
  let id = 0;
  const bid = (p) => `p-${g.app.id}-${g.kind === 'Class Guide' ? 'cg' : 'ht'}${no}-${p}${id++}`;
  const flushSteps = () => { if (steps.length) { blocks.push({ id: bid('s'), t: 'psteps', start, items: steps.map(s => [tidy(s.text), tidy(s.shot)]) }); start = lastN + 1; steps = []; } };
  const flushTable = () => {
    if (!table) return;
    const cols = table[0].length;
    const tidyRows = table.length > 2 && table.filter(r => r.length === cols).length >= table.length * 0.8;
    flushSteps();
    if (tidyRows) {
      const pad = (r) => Array.from({ length: cols }, (_, k) => tidy(r[k] || ''));
      blocks.push({ id: bid('t'), t: 'table', title: '', head: pad(table[0]), rows: table.slice(1).map(pad) });
    } else {
      // The PDF layout did not give clean columns: keep every line so nothing is lost, to be tidied in the editor
      blocks.push({ id: bid('t'), t: 'table', title: 'Table from the PDF: tidy up the columns', head: ['Row'], rows: table.map(r => [tidy(r.join('  |  '))]) });
    }
    table = null;
  };

  for (; i < L.length; i++) {
    const raw = L[i];
    const line = raw.trim();
    if (!line) { prevBlank = true; continue; }
    const wasBlank = prevBlank;
    prevBlank = false;
    if (/^NOTES\s*&/i.test(line)) break;
    if (/^COMMON MISTAKES/i.test(line)) { flushTable(); flushSteps(); mist = []; continue; }
    if (mist) {
      const t = line.replace(/\uFFFD/g, '').replace(/["“”]\s{2,}["“”]/g, '').trim();
      if (/^[A-Z0-9]/.test(t) || !mist.length) mist.push(t); else mist[mist.length - 1] += ` ${t}`;
      continue;
    }
    const tipm = /^PRO TIP\s*(.*)$/.exec(line);
    if (tipm) { tip = { h: tipm[1] }; continue; }
    const sm = STEP.exec(raw);
    if (sm && Number(sm[1]) === lastN + 1 && !table) { steps.push({ text: sm[2], shot: '' }); lastN = Number(sm[1]); evidence = false; continue; }
    if (sm && table && Number(sm[1]) === lastN + 1) { flushTable(); steps.push({ text: sm[2], shot: '' }); lastN = Number(sm[1]); evidence = false; continue; }
    if (tip && !steps.length && !table) { tip.h += ` ${line.replace(/["“”]\s{2,}["“”]/g, '')}`; continue; }
    if (EVIDENCE.test(raw) || (evidence && !wasBlank)) {
      evidence = true;
      const last = steps[steps.length - 1];
      if (last) last.shot = `${last.shot} ${line}`.trim();
      continue;
    }
    // a table: several columns separated by wide gaps
    const c = cells(line);
    if (table) { if (c.length >= Math.max(2, table[0].length - 2)) table.push(c); else table[table.length - 1][table[table.length - 1].length - 1] += ` ${line}`; continue; }
    if (c.length >= 3 && c.every(x => x.length < 48) && steps.length) { table = [c]; continue; }
    const last = steps[steps.length - 1];
    if (last) last.text += ` ${line}`;
  }
  flushTable(); flushSteps();
  if (tip) blocks.splice(1, 0, { id: bid('p'), t: 'ptip', h: tidy(tip.h) });
  if (mist?.length) blocks.push({ id: bid('m'), t: 'pmist', title: 'Common mistakes', sub: `watch out for these on this ${g.kind === 'Class Guide' ? 'guide' : 'task'}`, items: mist.map(tidy) });
  blocks.forEach((b, k) => { if (!b.id) b.id = bid('b'); });
  return blocks;
}

const chapters = APPS.map((app, ai) => {
  const mine = guides.filter(g => g.app === app);
  const secs = mine.map((g) => {
    const blocks = parse(g);
    const no = blocks[0].no;
    const sidx = mine.indexOf(g);
    return { id: `p-${app.id}-${g.kind === 'Class Guide' ? 'cg' : 'ht'}${no}`, num: `${ai + 1}.${sidx + 1}`, title: `${g.kind} ${no}`, blocks };
  });
  return { id: `p-${app.id}`, key: app.id, n: String(ai + 1), title: esc(app.name), hl: `${esc(app.sub)}.`, blurb: `${secs.length} practical tasks for ${esc(app.name)}: work through them in order and keep your evidence as you go.`, secs, quiz: [] };
});

const out = path.join(__dirname, '../data/practicalGuideDefault.json');
fs.writeFileSync(out, JSON.stringify({ version: 1, chapters }, null, 1));
chapters.forEach(c => c.secs.forEach((s) => {
  const st = s.blocks.filter(b => b.t === 'psteps').flatMap(b => b.items);
  const tb = s.blocks.filter(b => b.t === 'table').length;
  console.log(`${c.title.padEnd(11)} ${s.title.padEnd(13)} steps ${String(st.length).padStart(2)} (last ${s.blocks.filter(b => b.t === 'psteps').map(b => b.start + b.items.length - 1).pop()}) evidence ${st.filter(x => x[1]).length} tables ${tb} tip ${s.blocks.some(b => b.t === 'ptip') ? 'y' : '-'} mistakes ${s.blocks.find(b => b.t === 'pmist')?.items.length || 0} tags ${s.blocks[0].tags.length}`);
}));
