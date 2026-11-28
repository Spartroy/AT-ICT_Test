const mongoose = require('mongoose');

/** Instagram Insights numbers typed in by hand for a posted post (used by the Sunday review). One row per post. */
const schema = new mongoose.Schema({
  postN: { type: Number, required: true, unique: true },
  reach: { type: Number, min: 0, default: 0 },
  saves: { type: Number, min: 0, default: 0 },
  shares: { type: Number, min: 0, default: 0 },
  profileVisits: { type: Number, min: 0, default: 0 },
  whatsappMsgs: { type: Number, min: 0, default: 0 },
  recordedOn: { type: Date, default: Date.now },
  by: { type: mongoose.Schema.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('SchedulerMetric', schema);
