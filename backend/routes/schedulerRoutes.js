const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, param, query } = require('express-validator');
const { protect, teacherOnly } = require('../middleware/auth');
const { verifySignature } = require('../utils/schedulerStorage');
const c = require('../controllers/schedulerController');

// Mounted at /api/scheduler. Teachers only: students and parents fail teacherOnly (403); assistants are refused by the
// assistant gate because no area in config/assistantAccess.js covers this path. Files may also be opened with a short-lived
// signed link (<img> tags and plain downloads cannot send the Authorization header).
const router = express.Router();

const writeLimit = rateLimit({
  windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false,
  message: { status: 'error', message: 'Too many changes. Wait a minute and try again.' }
});

const fileAccess = (req, res, next) => {
  if (req.query.sig) {
    return verifySignature(req.params.id, req.query.exp, req.query.sig)
      ? next()
      : res.status(403).json({ status: 'error', message: 'This download link has expired. Reload the page.' });
  }
  return protect(req, res, (err) => (err ? next(err) : teacherOnly(req, res, next)));
};
router.get('/files/:id', fileAccess, c.streamFile);

router.use(protect, teacherOnly);

const TYPES = ['Carousel', 'Single', 'Reel', 'Motion'];
const count = (name) => body(name).optional({ nullable: true }).isInt({ min: 0, max: 100000000 }).withMessage(`${name} must be a whole number`).toInt();

router.get('/posts', c.listPosts);
router.patch('/posts/:n', writeLimit,
  param('n').isInt({ min: 1 }).withMessage('Bad post number'),
  body('status').optional().isIn(['planned', 'posted', 'skipped']).withMessage('Unknown status'),
  body('igUrl').optional({ values: 'falsy' }).isURL({ require_protocol: true, protocols: ['https'] }).isLength({ max: 300 }).withMessage('The Instagram link must be a full https:// link'),
  body('scheduledFor').optional().isISO8601().withMessage('That date and time is not valid'),
  body('swap').optional().isObject(),
  body('swap.itemType').if(body('swap').exists()).isIn(TYPES).withMessage('Unknown item type'),
  body('swap.itemId').if(body('swap').exists()).isString().trim().isLength({ min: 1, max: 20 }).withMessage('Pick an item'),
  c.updatePost);

router.get('/library', c.listLibrary);
router.post('/warnings/:type/:id/resolve', writeLimit,
  param('type').isIn(TYPES), param('id').isString().isLength({ min: 1, max: 20 }),
  body('note').isString().trim().isLength({ min: 1, max: 300 }).withMessage('Add a short note about how you resolved it'),
  c.resolveWarning);

router.get('/checklist', c.listNotes);
router.post('/checklist', writeLimit,
  body('key').isString().matches(/^(checklist|playbook):[a-z0-9-]+$/).withMessage('Unknown list'),
  body('items').isArray({ max: 40 }).withMessage('Items must be a list'),
  body('items.*.text').isString().isLength({ max: 400 }).withMessage('An item is too long (400 characters max)'),
  body('items.*.done').optional().isBoolean(),
  c.saveNote);

router.get('/metrics', query('week').optional().isInt({ min: 1, max: 60 }), c.review);
router.post('/metrics', writeLimit,
  body('postN').isInt({ min: 1 }).withMessage('Pick a post').toInt(),
  count('reach'), count('saves'), count('shares'), count('profileVisits'), count('whatsappMsgs'),
  c.saveMetrics);

router.get('/export.csv', c.exportCsv);
router.get('/export.ics', c.exportIcs);

router.get('/settings', c.getSettings);
router.put('/settings', writeLimit, body('remindersEnabled').isBoolean().withMessage('remindersEnabled must be true or false').toBoolean(), c.putSettings);

module.exports = router;
