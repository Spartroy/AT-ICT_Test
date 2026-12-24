const mongoose = require('mongoose');

// The revision study guides shown in the student Labs tab: the theory guide keyed 'main' and the practical guidance keyed 'practical'.
// `published` is what students read; `draft` is the teacher's work in progress.
// When `published` is empty students see the guide that ships with the app (data/studyGuideDefault.json).

const studyGuideSchema = new mongoose.Schema({
  key: {
    type: String,
    default: 'main',
    unique: true,
    immutable: true
  },
  published: { type: mongoose.Schema.Types.Mixed, default: null },
  publishedAt: { type: Date, default: null },
  publishedBy: { type: mongoose.Schema.ObjectId, ref: 'User', default: null },
  draft: { type: mongoose.Schema.Types.Mixed, default: null },
  draftSavedAt: { type: Date, default: null }
}, { timestamps: true, minimize: false });

// Returns the guide with this key, creating an empty one on first use.
studyGuideSchema.statics.getMain = function getMain(key = 'main') {
  return this.findOneAndUpdate({ key }, { $setOnInsert: { key } }, { new: true, upsert: true, setDefaultsOnInsert: true });
};

module.exports = mongoose.model('StudyGuide', studyGuideSchema);
