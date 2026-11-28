const fs = require('fs');
const mongoose = require('mongoose');
const { validationResult } = require('express-validator');
const SchedulerItem = require('../models/scheduler/SchedulerItem');
const SchedulerFile = require('../models/scheduler/SchedulerFile');
const SchedulerPost = require('../models/scheduler/SchedulerPost');
const SchedulerNote = require('../models/scheduler/SchedulerNote');
const SchedulerMetric = require('../models/scheduler/SchedulerMetric');
const rules = require('../services/schedulerRules');
const { signedUrl, resolveSafe } = require('../utils/schedulerStorage');
const { cairoParts, dateKey, timeKey } = require('../utils/cairoTime');
const { buildCsv, buildIcs } = require('../services/schedulerExport');
const { FILMING_DAYS } = require('../services/schedulerDefaults');

const ok = (res, data, code = 200) => res.status(code).json({ status: 'success', data });
const bad = (res, message, code = 400, extra = {}) => res.status(code).json({ status: 'error', message, ...extra });
const crash = (res, error, what) => { console.error(`Scheduler ${what} error:`, error); return bad(res, `Server error: ${what}`, 500); };
/** Sends the first express-validator error and returns true when the request is invalid. */
const invalid = (req, res) => {
  const errs = validationResult(req);
  if (errs.isEmpty()) return false;
  bad(res, errs.array()[0].msg, 400, { errors: errs.array().map(e => ({ path: e.path, msg: e.msg })) });
  return true;
};
const key = (type, id) => `${type}:${id}`;

/** What the calendar needs about a post (full texts come from the library, by key). */
function shapePost(p, item, thumbByItem) {
  return {
    n: p.n, week: p.week, scheduledFor: p.scheduledFor, format: p.format, kind: p.kind, note: p.note,
    itemType: p.itemType, itemId: p.itemId, status: p.status, postedAt: p.postedAt, igUrl: p.igUrl,
    title: item ? item.title : (p.placeholder && p.placeholder.title) || '',
    audience: item ? item.audience : (p.placeholder && p.placeholder.audience) || '',
    placeholder: item ? undefined : p.placeholder,
    warning: item ? item.warning : '', warningResolved: !!(item && item.warningResolved && item.warningResolved.at),
    batch: item ? item.batch : '',
    thumbUrl: item && thumbByItem.get(key(item.itemType, item.itemId)) ? signedUrl(thumbByItem.get(key(item.itemType, item.itemId))) : null,
    audit: (p.audit || []).slice(-5)
  };
}

async function loadMaps() {
  const [items, thumbs] = await Promise.all([SchedulerItem.find({}), SchedulerFile.find({ kind: 'thumb' }).select('itemType itemId')]);
  return {
    itemByKey: new Map(items.map(i => [key(i.itemType, i.itemId), i])),
    thumbByItem: new Map(thumbs.map(t => [key(t.itemType, t.itemId), t._id]))
  };
}

const summarize = (posts, itemByKey, now = new Date()) => {
  const next = rules.upNext(posts);
  const nextItem = next && next.itemId ? itemByKey.get(key(next.itemType, next.itemId)) : null;
  return {
    total: posts.length,
    posted: posts.filter(p => p.status === 'posted').length,
    upNext: next ? next.n : null,
    warnSoon: posts.filter(p => rules.warnsSoon(p, p.itemId ? itemByKey.get(key(p.itemType, p.itemId)) : null, now)).map(p => p.n),
    upNextWarns: !!(next && nextItem && nextItem.warning && !(nextItem.warningResolved && nextItem.warningResolved.at))
  };
};

// GET /api/scheduler/posts
const listPosts = async (req, res) => {
  try {
    const [posts, maps] = await Promise.all([SchedulerPost.find({}).sort({ scheduledFor: 1, n: 1 }), loadMaps()]);
    ok(res, { posts: posts.map(p => shapePost(p, maps.itemByKey.get(key(p.itemType, p.itemId)), maps.thumbByItem)), summary: summarize(posts, maps.itemByKey) });
  } catch (e) { crash(res, e, 'loading posts'); }
};

