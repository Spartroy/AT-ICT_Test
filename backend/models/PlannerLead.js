const mongoose = require('mongoose');

// Someone who finished the public Y10-Y12 planner: the student and a parent, plus what they told us. One document per student number.
const plannerLeadSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  school: { type: String, trim: true, maxlength: 80, default: '' },
  year: { type: Number, min: 8, max: 13 },
  studentPhone: { type: String, required: true, trim: true, maxlength: 20, unique: true },
  parentPhone: { type: String, required: true, trim: true, maxlength: 20, index: true },
  careers: { type: [String], default: [] },
  destinations: { type: [String], default: [] },
  favourites: { type: [String], default: [] },
  hoursPerDay: { type: Number, min: 0, max: 12 },
  summary: { type: String, maxlength: 2500, default: '' }, // the plan as sent on WhatsApp
  actions: { type: [String], default: [] }, // plan_shown, pdf_sent, sent_to_ahmad
  contacted: { type: Boolean, default: false },
  note: { type: String, maxlength: 300, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('PlannerLead', plannerLeadSchema);
