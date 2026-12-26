const mongoose = require('mongoose');

// What a student wrote while practising a Classified chapter on their own (homework books are ClassifiedWork).
const classifiedPracticeSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  chapter: { type: String, required: true },
  // question id -> { answer, result? }, the answer packed as in ClassifiedWork
  entries: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true, minimize: false });

classifiedPracticeSchema.index({ student: 1, chapter: 1 }, { unique: true });

module.exports = mongoose.model('ClassifiedPractice', classifiedPracticeSchema);
