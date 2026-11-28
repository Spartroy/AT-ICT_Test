const mongoose = require('mongoose');

/** An editable list: a Production checklist or a Playbook section ('checklist:first-reel', 'playbook:rhythm' ...), or the module settings. */
const schema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  group: { type: String, enum: ['checklist', 'playbook', 'settings'], required: true },
  title: { type: String, default: '' },
  tag: { type: String, default: '' },
  order: { type: Number, default: 0 },
  items: { type: [{ text: { type: String, maxlength: 400 }, done: { type: Boolean, default: false }, _id: false }], default: [] },
  enabled: { type: Boolean, default: false },       // settings notes only
  updatedBy: { type: mongoose.Schema.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('SchedulerNote', schema);
