const mongoose = require('mongoose');

// A student's progress on the practical skill tree:
//  - submissions: the evidence they handed in for each practical guide (a guide counts as done once it has one),
//  - skills: the skills they ticked off after submitting,
//  - guides: guides marked done before submissions existed (kept so nobody loses progress).
// Ids come from the client's catalogue (e.g. "word-cg1", "word.font.bold").
const fileSchema = new mongoose.Schema({
  filename: String,
  originalName: String,
  path: String,
  size: Number,
  mimetype: String,
  slot: { type: String, default: '' } // which required item this file is
}, { _id: false });

const submissionSchema = new mongoose.Schema({
  guide: { type: String, required: true },
  note: { type: String, default: '', maxlength: 1000 },
  files: { type: [fileSchema], default: [] },
  missing: { type: [String], default: [] }, // required items not uploaded yet
  review: { // the teacher's verdict on the latest upload
    status: { type: String, enum: ['accepted', 'redo'] },
    comment: { type: String, maxlength: 1000 },
    steps: { type: [Number], default: undefined }, // step numbers to check again
    at: Date
  },
  submittedAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const schema = new mongoose.Schema({
  student: { type: mongoose.Schema.ObjectId, ref: 'User', required: true, unique: true },
  guides: { type: [String], default: [] },
  skills: { type: [String], default: [] },
  submissions: { type: [submissionSchema], default: [] },
  // Steps the teacher sent back, with the skill each one practises. Kept after the work is redone, to plan revision.
  weak: {
    type: [new mongoose.Schema({ guide: String, step: Number, skill: String, name: String, at: Date, fixedAt: Date }, { _id: false })],
    default: []
  }
}, { timestamps: true });

module.exports = mongoose.model('PracticalProgress', schema);
