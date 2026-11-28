// Content Scheduler API against a real (in-memory) MongoDB: role guard on every route, signed files, status, reschedule and swap rules.
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.setTimeout(120000);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sched-'));
process.env.SCHEDULER_FILES_DIR = path.join(tmp, 'store');
const pack = path.join(tmp, 'pack');

const User = require('../models/User');
const DeviceSession = require('../models/DeviceSession');
const SchedulerPost = require('../models/scheduler/SchedulerPost');
const SchedulerFile = require('../models/scheduler/SchedulerFile');
const { seedScheduler } = require('../scripts/seed-scheduler');
const { signedUrl } = require('../utils/schedulerStorage');
const { requirementFor } = require('../config/assistantAccess');
const { cairoToUtc } = require('../utils/cairoTime');

const lib = [
  { type: 'Carousel', id: 'R1', title: 'Bad at ICT', aud: 'Students', cap: 'Cap R1 مرحبا', tags: '#a', src: 's', thumb: 'assets/thumbs/C_R1.jpg', warn: '', dl: [['Download carousel (PDF)', 'assets/files/Carousel_R1.pdf']] },
  { type: 'Carousel', id: 'M1', title: 'Hidden deck', aud: 'Students', cap: 'Cap M1', tags: '#a', src: 's', thumb: 'assets/thumbs/C_M1.jpg', warn: 'Hidden in your PPTX.', dl: [['Download carousel (PDF)', 'assets/files/Carousel_M1.pdf']] },
  { type: 'Carousel', id: 'G1', title: 'Spare carousel', aud: 'Students', cap: 'Cap G1', tags: '#a', src: 's', thumb: 'assets/thumbs/C_G1.jpg', warn: '', dl: [] },
  { type: 'Single', id: 'B01', title: 'Meet your tutor', aud: 'Both', cap: 'Cap B01', tags: '#a', set: 'Brand', src: 's', thumb: 'assets/thumbs/B01.jpg', dl: [] },
  { type: 'Reel', id: 'N9', title: 'Missed the start', aud: 'Students', cap: 'Cap N9', tags: '#a', src: 's', batch: 'A', warn: 'Check the numbers.', script: { hook: ['h'], say: ['s'], end: [] }, dl: [['Download script', 'assets/files/Reel_N9.txt']] },
  { type: 'Motion', id: 'MG1', title: 'RAM', aud: 'Students', cap: 'Cap MG1', tags: '#a', src: 's', vo: 'الـ RAM ده مكتبك', beats: ['0-3s a'], dur: '20 s', dl: [] },
  { type: 'Reel', id: 'V1', title: 'Spare reel', aud: 'Students', cap: 'Cap V1', tags: '#a', src: 's', batch: 'B', script: { hook: [], say: [], end: [] }, dl: [] }
];
const day = (d, t) => ({ date: d, time: t });
const posts = [
  { n: 1, fmt: 'Carousel', id: 'R1', ...day('2026-11-29', '20:30'), week: 1, kind: 'k', title: 'x', aud: 'Students', cap: '', tags: '' },
  { n: 2, fmt: 'Carousel', id: 'M1', ...day('2026-12-02', '20:30'), week: 1, kind: 'k', title: 'x', aud: 'Students', cap: '', tags: '' },
  { n: 3, fmt: 'Single', id: 'B01', ...day('2026-12-02', '21:30'), week: 1, kind: 'k', title: 'x', aud: 'Both', cap: '', tags: '' },
  { n: 4, fmt: 'Reel', id: 'N9', ...day('2026-12-06', '20:30'), week: 2, kind: 'k', title: 'x', aud: 'Students', cap: '', tags: '' },
  { n: 5, fmt: 'Proof', id: 'PROOF', ...day('2026-12-25', '20:30'), week: 5, kind: 'Proof post', title: 'Student result', aud: 'Both', cap: 'Waiting', tags: '#b' }
];

let mongod; let app;
const users = {
  teacher: { _id: new mongoose.Types.ObjectId(), role: 'teacher', isActive: true },
  student: { _id: new mongoose.Types.ObjectId(), role: 'student', isActive: true, registrationStatus: 'approved' },
  parent: { _id: new mongoose.Types.ObjectId(), role: 'parent', isActive: true },
  assistant: { _id: new mongoose.Types.ObjectId(), role: 'assistant', isActive: true }
};
users.assistant.assistantInfo = { teacher: users.teacher._id, permissions: { submissions: 'edit', videos: 'edit', notes: 'edit' } };
const tokens = Object.fromEntries(Object.entries(users).map(([k, u]) => [k, jwt.sign({ id: String(u._id) }, process.env.JWT_SECRET || 'fallback_jwt_secret_for_development')]));
const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });

