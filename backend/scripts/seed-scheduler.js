#!/usr/bin/env node
/**
 * Content Scheduler seed (also the "migration": collections are created on first write).
 *   node scripts/seed-scheduler.js --pack "<path>/AT-ICT_Scheduler_Pack" [--uri mongodb://...]
 * Reads data/library.json, posts.json, motion_graphics.json, filming.json and copies assets/ and sources/ into the private
 * storage folder (SCHEDULER_FILES_DIR, default backend/private/scheduler). Safe to run again: everything is an upsert keyed by
 * (type, id) or n, and it never overwrites what the teacher changed (post status, dates, swaps, resolved warnings, edited lists).
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const SchedulerItem = require('../models/scheduler/SchedulerItem');
const SchedulerFile = require('../models/scheduler/SchedulerFile');
const SchedulerPost = require('../models/scheduler/SchedulerPost');
const SchedulerNote = require('../models/scheduler/SchedulerNote');
const { NOTES } = require('../services/schedulerDefaults');
const { cairoToUtc } = require('../utils/cairoTime');
const { root, contentTypeFor } = require('../utils/schedulerStorage');

const readJson = (pack, name) => JSON.parse(fs.readFileSync(path.join(pack, 'data', name), 'utf8'));

/** Copies pack/<rel> into the storage folder (skipped when the same size is already there). Returns { rel, size }. */
function store(pack, rel) {
  const from = path.join(pack, rel);
  if (!fs.existsSync(from)) throw new Error(`Missing file in the pack: ${rel}`);
  const to = path.join(root(), rel);
  const size = fs.statSync(from).size;
  if (!fs.existsSync(to) || fs.statSync(to).size !== size) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
  return { rel: rel.split(path.sep).join('/'), size };
}

const fileDoc = (kind, item, label, pack, rel, appliesTo = '') => {
  const { rel: stored, size } = store(pack, rel);
  const filename = path.basename(rel);
  return {
    kind, itemType: item ? item.type : '', itemId: item ? item.id : '', label, appliesTo, path: stored, filename, contentType: contentTypeFor(filename), size
  };
};

async function seedScheduler({ pack }) {
  const lib = readJson(pack, 'library.json');
  const posts = readJson(pack, 'posts.json');
  const mg = readJson(pack, 'motion_graphics.json');
  const film = readJson(pack, 'filming.json');

  // ---- Library items ----
  const itemOps = lib.map(i => {
    const set = {
      itemType: i.type, itemId: i.id, setName: i.set || '', title: i.title, audience: i.aud, caption: i.cap, hashtags: i.tags,
      sourceNote: i.src || '', warning: i.warn || '', batch: i.batch || (film[i.id] && film[i.id].batch) || '', duration: i.dur || (mg[i.id] && mg[i.id].dur) || ''
    };
    if (i.type === 'Motion') { set.voiceoverAr = i.vo || (mg[i.id] && mg[i.id].vo_ar) || ''; set.beats = i.beats || (mg[i.id] && mg[i.id].beats) || []; }
    if (i.type === 'Reel' && i.script) set.script = { hook: i.script.hook || [], say: i.script.say || [], end: i.script.end || [] };
    return { updateOne: { filter: { itemType: i.type, itemId: i.id }, update: { $set: set }, upsert: true } };
  });
  await SchedulerItem.bulkWrite(itemOps);

  // ---- Files: thumbnails, downloads, per-carousel PPTX, master decks ----
  const files = [];
  for (const i of lib) {
    if (i.thumb) files.push(fileDoc('thumb', i, 'Preview', pack, i.thumb));
    for (const [label, rel] of i.dl || []) files.push(fileDoc('download', i, label, pack, rel));
  }
  const carouselIds = new Set(lib.filter(i => i.type === 'Carousel').map(i => i.id));
  const pptxDir = path.join(pack, 'sources', 'carousel-pptx');
  for (const name of fs.existsSync(pptxDir) ? fs.readdirSync(pptxDir) : []) {
    const id = name.split('_')[0];
    if (!name.toLowerCase().endsWith('.pptx') || !carouselIds.has(id)) continue;
    files.push(fileDoc('pptx', { type: 'Carousel', id }, 'Download editable PPTX', pack, path.join('sources', 'carousel-pptx', name)));
  }
  const decksDir = path.join(pack, 'sources', 'master-decks');
  for (const name of fs.existsSync(decksDir) ? fs.readdirSync(decksDir) : []) {
    if (!name.toLowerCase().endsWith('.pptx')) continue;
    const hook = /singles/i.test(name);
    files.push(fileDoc('deck', null, name.replace(/\.pptx$/i, '').replace(/[_-]+/g, ' '), pack, path.join('sources', 'master-decks', name), hook ? 'Hook' : ''));
  }
  await SchedulerFile.bulkWrite(files.map(f => ({ updateOne: { filter: { kind: f.kind, path: f.path }, update: { $set: f }, upsert: true } })));

  // ---- Posts: only inserted, so a re-run never undoes a status, date or swap the teacher changed ----
  const byId = new Map(lib.map(i => [i.id, i]));
  const postOps = posts.map(p => {
    const item = p.fmt === 'Proof' ? null : byId.get(p.id);
    if (p.fmt !== 'Proof' && !item) throw new Error(`Post ${p.n} points at unknown library item ${p.id}`);
    const doc = {
      n: p.n, week: p.week, scheduledFor: cairoToUtc(p.date, p.time), format: p.fmt,
      itemType: item ? item.type : null, itemId: item ? item.id : null, kind: p.kind || '', note: p.note || '', status: 'planned'
    };
    if (!item) doc.placeholder = { title: p.title, caption: p.cap, hashtags: p.tags, audience: p.aud };
    return { updateOne: { filter: { n: p.n }, update: { $setOnInsert: doc }, upsert: true } };
  });
  await SchedulerPost.bulkWrite(postOps);

  // ---- Playbook, checklist and settings text: inserted once, then owned by the teacher ----
  await SchedulerNote.bulkWrite(NOTES.map(n => ({ updateOne: { filter: { key: n.key }, update: { $setOnInsert: n }, upsert: true } })));

  return {
    items: await SchedulerItem.countDocuments(),
    files: await SchedulerFile.countDocuments(),
    posts: await SchedulerPost.countDocuments(),
    notes: await SchedulerNote.countDocuments()
  };
}

module.exports = { seedScheduler };

if (require.main === module) {
  const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : undefined; };
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const pack = arg('pack') || process.env.SCHEDULER_PACK_DIR;
  const uri = arg('uri') || process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!pack || !uri) { console.error('Usage: node scripts/seed-scheduler.js --pack <AT-ICT_Scheduler_Pack folder> [--uri <mongodb uri>]  (or set MONGO_URI in backend/.env)'); process.exit(1); }
  mongoose.connect(uri)
    .then(() => seedScheduler({ pack: path.resolve(pack) }))
    .then((c) => { console.log('Scheduler seeded:', c); return mongoose.disconnect(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