// PATCH /api/scheduler/posts/:n   { status?, igUrl?, scheduledFor?, swap?: { itemType, itemId } }
const updatePost = async (req, res) => {
  try {
    if (invalid(req, res)) return;
    const post = await SchedulerPost.findOne({ n: Number(req.params.n) });
    if (!post) return bad(res, 'Post not found', 404);
    const { status, igUrl, scheduledFor, swap } = req.body;
    if (status === undefined && igUrl === undefined && scheduledFor === undefined && !swap) return bad(res, 'Nothing to change');
    const now = new Date();
    const by = req.user._id;
    const audit = [];
    const warnings = [];

    if (swap) {
      const item = await SchedulerItem.findOne({ itemType: swap.itemType, itemId: swap.itemId });
      const usedBy = item ? await SchedulerPost.findOne({ itemType: item.itemType, itemId: item.itemId }) : null;
      const problem = rules.validateSwap(post, item, usedBy);
      if (problem) return bad(res, problem, 409);
      audit.push({ at: now, by, action: 'swap', from: `${post.itemType}:${post.itemId}`, to: `${item.itemType}:${item.itemId}` });
      post.itemType = item.itemType;
      post.itemId = item.itemId;
    }

    if (scheduledFor !== undefined) {
      const problem = rules.validateReschedule(post, scheduledFor, now);
      if (problem) return bad(res, problem, 422);
      const when = new Date(scheduledFor);
      if (when.getTime() !== post.scheduledFor.getTime()) {
        audit.push({ at: now, by, action: 'reschedule', from: post.scheduledFor.toISOString(), to: when.toISOString() });
        post.scheduledFor = when;
        const others = await SchedulerPost.find({ n: { $ne: post.n } }).select('n status scheduledFor');
        warnings.push(...rules.findConflicts(others, post.n, when).map(o => ({ n: o.n, scheduledFor: o.scheduledFor, message: `Post ${o.n} is within 3 hours of this time` })));
      }
    }

    if (status !== undefined && status !== post.status) {
      if (!rules.canTransition(post.status, status)) return bad(res, `A ${post.status} post cannot become ${status}`, 409);
      audit.push({ at: now, by, action: 'status', from: post.status, to: status });
      post.status = status;
      if (status === 'posted') { post.postedAt = now; post.postedBy = by; } else { post.postedAt = undefined; post.postedBy = undefined; post.igUrl = ''; }
    }
    if (igUrl !== undefined && post.status === 'posted') post.igUrl = igUrl;

    post.audit.push(...audit);
    await post.save();
    const maps = await loadMaps();
    ok(res, { post: shapePost(post, maps.itemByKey.get(key(post.itemType, post.itemId)), maps.thumbByItem), warnings });
  } catch (e) { crash(res, e, 'saving the post'); }
};

// GET /api/scheduler/library
const listLibrary = async (req, res) => {
  try {
    const [items, files, posts] = await Promise.all([SchedulerItem.find({}).sort({ itemType: 1, itemId: 1 }), SchedulerFile.find({}), SchedulerPost.find({ itemId: { $ne: null } }).select('n scheduledFor status itemType itemId')]);
    const postByItem = new Map(posts.map(p => [key(p.itemType, p.itemId), p]));
    const filesByItem = new Map();
    files.filter(f => f.itemId).forEach(f => { const k = key(f.itemType, f.itemId); (filesByItem.get(k) || filesByItem.set(k, []).get(k)).push(f); });
    const fileView = (f) => ({ id: f._id, label: f.label, filename: f.filename, kind: f.kind, size: f.size, url: signedUrl(f._id) });
    const decks = files.filter(f => f.kind === 'deck');

    const out = items.map((i) => {
      const k = key(i.itemType, i.itemId);
      const mine = filesByItem.get(k) || [];
      const thumb = mine.find(f => f.kind === 'thumb');
      const hookDeck = i.itemType === 'Single' && i.setName === 'Hook' ? decks.find(d => d.appliesTo === 'Hook') : null;
      const post = postByItem.get(k);
      return {
        itemType: i.itemType, itemId: i.itemId, setName: i.setName, title: i.title, audience: i.audience, caption: i.caption, hashtags: i.hashtags,
        sourceNote: i.sourceNote, warning: i.warning, warningResolved: i.warningResolved && i.warningResolved.at ? { at: i.warningResolved.at, note: i.warningResolved.note } : null,
        voiceoverAr: i.voiceoverAr, beats: i.beats, duration: i.duration, batch: i.batch, script: i.itemType === 'Reel' ? i.script : undefined,
        thumbUrl: thumb ? signedUrl(thumb._id) : null,
        files: mine.filter(f => f.kind === 'download').map(fileView),
        pptx: [...mine.filter(f => f.kind === 'pptx'), ...(hookDeck ? [hookDeck] : [])].map(fileView),
        scheduled: post ? { n: post.n, scheduledFor: post.scheduledFor, status: post.status } : null
      };
    });
    ok(res, { items: out, decks: decks.map(fileView), filmingDays: FILMING_DAYS });
  } catch (e) { crash(res, e, 'loading the library'); }
};

