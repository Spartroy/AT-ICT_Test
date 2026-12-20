const mongoose = require('mongoose');

// Where each student is right now in an in-site class. Refreshed by the browser every few seconds.
const livePresenceSchema = new mongoose.Schema({
  session: { type: mongoose.Schema.ObjectId, ref: 'LiveSession', required: true },
  student: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  clientId: { type: String, required: true }, // one per browser tab: a second tab with another id is refused
  lastSeen: { type: Date, default: Date.now },
  inRoom: { type: Boolean, default: false },
  hidden: { type: Boolean, default: false },
  focused: { type: Boolean, default: true },
  fullscreen: { type: Boolean, default: null } // null = this browser cannot do full screen
}, { timestamps: false });

livePresenceSchema.index({ session: 1, student: 1 }, { unique: true });
// Presence rows are only useful for a day
livePresenceSchema.index({ lastSeen: 1 }, { expireAfterSeconds: 24 * 3600 });

module.exports = mongoose.model('LivePresence', livePresenceSchema);
