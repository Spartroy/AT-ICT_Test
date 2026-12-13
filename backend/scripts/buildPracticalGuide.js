// Builds backend/data/practicalGuideDefault.json: the practical guidance as a study-guide document
// (one chapter per application, one section per class guide / home task), the same shape the theory guide uses,
// so the teacher edits it in the same editor. Source: client/src/Pages/student/learn/practicalSkills.js (generated from the PDFs).
// Run: node backend/scripts/buildPracticalGuide.js
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../../client/src/Pages/student/learn/practicalSkills.js'), 'utf8')
  .replace(/export const /g, 'const ') + '\nmodule.exports = { APPS, GUIDES };';
const mod = { exports: {} };
// eslint-disable-next-line no-new-func
new Function('module', src)(mod);
const { APPS, GUIDES } = mod.exports;

const skills = APPS.flatMap(a => a.categories.flatMap(c => c.skills.map(s => ({ ...s, app: a.id, category: c.name }))));
const esc = (t) => String(t || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const chapters = [];
APPS.forEach((app, ai) => {
  const n = String(ai + 1);
  const guides = GUIDES.filter(g => g.app === app.id);
  const appSkills = skills.filter(s => s.app === app.id);
  const secs = [{
    id: `p-${app.id}-0`, num: `${n}.0`, title: 'Overview',
    blocks: [
      { id: `p-${app.id}-0a`, t: 'def', l: esc(app.name), h: `${esc(app.sub)}. This chapter has <b>${guides.length}</b> practical ${guides.length === 1 ? 'task' : 'tasks'} that practise <b>${appSkills.length}</b> skills from the Practical Skills Checker.` },
      { id: `p-${app.id}-0b`, t: 'cards', title: 'Skill groups in this application', items: app.categories.map(c => [esc(c.name), `${c.skills.length} ${c.skills.length === 1 ? 'skill' : 'skills'}`]) },
      { id: `p-${app.id}-0c`, t: 'hint', h: 'Work through the tasks in order. When you finish one, hand in your evidence in <b>Learn › Skill tree › Submissions</b>, then tick the skills you can do yourself.' }
    ]
  }];
  guides.forEach((g, gi) => {
    const practised = appSkills.filter(s => s.guides.includes(g.id));
    const blocks = [
      { id: `p-${g.id}-a`, t: 'def', l: esc(g.label), h: `${esc(g.brief)}<br>About <b>${g.minutes} minutes</b> · page ${g.page} of the Practical Guidance book.` },
      { id: `p-${g.id}-b`, t: 'chips', title: 'What you will practise', items: (g.tags || []).map(esc) }
    ];
    if (practised.length) blocks.push({ id: `p-${g.id}-c`, t: 'cards', title: 'Skills this task covers', items: practised.slice(0, 24).map(s => [esc(s.name), esc(s.category)]) });
    blocks.push({ id: `p-${g.id}-d`, t: 'flow', title: 'How to work', steps: [['Read', 'Read the whole task before you start'], ['Do', 'Complete each step on the computer'], ['Save', 'Save your work with the file name in the task'], ['Hand in', 'Upload your evidence in the Skill tree']] });
    secs.push({ id: `p-${g.id}`, num: `${n}.${gi + 1}`, title: esc(g.label), blocks });
  });
  chapters.push({
    id: `p-${app.id}`, key: app.id, n, title: esc(app.name), hl: esc(app.sub) + '.',
    blurb: `Step-by-step practical work for ${esc(app.name)}: ${guides.length} tasks, ${appSkills.length} skills.`,
    secs, quiz: []
  });
});

const out = path.join(__dirname, '../data/practicalGuideDefault.json');
fs.writeFileSync(out, JSON.stringify({ version: 1, chapters }, null, 1));
console.log(`Wrote ${chapters.length} chapters, ${chapters.reduce((n, c) => n + c.secs.length, 0)} sections to ${out}`);
