const mongoose = require('mongoose');

/** One entry of the content Library (carousel, single, reel script or motion graphic). Key: (itemType, itemId). */
const schema = new mongoose.Schema({
  itemType: { type: String, enum: ['Carousel', 'Single', 'Reel', 'Motion'], required: true },
  itemId: { type: String, required: true, trim: true },
  setName: { type: String, default: '' },          // singles: Brand | Hook | Legacy
  title: { type: String, required: true },
  audience: { type: String, enum: ['Students', 'Parents', 'Both'], required: true },
  caption: { type: String, default: '' },
  hashtags: { type: String, default: '' },
  sourceNote: { type: String, default: '' },
  warning: { type: String, default: '' },
  warningResolved: { at: Date, by: { type: mongoose.Schema.ObjectId, ref: 'User' }, note: String },
  voiceoverAr: { type: String, default: '' },      // motion graphics
  beats: { type: [String], default: undefined },
  duration: { type: String, default: '' },
  batch: { type: String, default: '' },            // reels: filming batch A-D
  script: { hook: [String], say: [String], end: [String] }
}, { timestamps: true });

schema.index({ itemType: 1, itemId: 1 }, { unique: true });

module.exports = mongoose.model('SchedulerItem', schema);
