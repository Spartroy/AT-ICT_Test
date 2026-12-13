const express = require('express');
const { getGuide, getEditable, saveDraft, discardDraft, publish, resetToOriginal, practical } = require('../controllers/studyGuideController');
const { protect, teacherOnly } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

// Everyone signed in reads the published guide.
router.get('/', getGuide);

// Only the teacher edits it.
router.get('/edit', teacherOnly, getEditable);
router.put('/draft', teacherOnly, saveDraft);
router.delete('/draft', teacherOnly, discardDraft);
router.post('/publish', teacherOnly, publish);
router.post('/reset', teacherOnly, resetToOriginal);

// The practical guidance: same handlers, its own document.
router.get('/practical', practical.getGuide);
router.get('/practical/edit', teacherOnly, practical.getEditable);
router.put('/practical/draft', teacherOnly, practical.saveDraft);
router.delete('/practical/draft', teacherOnly, practical.discardDraft);
router.post('/practical/publish', teacherOnly, practical.publish);
router.post('/practical/reset', teacherOnly, practical.resetToOriginal);

module.exports = router;