// GET /api/scheduler/files/:id (signed link, or a teacher's bearer token)
const streamFile = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'File not found', 404);
    const file = await SchedulerFile.findById(req.params.id);
    const full = file && resolveSafe(file.path);
    if (!full || !fs.existsSync(full)) return bad(res, 'File not found', 404);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Length', fs.statSync(full).size);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); // the site and the API are different origins; the signed link is what protects the file
    if (file.kind !== 'thumb') res.setHeader('Content-Disposition', `attachment; filename="${file.filename.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`);
    fs.createReadStream(full).pipe(res);
  } catch (e) { crash(res, e, 'sending the file'); }
};

// POST /api/scheduler/warnings/:type/:id/resolve   { note }
const resolveWarning = async (req, res) => {
  try {
    if (invalid(req, res)) return;
    const item = await SchedulerItem.findOneAndUpdate(
      { itemType: req.params.type, itemId: req.params.id, warning: { $ne: '' } },
      { warningResolved: { at: new Date(), by: req.user._id, note: req.body.note } }, { new: true });
    if (!item) return bad(res, 'Nothing to resolve for that item', 404);
    ok(res, { warningResolved: { at: item.warningResolved.at, note: item.warningResolved.note } });
  } catch (e) { crash(res, e, 'resolving the warning'); }
};

// GET /api/scheduler/checklist  (all editable lists: Production checklist and Playbook sections)
const listNotes = async (req, res) => {
  try {
    const notes = await SchedulerNote.find({ group: { $in: ['checklist', 'playbook'] } }).sort({ group: 1, order: 1 });
    ok(res, { notes: notes.map(n => ({ key: n.key, group: n.group, title: n.title, tag: n.tag, items: n.items })) });
  } catch (e) { crash(res, e, 'loading the lists'); }
};

// POST /api/scheduler/checklist   { key, items: [{ text, done }] }
const saveNote = async (req, res) => {
  try {
    if (invalid(req, res)) return;
    const items = req.body.items.map(i => ({ text: String(i.text).trim(), done: !!i.done })).filter(i => i.text);
    const note = await SchedulerNote.findOneAndUpdate({ key: req.body.key, group: { $in: ['checklist', 'playbook'] } }, { items, updatedBy: req.user._id }, { new: true });
    if (!note) return bad(res, 'List not found', 404);
    ok(res, { note: { key: note.key, group: note.group, title: note.title, tag: note.tag, items: note.items } });
  } catch (e) { crash(res, e, 'saving the list'); }
};

// POST /api/scheduler/metrics   { postN, reach, saves, shares, profileVisits, whatsappMsgs }
const saveMetrics = async (req, res) => {
  try {
    if (invalid(req, res)) return;
    const post = await SchedulerPost.findOne({ n: req.body.postN });
    if (!post) return bad(res, 'Post not found', 404);
    if (post.status !== 'posted') return bad(res, 'Mark the post as posted before adding its numbers', 409);
    const { reach = 0, saves = 0, shares = 0, profileVisits = 0, whatsappMsgs = 0 } = req.body;
    const metric = await SchedulerMetric.findOneAndUpdate({ postN: post.n }, { reach, saves, shares, profileVisits, whatsappMsgs, recordedOn: new Date(), by: req.user._id }, { new: true, upsert: true });
    ok(res, { metric });
  } catch (e) { crash(res, e, 'saving the numbers'); }
};

