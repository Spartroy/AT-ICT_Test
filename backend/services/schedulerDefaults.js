// Starting text for the editable Playbook and Production checklist (from the prototype). Seeded once; the teacher edits it afterwards.
const it = (...texts) => texts.map(text => ({ text, done: false }));

const NOTES = [
  { key: 'checklist:first-reel', group: 'checklist', title: 'Before the first filmed Reel posts', order: 1, items: it(
    'Finish the endings still missing in V2, N13, N16 and N21 (none are scheduled yet).',
    'N15 mentions a free session: confirm you want that, or cut it.',
    'Check “2 groups” and “5 months” in N9 and N21 are true.') },
  { key: 'playbook:rhythm-students', group: 'playbook', title: 'Sun Reel · Wed Carousel · Tue Single · Thu Reel · Sat Carousel', tag: 'Students 8:30 PM', order: 1, items: it('Sat Reel at 12:00 noon') },
  { key: 'playbook:rhythm-parents', group: 'playbook', title: 'Mon 2:00 PM Carousel · Fri 1:30 PM Single', tag: 'Parents', order: 2, items: it('P-series carousels and the parent-facing brand singles') },
  { key: 'playbook:before-every-post', group: 'playbook', title: 'Before every post', order: 3, items: it(
    'Caption starts with the hook, ends with “Send ICT on WhatsApp”', 'Number reads 0127 458 4000', 'Alt text added (describe the slide)',
    'No claim you cannot prove (see numbers to confirm)', 'Pin: R1, G1 and B01 at the top of the grid') },
  { key: 'playbook:stories', group: 'playbook', title: 'Daily Stories', tag: 'Daily Stories, 10 minutes', order: 4, items: it(
    'Sun: quiz of the day', 'Mon: poll (which chapter scares you?)', 'Tue: mark my answer', 'Wed: share the new carousel', 'Thu: question box', 'Fri: parent tip', 'Sat: weekly recap') },
  { key: 'playbook:review', group: 'playbook', title: 'Sunday review (20 minutes)', order: 5, items: it(
    'Count WhatsApp “ICT” messages and joins: write it down', 'Most shares and saves this week? Make another like it',
    'Which Reel lost people in the first 3 seconds? Rewrite the hook', 'Move post times only after 3 weeks of data') },
  { key: 'playbook:needed', group: 'playbook', title: 'Still needed from you', tag: 'Still needed from you', order: 6, items: it(
    'Student messages for proof posts (and permission to show names)',
    'Students taught, average grade, years teaching: the website and old posts disagree',
    'Decide the wording on carousel slides 16 and 25 (“Ten seats. Live sessions.”): use “10 per group”') },
  { key: 'settings:reminders', group: 'settings', title: 'Daily 18:00 Cairo reminder', enabled: false, items: [] }
];

// Suggested filming days per batch (reel scripts carry their batch letter).
const FILMING_DAYS = { A: 'Fri 11 Dec', B: 'Sat 12 Dec', C: 'Fri 18 Dec', D: 'Sat 19 Dec' };

module.exports = { NOTES, FILMING_DAYS };
