const mongoose = require('mongoose');

/** A private file: an item's thumbnail or download, an editable PPTX, or a master source deck (no item). `path` is relative to the storage folder. */
const schema = new mongoose.Schema({
  kind: { type: String, enum: ['thumb', 'download', 'pptx', 'deck'], required: true },
  itemType: { type: String, default: '' },
  itemId: { type: String, default: '' },
  label: { type: String, default: '' },
  appliesTo: { type: String, default: '' },        // decks only: e.g. 'Hook' shows the deck on every hook single
  path: { type: String, required: true },
  filename: { type: String, required: true },       // the name the teacher gets when downloading
  contentType: { type: String, default: 'application/octet-stream' },
  size: { type: Number, default: 0 }
}, { timestamps: true });

schema.index({ kind: 1, path: 1 }, { unique: true });
schema.index({ itemType: 1, itemId: 1 });

module.exports = mongoose.model('SchedulerFile', schema);