// GET /api/scheduler/metrics?week=N  Sunday review: totals plus best and worst post by reach
const review = async (req, res) => {
  try {
    const week = req.query.week ? Number(req.query.week) : null;
    const posts = await SchedulerPost.find(week ? { week } : {}).select('n week format itemType itemId placeholder status');
    const metrics = await SchedulerMetric.find({ postN: { $in: posts.map(p => p.n) } });
    const maps = await loadMaps();
    const titleOf = (p) => { const i = maps.itemByKey.get(key(p.itemType, p.itemId)); return i ? i.title : (p.placeholder && p.placeholder.title) || ''; };
    const rows = metrics.map(m => { const p = posts.find(x => x.n === m.postN); return { postN: m.postN, title: titleOf(p), format: p.format, reach: m.reach, saves: m.saves, shares: m.shares, profileVisits: m.profileVisits, whatsappMsgs: m.whatsappMsgs }; });
    const totals = rows.reduce((t, r) => ({ reach: t.reach + r.reach, saves: t.saves + r.saves, shares: t.shares + r.shares, profileVisits: t.profileVisits + r.profileVisits, whatsappMsgs: t.whatsappMsgs + r.whatsappMsgs }), { reach: 0, saves: 0, shares: 0, profileVisits: 0, whatsappMsgs: 0 });
    const ranked = [...rows].sort((a, b) => b.reach - a.reach);
    ok(res, { week, rows, totals, best: ranked[0] || null, worst: ranked.length > 1 ? ranked[ranked.length - 1] : null });
  } catch (e) { crash(res, e, 'loading the review'); }
};

async function exportRows() {
  const [posts, maps] = await Promise.all([SchedulerPost.find({ status: 'planned' }).sort({ scheduledFor: 1 }), loadMaps()]);
  return posts.map((p) => {
    const i = maps.itemByKey.get(key(p.itemType, p.itemId));
    const parts = cairoParts(p.scheduledFor);
    return {
      n: p.n, week: p.week, date: dateKey(p.scheduledFor), time: timeKey(p.scheduledFor), scheduledFor: p.scheduledFor, weekday: parts.weekday, format: p.format,
      id: p.itemId || '', title: i ? i.title : (p.placeholder && p.placeholder.title) || '', audience: i ? i.audience : (p.placeholder && p.placeholder.audience) || '',
      caption: i ? i.caption : (p.placeholder && p.placeholder.caption) || '', hashtags: i ? i.hashtags : (p.placeholder && p.placeholder.hashtags) || ''
    };
  });
}

// GET /api/scheduler/export.csv, /export.ics  (posts still to publish, Cairo time)
const exportCsv = async (req, res) => {
  try {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="at-ict-content-calendar.csv"');
    res.send(buildCsv(await exportRows()));
  } catch (e) { crash(res, e, 'exporting'); }
};
const exportIcs = async (req, res) => {
  try {
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="at-ict-content-calendar.ics"');
    res.send(buildIcs(await exportRows()));
  } catch (e) { crash(res, e, 'exporting'); }
};

// GET/PUT /api/scheduler/settings   { remindersEnabled }
const getSettings = async (req, res) => {
  try {
    const s = await SchedulerNote.findOne({ key: 'settings:reminders' });
    ok(res, { remindersEnabled: !!(s && s.enabled) });
  } catch (e) { crash(res, e, 'loading settings'); }
};
const putSettings = async (req, res) => {
  try {
    if (invalid(req, res)) return;
    const s = await SchedulerNote.findOneAndUpdate({ key: 'settings:reminders' }, { enabled: req.body.remindersEnabled, group: 'settings', updatedBy: req.user._id }, { new: true, upsert: true });
    ok(res, { remindersEnabled: s.enabled });
  } catch (e) { crash(res, e, 'saving settings'); }
};

module.exports = { listPosts, updatePost, listLibrary, streamFile, resolveWarning, listNotes, saveNote, saveMetrics, review, exportCsv, exportIcs, getSettings, putSettings, shapePost };
