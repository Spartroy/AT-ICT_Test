const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { upload, handleMulterError } = require('../middleware/upload');

// Import existing student controller functions
const {
  getDashboardStats,
  getAssignments,
  getQuizzes,
  getMaterials,
  getVideos,
  submitAssignment,
  updateSubmission,
  submitQuiz,
  startQuiz
} = require('../controllers/studentController');

// Notes (interactive) - student view
const { getNotesForStudent } = require('../controllers/noteController');
const { getProgress, setProgress, getPastPaperProgress, setPastPaperProgress, getPoints } = require('../controllers/progressController');

// Import material controller functions
const {
  getMaterialsForStudent,
  downloadMaterialForStudent
} = require('../controllers/materialController');

// Import schedule controller functions
const {
  getScheduleForStudent,
  getTodayScheduleForStudent
} = require('../controllers/scheduleController');

// Import announcement controller functions
const {
  getAnnouncements
} = require('../controllers/announcementController');

// Get student dashboard
router.get('/dashboard', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, getDashboardStats);

// Assignment routes
router.get('/assignments', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, getAssignments);

// Assignment submission route
router.post('/assignments/:id/submit', protect, upload.array('files', 10), handleMulterError, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, submitAssignment);

// Change an already submitted assignment (swap, add or remove files) until it is graded
router.put('/assignments/:id/submission', protect, upload.array('files', 10), handleMulterError, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({
      status: 'error',
      message: 'Access denied. Student role required.'
    });
  }
  next();
}, updateSubmission);

// Quiz routes
router.get('/quizzes', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, getQuizzes);

// Quiz start route
router.post('/quizzes/:id/start', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, startQuiz);

// Quiz submission route
router.post('/quizzes/:id/submit', protect, upload.array('files', 10), handleMulterError, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, submitQuiz);

// Materials routes
router.get('/materials', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, getMaterialsForStudent);

router.get('/materials/:id/download', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, downloadMaterialForStudent);

// Videos route
router.get('/videos', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, getVideos);

// Interactive notes route
router.get('/notes', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, getNotesForStudent);

// Announcements routes
router.get('/announcements', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, getAnnouncements);

// Schedule routes
router.get('/schedule', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, getScheduleForStudent);

router.get('/schedule/today', protect, (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ 
      status: 'error', 
      message: 'Access denied. Student role required.' 
    });
  }
  next();
}, getTodayScheduleForStudent);


// Learning progress (video maps + notes read-state)
const studentOnly = (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ status: 'error', message: 'Access denied. Student role required.' });
  }
  next();
};
router.get('/reports', protect, studentOnly, require('../controllers/reportController').mine);
router.get('/progress', protect, studentOnly, getProgress);
router.put('/progress/:kind/:itemId', protect, studentOnly, setProgress);
router.get('/points', protect, studentOnly, getPoints);
router.get('/pastpaper-progress', protect, studentOnly, getPastPaperProgress);
router.put('/pastpaper-progress/:key', protect, studentOnly, setPastPaperProgress);
router.get('/practical-progress', protect, studentOnly, require('../controllers/practicalProgressController').getPracticalProgress);
router.put('/practical-progress/:kind/:id', protect, studentOnly, require('../controllers/practicalProgressController').setPracticalProgress);
router.post('/practical-progress/submit/:guide', protect, studentOnly, upload.array('homework', 5), handleMulterError, require('../controllers/practicalProgressController').submitGuide);

// Timed practical guides: timer, upload (also hands in matching homework) and standings
const practicalTime = require('../controllers/practicalTimeController');
router.get('/practical-times', protect, studentOnly, practicalTime.getSummary);
router.put('/practical-times/:guide/notes', protect, studentOnly, practicalTime.saveNotes);
router.get('/practical-times/:guide/board', protect, studentOnly, practicalTime.getBoard);
router.post('/practical-times/:guide/submit', protect, studentOnly, require('../middleware/upload').uploadMany.array('homework', 20), handleMulterError, practicalTime.submit);
router.post('/practical-times/:guide/:action', protect, studentOnly, practicalTime.timerAction);

module.exports = router; 