beforeAll(async () => {
  fs.mkdirSync(path.join(pack, 'data'), { recursive: true });
  fs.writeFileSync(path.join(pack, 'data', 'library.json'), JSON.stringify(lib));
  fs.writeFileSync(path.join(pack, 'data', 'posts.json'), JSON.stringify(posts));
  fs.writeFileSync(path.join(pack, 'data', 'motion_graphics.json'), '{}');
  fs.writeFileSync(path.join(pack, 'data', 'filming.json'), '{}');
  ['assets/thumbs/C_R1.jpg', 'assets/thumbs/C_M1.jpg', 'assets/thumbs/C_G1.jpg', 'assets/thumbs/B01.jpg', 'assets/files/Carousel_R1.pdf', 'assets/files/Carousel_M1.pdf', 'assets/files/Reel_N9.txt'].forEach((f) => {
    fs.mkdirSync(path.dirname(path.join(pack, f)), { recursive: true });
    fs.writeFileSync(path.join(pack, f), `file:${f}`);
  });

  jest.spyOn(DeviceSession, 'findOne').mockResolvedValue({ updateActivity: async () => {} });
  jest.spyOn(User, 'findById').mockImplementation(async (id) => Object.values(users).find(u => String(u._id) === String(id)) || null);

  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await seedScheduler({ pack });

  app = express();
  app.use(express.json());
  app.use('/api/scheduler', require('../routes/schedulerRoutes'));
});

