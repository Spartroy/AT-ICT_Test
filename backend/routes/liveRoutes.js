const express = require('express');
const live = require('../controllers/liveController');
const { protect, teacherOnly, studentOnly } = require('../middleware/auth');

// Mounted at /api/live (students) and /api/teacher/live (teacher)
const studentRouter = express.Router();
studentRouter.use(protect, studentOnly);
studentRouter.get('/current', live.current);
studentRouter.post('/:id/join', live.join);
studentRouter.post('/:id/heartbeat', live.heartbeat);
studentRouter.post('/:id/events', live.logEvents);

const teacherRouter = express.Router();
teacherRouter.use(protect, teacherOnly);
teacherRouter.get('/', live.teacherList);
teacherRouter.post('/', live.create);
teacherRouter.put('/:id', live.update);
teacherRouter.post('/:id/start', live.start);
teacherRouter.post('/:id/end', live.end);
teacherRouter.delete('/:id', live.remove);
teacherRouter.get('/:id/attendance', live.attendance);
teacherRouter.get('/:id/embed', live.teacherEmbed);
teacherRouter.get('/:id/focus', live.focusBoard);

module.exports = { studentRouter, teacherRouter };
