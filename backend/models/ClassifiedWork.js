const mongoose = require('mongoose');

// One student's book for one Classified homework: what they wrote, and what the teacher put on it.
const classifiedWorkSchema = new mongoose.Schema({
  assignment: { type: mongoose.Schema.ObjectId, ref: 'Assignment', required: true },
  student: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  // question id -> { lines, ticks, chosen }, as the page sends it
  answers: { type: mongoose.Schema.Types.Mixed, default: {} },
  // in_progress: writing · submitted: waiting to be marked · marked: returned · redo: some questions reopened
  status: { type: String, enum: ['in_progress', 'submitted', 'marked', 'redo'], default: 'in_progress' },
  // question id -> the teacher's own mark, only where it differs from the mark scheme's
  marks: { type: mongoose.Schema.Types.Mixed, default: {} },
  // stickers and pen lines, placed as fractions of the question they sit on
  annotations: { type: [mongoose.Schema.Types.Mixed], default: [] },
  redo: { type: [String], default: [] },
  comment: { type: String, trim: true, maxlength: 2000, default: '' },
  // questions that lost marks when it was marked: { number, chapter, topic, score, max }
  lost: { type: [mongoose.Schema.Types.Mixed], default: [] },
  submittedAt: Date,
  markedAt: Date
}, { timestamps: true, minimize: false });

classifiedWorkSchema.index({ assignment: 1, student: 1 }, { unique: true });

module.exports = mongoose.model('ClassifiedWork', classifiedWorkSchema);
