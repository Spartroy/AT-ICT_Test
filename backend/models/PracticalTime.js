const mongoose = require('mongoose');

// One student's timing of one practical guide or task: the attempt under way (`run`) and the best recorded time.
const schema = new mongoose.Schema({
  student: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  guide: { type: String, required: true },
  run: { type: mongoose.Schema.Types.Mixed, default: null },
  best: { type: Number, default: null }, // seconds
  bestAt: { type: Date, default: null },
  last: { type: Number, default: null },
  tries: { type: Number, default: 0 },
  // every time Finish was pressed, handed in or not, for tuning the book times
  runs: { type: [new mongoose.Schema({ seconds: Number, at: Date }, { _id: false })], default: [] },
  done: { type: [String], default: [] }, // steps the student ticked off
  hard: { type: String, default: '', maxlength: 1000 } // what they found hard, for the teacher
}, { timestamps: true, minimize: false });

schema.index({ student: 1, guide: 1 }, { unique: true });
schema.index({ guide: 1, best: 1 });

module.exports = mongoose.model('PracticalTime', schema);