afterAll(async () => {
  jest.restoreAllMocks();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ROUTES = [
  ['get', '/api/scheduler/posts'], ['patch', '/api/scheduler/posts/1'], ['get', '/api/scheduler/library'],
  ['get', '/api/scheduler/checklist'], ['post', '/api/scheduler/checklist'], ['post', '/api/scheduler/warnings/Carousel/M1/resolve'],
  ['get', '/api/scheduler/metrics'], ['post', '/api/scheduler/metrics'], ['get', '/api/scheduler/export.csv'], ['get', '/api/scheduler/export.ics'],
  ['get', '/api/scheduler/settings'], ['put', '/api/scheduler/settings'], ['get', '/api/scheduler/files/000000000000000000000000']
];

describe('role guard', () => {
  it.each(ROUTES)('%s %s: anonymous 401, student/parent/assistant 403', async (method, url) => {
    expect((await request(app)[method](url)).status).toBe(401);
    for (const who of ['student', 'parent', 'assistant']) {
      const res = await request(app)[method](url).set(auth(who)).send({});
      expect([who, res.status]).toEqual([who, 403]);
    }
  });

  it('lets the teacher in', async () => {
    for (const [method, url] of ROUTES.filter(r => r[0] === 'get' && !r[1].includes('/files/'))) {
      expect([url, (await request(app)[method](url).set(auth('teacher'))).status]).toEqual([url, 200]);
    }
  });

  it('is not part of any assistant area (the gate denies it by default)', () => {
    expect(requirementFor('GET', '/api/scheduler/posts')).toBeFalsy();
    expect(requirementFor('PATCH', '/api/scheduler/posts/1')).toBeFalsy();
  });
});

describe('files', () => {
  it('serves a signed link without a token, as an attachment with the original name', async () => {
    const f = await SchedulerFile.findOne({ kind: 'download', itemId: 'R1' });
    const res = await request(app).get(signedUrl(f._id));
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="Carousel_R1\.pdf"/);
    expect(res.headers['cache-control']).toMatch(/no-store/);
  });
  it('serves thumbnails inline and rejects tampered or expired links', async () => {
    const t = await SchedulerFile.findOne({ kind: 'thumb', itemId: 'R1' });
    expect((await request(app).get(signedUrl(t._id))).headers['content-disposition']).toBeUndefined();
    expect((await request(app).get(`${signedUrl(t._id)}0`)).status).toBe(403);
    expect((await request(app).get(signedUrl(t._id, -10))).status).toBe(403);
    expect((await request(app).get(`/api/scheduler/files/${t._id}`)).status).toBe(401);
  });
  it('lets a teacher open a file with the bearer token', async () => {
    const f = await SchedulerFile.findOne({ kind: 'download', itemId: 'N9' });
    expect((await request(app).get(`/api/scheduler/files/${f._id}`).set(auth('teacher'))).status).toBe(200);
  });
  it('refuses a path that leaves the storage folder', async () => {
    const f = await SchedulerFile.create({ kind: 'download', label: 'x', path: '../../secret.txt', filename: 'secret.txt' });
    expect((await request(app).get(`/api/scheduler/files/${f._id}`).set(auth('teacher'))).status).toBe(404);
  });
});

describe('posts', () => {
  const patch = (n, body) => request(app).patch(`/api/scheduler/posts/${n}`).set(auth('teacher')).send(body);

  it('lists posts with progress and the next post to publish', async () => {
    const res = await request(app).get('/api/scheduler/posts').set(auth('teacher'));
    expect(res.body.data.posts).toHaveLength(5);
    expect(res.body.data.summary).toMatchObject({ total: 5, posted: 0, upNext: 1 });
    expect(res.body.data.posts[4].placeholder.title).toBe('Student result');
    expect(Array.isArray(res.body.data.summary.warnSoon)).toBe(true); // which posts fall in the 48 h window depends on today's date; see schedulerRules.test.js
  });

  it('marks as posted with who and when, moves "up next", and undoes', async () => {
    const res = await patch(1, { status: 'posted', igUrl: 'https://www.instagram.com/p/abc/' });
    expect(res.status).toBe(200);
    const saved = await SchedulerPost.findOne({ n: 1 });
    expect(saved.status).toBe('posted');
    expect(String(saved.postedBy)).toBe(String(users.teacher._id));
    expect(saved.postedAt).toBeInstanceOf(Date);
    expect((await request(app).get('/api/scheduler/posts').set(auth('teacher'))).body.data.summary).toMatchObject({ posted: 1, upNext: 2 });
    expect((await patch(1, { status: 'planned' })).status).toBe(200);
    expect((await SchedulerPost.findOne({ n: 1 })).postedAt).toBeUndefined();
  });

  it('rejects a bad status, a bad link and an empty change', async () => {
    expect((await patch(1, { status: 'live' })).status).toBe(400);
    expect((await patch(1, { status: 'posted', igUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await patch(1, {})).status).toBe(400);
    expect((await patch(999, { status: 'posted' })).status).toBe(404);
  });

  it('will not move a planned post into the past, and warns about posts within 3 hours', async () => {
    expect((await patch(4, { scheduledFor: '2020-01-01T10:00:00Z' })).status).toBe(422);
    const when = cairoToUtc('2036-01-05', '20:30').toISOString();
    expect((await patch(4, { scheduledFor: when })).body.data.warnings).toEqual([]);
    const near = cairoToUtc('2036-01-05', '22:00').toISOString();
    const res = await patch(3, { scheduledFor: near });
    expect(res.status).toBe(200);
    expect(res.body.data.warnings.map(w => w.n)).toEqual([4]);
    const audit = (await SchedulerPost.findOne({ n: 3 })).audit;
    expect(audit[audit.length - 1]).toMatchObject({ action: 'reschedule', to: near });
    expect(String(audit[audit.length - 1].by)).toBe(String(users.teacher._id));
  });

  it('swaps for an item of the same format; the old item goes back to the bank', async () => {
    expect((await patch(2, { swap: { itemType: 'Single', itemId: 'B01' } })).status).toBe(409); // wrong format
    expect((await patch(2, { swap: { itemType: 'Carousel', itemId: 'R1' } })).status).toBe(409); // already scheduled in post 1
    expect((await patch(2, { swap: { itemType: 'Carousel', itemId: 'NOPE' } })).status).toBe(409);
    expect((await patch(2, { swap: { itemType: 'Carousel', itemId: 'G1' } })).status).toBe(200);
    expect((await SchedulerPost.findOne({ n: 2 })).itemId).toBe('G1');
    const lib2 = (await request(app).get('/api/scheduler/library').set(auth('teacher'))).body.data.items;
    expect(lib2.find(i => i.itemId === 'M1').scheduled).toBeNull();
    expect(lib2.find(i => i.itemId === 'G1').scheduled.n).toBe(2);
  });

  it('lets a reel post take a motion graphic, but not a proof post take anything', async () => {
    expect((await patch(4, { swap: { itemType: 'Motion', itemId: 'MG1' } })).status).toBe(200);
    expect((await patch(5, { swap: { itemType: 'Single', itemId: 'B01' } })).status).toBe(409);
  });
});

describe('library, warnings, lists, metrics, exports', () => {
  it('returns all items with signed thumbnail and file links, and keeps the hook deck out of private paths', async () => {
    const { items } = (await request(app).get('/api/scheduler/library').set(auth('teacher'))).body.data;
    expect(items).toHaveLength(lib.length);
    const r1 = items.find(i => i.itemId === 'R1');
    expect(r1.thumbUrl).toMatch(/^\/api\/scheduler\/files\/[a-f0-9]{24}\?exp=\d+&sig=[a-f0-9]{64}$/);
    expect(r1.files[0].filename).toBe('Carousel_R1.pdf');
    expect(JSON.stringify(items)).not.toMatch(/assets\//);
    expect(items.find(i => i.itemId === 'MG1').voiceoverAr).toBe('الـ RAM ده مكتبك');
  });

  it('keeps a warning until it is resolved with a note', async () => {
    const url = '/api/scheduler/warnings/Reel/N9/resolve';
    expect((await request(app).post(url).set(auth('teacher')).send({})).status).toBe(400);
    expect((await request(app).post(url).set(auth('teacher')).send({ note: 'Numbers checked' })).status).toBe(200);
    const n9 = (await request(app).get('/api/scheduler/library').set(auth('teacher'))).body.data.items.find(i => i.itemId === 'N9');
    expect(n9.warningResolved.note).toBe('Numbers checked');
    expect((await request(app).post('/api/scheduler/warnings/Reel/V1/resolve').set(auth('teacher')).send({ note: 'x' })).status).toBe(404); // nothing flagged
  });

  it('saves a checklist, only for known lists', async () => {
    const ok = await request(app).post('/api/scheduler/checklist').set(auth('teacher')).send({ key: 'checklist:first-reel', items: [{ text: 'One', done: true }, { text: '  ' }] });
    expect(ok.body.data.note.items).toEqual([{ text: 'One', done: true }]);
    expect((await request(app).post('/api/scheduler/checklist').set(auth('teacher')).send({ key: 'settings:reminders', items: [] })).status).toBe(400);
    expect((await request(app).post('/api/scheduler/checklist').set(auth('teacher')).send({ key: 'playbook:nope', items: [] })).status).toBe(404);
  });

  it('takes metrics only for posted posts and builds the weekly review', async () => {
    const post = (b) => request(app).post('/api/scheduler/metrics').set(auth('teacher')).send(b);
    expect((await post({ postN: 4, reach: 10 })).status).toBe(409);
    await request(app).patch('/api/scheduler/posts/1').set(auth('teacher')).send({ status: 'posted' });
    await request(app).patch('/api/scheduler/posts/2').set(auth('teacher')).send({ status: 'posted' });
    expect((await post({ postN: 1, reach: 500, saves: 20, shares: 5, profileVisits: 40, whatsappMsgs: 3 })).status).toBe(200);
    expect((await post({ postN: 2, reach: 100, saves: 1 })).status).toBe(200);
    expect((await post({ postN: 2, reach: -4 })).status).toBe(400);
    const r = (await request(app).get('/api/scheduler/metrics?week=1').set(auth('teacher'))).body.data;
    expect(r.totals).toMatchObject({ reach: 600, saves: 21, whatsappMsgs: 3 });
    expect(r.best.postN).toBe(1);
    expect(r.worst.postN).toBe(2);
  });

  it('exports the unposted posts as CSV and .ics with a 15-minute reminder', async () => {
    const csv = await request(app).get('/api/scheduler/export.csv').set(auth('teacher'));
    expect(csv.headers['content-disposition']).toMatch(/attachment/);
    expect(csv.text).toContain('Cap MG1'); // post 4 now holds the motion graphic
    expect(csv.text).not.toContain('Bad at ICT'); // post 1 is posted
    const ics = await request(app).get('/api/scheduler/export.ics').set(auth('teacher'));
    expect(ics.text).toMatch(/BEGIN:VCALENDAR/);
    expect(ics.text).toMatch(/TRIGGER:-PT15M/);
    expect(ics.text).toMatch(/DTSTART:20261225T183000Z/); // 25 Dec 20:30 Cairo (UTC+2)
  });

  it('turns the reminder setting on and off', async () => {
    const put = (v) => request(app).put('/api/scheduler/settings').set(auth('teacher')).send({ remindersEnabled: v });
    expect((await put(true)).body.data.remindersEnabled).toBe(true);
    expect((await request(app).get('/api/scheduler/settings').set(auth('teacher'))).body.data.remindersEnabled).toBe(true);
    expect((await put('maybe')).status).toBe(400);
  });

  it('seeding twice changes nothing the teacher did', async () => {
    const before = await SchedulerPost.countDocuments();
    await seedScheduler({ pack });
    expect(await SchedulerPost.countDocuments()).toBe(before);
    expect((await SchedulerPost.findOne({ n: 1 })).status).toBe('posted');
    expect((await SchedulerPost.findOne({ n: 2 })).itemId).toBe('G1');
  });
});
