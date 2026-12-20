const mongoose = require('mongoose');

// One thing a student's browser reported during an in-site class: a foul (left the screen) or a change inside the meeting.
const liveEventSchema = new mongoose.Schema({
  session: { type: mongoose.Schema.ObjectId, ref: 'LiveSession', required: true },
  student: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true },
  at: { type: Date, default: Date.now },
  durationMs: { type: Number, default: 0 },
  detail: { type: String, default: '' }
}, { timestamps: false });

liveEventSchema.index({ session: 1, student: 1, at: 1 });

module.exports = mongoose.model('LiveEvent', liveEventSchema);
