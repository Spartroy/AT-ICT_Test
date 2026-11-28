const mongoose = require('mongoose');

/** One slot in the posting calendar. Proof posts have no library item; their text lives in `placeholder`. */
const auditSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now },
  by: { type: mongoose.Schema.ObjectId, ref: 'User' },
  action: { type: String, enum: ['reschedule', 'status', 'swap'], required: true },
  from: String,
  to: String
}, { _id: false });

const schema = new mongoose.Schema({
  n: { type: Number, required: true, unique: true },
  week: { type: Number, required: true },
  scheduledFor: { type: Date, required: true, index: true },
  format: { type: String, enum: ['Single', 'Carousel', 'Reel', 'Proof'], required: true },
  itemType: { type: String, default: null },
  itemId: { type: String, default: null },
  kind: { type: String, default: '' },
  note: { type: String, default: '' },
  placeholder: { title: String, caption: String, hashtags: String, audience: String },
  status: { type: String, enum: ['planned', 'posted', 'skipped'], default: 'planned' },
  postedAt: Date,
  postedBy: { type: mongoose.Schema.ObjectId, ref: 'User' },
  igUrl: { type: String, default: '' },
  audit: { type: [auditSchema], default: [] }
}, { timestamps: true });

schema.index({ itemType: 1, itemId: 1 });

module.exports = mongoose.model('SchedulerPost', schema);
