const PlannerLead = require('../models/PlannerLead');

const PHONE = /^\+?[0-9]{7,15}$/;
const clean = (v, n) => String(v ?? '').trim().slice(0, n);
const list = (v, n, len) => (Array.isArray(v) ? v.map(x => clean(x, len)).filter(Boolean).slice(0, n) : []);
const phoneOf = (v) => String(v || '').replace(/[\s\-().]/g, '');
const ACTIONS = ['plan_shown', 'pdf_sent', 'sent_to_ahmad'];

// POST /api/settings/samples/planner-lead — from the public planner. Saves (or updates) the student and parent numbers.
exports.submit = async (req, res) => {
  try {
    const b = req.body || {};
    if (b.website) return res.status(201).json({ status: 'success', data: {} }); // honeypot
    const studentPhone = phoneOf(b.studentPhone);
    const parentPhone = phoneOf(b.parentPhone);
    const name = clean(b.name, 60);
    if (name.length < 2 || !PHONE.test(studentPhone) || !PHONE.test(parentPhone)) return res.status(400).json({ status: 'error', message: 'Invalid details' });
    const action = ACTIONS.includes(b.action) ? b.action : 'plan_shown';
    const year = Number(b.year);
    const set = {
      name, school: clean(b.school, 80), parentPhone,
      careers: list(b.careers, 8, 60), destinations: list(b.destinations, 3, 40), favourites: list(b.favourites, 8, 40),
      summary: clean(b.summary, 2500)
    };
    if (year >= 8 && year <= 13) set.year = year;
    const hours = Number(b.hoursPerDay);
    if (Number.isFinite(hours)) set.hoursPerDay = Math.max(0, Math.min(12, hours));
    await PlannerLead.findOneAndUpdate({ studentPhone }, { $set: set, $addToSet: { actions: action }, $setOnInsert: { studentPhone } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    return res.status(201).json({ status: 'success', data: {} });
  } catch (err) {
    console.error('Planner lead error:', err.message);
    return res.status(500).json({ status: 'error', message: 'Could not save' });
  }
};

// GET /api/teacher/samples/planner-leads
exports.list = async (req, res) => {
  try {
    const leads = await PlannerLead.find().sort({ updatedAt: -1 }).limit(2000);
    res.json({ status: 'success', data: { total: leads.length, leads: leads.map(l => ({ id: l._id, name: l.name, school: l.school, year: l.year, studentPhone: l.studentPhone, parentPhone: l.parentPhone, careers: l.careers, destinations: l.destinations, favourites: l.favourites, hoursPerDay: l.hoursPerDay, summary: l.summary, actions: l.actions, contacted: l.contacted, note: l.note, createdAt: l.createdAt, updatedAt: l.updatedAt })) } });
  } catch (err) { res.status(500).json({ status: 'error', message: 'Could not load planner leads' }); }
};

// PATCH /api/teacher/samples/planner-leads/:id   { contacted?, note? }
exports.update = async (req, res) => {
  try {
    const patch = {};
    if (typeof req.body.contacted === 'boolean') patch.contacted = req.body.contacted;
    if (typeof req.body.note === 'string') patch.note = req.body.note.slice(0, 300);
    const lead = await PlannerLead.findByIdAndUpdate(req.params.id, patch, { new: true });
    if (!lead) return res.status(404).json({ status: 'error', message: 'Not found' });
    res.json({ status: 'success', data: {} });
  } catch (err) { res.status(500).json({ status: 'error', message: 'Could not update' }); }
};

// DELETE /api/teacher/samples/planner-leads/:id
exports.remove = async (req, res) => {
  try {
    const lead = await PlannerLead.findByIdAndDelete(req.params.id);
    if (!lead) return res.status(404).json({ status: 'error', message: 'Not found' });
    res.json({ status: 'success', data: {} });
  } catch (err) { res.status(500).json({ status: 'error', message: 'Could not delete' }); }
};
