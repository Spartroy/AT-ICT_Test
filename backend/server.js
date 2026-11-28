/**
 * @fileoverview AT-ICT Learning Management System - Main Server
 * @description Express.js server with Socket.IO for real-time chat, authentication, 
 *              file uploads, and comprehensive educational features
 * @author AT-ICT Development Team
 * @version 1.0.0
 * @created 2024
 */

// ===================================================================
// DEPENDENCIES & IMPORTS
// ===================================================================

// Core Dependencies
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const colors = require('colors');
const path = require('path');
const http = require('http');

// Security & Middleware
const helmet = require('helmet');
const morgan = require('morgan');

// Real-time Communication
const socketIo = require('socket.io');

// Environment Configuration - Must be first
dotenv.config();

// Internal Imports
const connectDB = require('./config/database');
const errorHandler = require('./middleware/errorHandler');

// Route Imports
const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const previewRoutes = require('./routes/previewRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const parentRoutes = require('./routes/parentRoutes');
const announcementRoutes = require('./routes/announcementRoutes');
const chatRoutes = require('./routes/chatRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const { startNotificationScheduler } = require('./services/notificationScheduler');
const registrationRoutes = require('./routes/registrationRoutes');
const assignmentRoutes = require('./routes/assignmentRoutes');
const quizRoutes = require('./routes/quizRoutes');
const theoryQuizRoutes = require('./routes/theoryQuizRoutes');
const flashcardRoutes = require('./routes/flashcardRoutes');
const studyGuideRoutes = require('./routes/studyGuideRoutes');
const activityRoutes = require('./routes/activityRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const groupRoutes = require('./routes/groupRoutes');
const assistantRoutes = require('./routes/assistantRoutes');
const pastPaperRoutes = require('./routes/pastPaperRoutes');
const sessionRoutes = require('./routes/sessionRoutes');
const teacherSessionRoutes = require('./routes/teacherSessionRoutes');
const leaderboardRoutes = require('./routes/leaderboardRoutes');
const liveRoutes = require('./routes/liveRoutes');
const sampleRoutes = require('./routes/sampleRoutes');
const reportRoutes = require('./routes/reportRoutes');

// ===================================================================
// SERVER INITIALIZATION
// ===================================================================

/**
 * Express application instance
 */
const app = express();

// Trust proxy for Railway deployment
app.set('trust proxy', 1);

/**
 * HTTP server instance for Socket.IO integration
 */
const server = http.createServer(app);

/**
 * Socket.IO instance for real-time communication
 * Configured with CORS for secure cross-origin requests
 */
const io = socketIo(server, {
  cors: {
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    methods: ["GET", "POST"],
    credentials: true
  }
});

// ===================================================================
// DATABASE CONNECTION
// ===================================================================

/**
 * Initialize database connection
 * MongoDB connection with error handling
 */
connectDB();

// ===================================================================
// SECURITY & MIDDLEWARE CONFIGURATION
// ===================================================================

/**
 * CORS Configuration
 * Allows requests from frontend domains based on environment
 */
const corsOptions = {
  origin: process.env.NODE_ENV === 'production'
    ? process.env.CLIENT_URL
    : ['http://localhost:3000', 'https://at-ict-test.vercel.app'],
  credentials: true,
  optionsSuccessStatus: 200
};

// Security Headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
}));

// CORS Protection
app.use(cors(corsOptions));

// Request Parsing Middleware
app.use(express.json({
  limit: '10mb',
  verify: (req, res, buf) => {
    // Only validate when there is a non-empty JSON body
    try {
      if (buf && buf.length > 0) {
        JSON.parse(buf);
      }
    } catch (e) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid JSON payload'
      });
    }
  }
}));

app.use(express.urlencoded({
  extended: true,
  limit: '10mb'
}));

// Static File Serving
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  maxAge: '1d', // Cache static files for 1 day
  etag: true
}));

// Request Logging (Development Only)
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));

  // Custom request logging for debugging
  app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`.yellow);
    next();
  });
}

// ===================================================================
// RATE LIMITING
// ===================================================================

/**
 * API Rate Limiter (see middleware/rateLimit.js): counted per signed-in user, or per IP when signed out.
 */
const { apiLimiter } = require('./middleware/rateLimit');

// Apply rate limiting to all API routes
app.use('/api/', apiLimiter);

// Attach Socket.IO to request object
app.use((req, res, next) => {
  req.io = io;
  next();
});

// ===================================================================
// SOCKET.IO REAL-TIME COMMUNICATION
// ===================================================================

/**
 * Socket.IO Connection Handler
 * Manages real-time chat functionality between students and teachers
 */
io.on('connection', (socket) => {
  console.log(`🔌 User connected: ${socket.id}`.green);

  /**
   * Join Chat Room
   * Users join specific rooms for private conversations
   */
  socket.on('join_room', (roomId) => {
    if (!roomId || typeof roomId !== 'string') {
      socket.emit('error', { message: 'Invalid room ID' });
      return;
    }

    socket.join(roomId);
    console.log(`📨 User ${socket.id} joined room ${roomId}`.cyan);
  });

  /**
   * Join Personal User Room
   * Allows the server to emit targeted events (e.g. points_awarded) to a specific user
   */
  socket.on('join_user_room', (userId) => {
    if (!userId || typeof userId !== 'string') return;
    socket.join(`user_${userId}`);
  });

  /**
   * Send Message
   * Relay messages to other users in the same room
   */
  socket.on('send_message', (messageData) => {
    if (!messageData || !messageData.roomId) {
      socket.emit('error', { message: 'Invalid message data' });
      return;
    }

    socket.to(messageData.roomId).emit('receive_message', messageData);
  });

  /**
   * Typing Indicators
   * Show when users are typing
   */
  socket.on('typing', (data) => {
    if (data && data.roomId) {
      socket.to(data.roomId).emit('user_typing', data);
    }
  });

  socket.on('stop_typing', (data) => {
    if (data && data.roomId) {
      socket.to(data.roomId).emit('user_stop_typing', data);
    }
  });

  /**
   * Handle Disconnection
   */
  socket.on('disconnect', () => {
    console.log(`🔌 User disconnected: ${socket.id}`.red);
  });
});

// ===================================================================
// HEALTH CHECK ENDPOINT
// ===================================================================

/**
 * Health Check Endpoint
 * Provides system status and basic information
 * @route GET /health
 * @access Public
 */
app.get('/health', (req, res) => {
  const healthStatus = {
    status: 'success',
    message: 'AT-ICT LMS API is running',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    version: '1.0.0',
    uptime: process.uptime(),
    database: process.env.MONGO_URI ? 'Connected' : 'Connection string needed'
  };

  res.status(200).json(healthStatus);
});

// ===================================================================
// API ROUTES
// ===================================================================

/**
 * Authentication Routes
 * Login, registration, password management
 */
app.use('/api/auth', authRoutes);

/**
 * Student-specific Routes
 * Student dashboard, assignments, materials
 */
app.use('/api/student', studentRoutes);

/**
 * Teacher-specific Routes
 * Teacher dashboard, student management, grading
 */
app.use('/api/teacher/settings', settingsRoutes.teacherRouter);
app.use('/api/teacher/groups', groupRoutes);
app.use('/api/teacher/assistants', assistantRoutes.teacherRouter);
app.use('/api/assistant', assistantRoutes.selfRouter);
app.use('/api/teacher/pastpapers', pastPaperRoutes.teacherRouter);
app.use('/api/teacher/preview', previewRoutes);
app.use('/api/teacher/live', liveRoutes.teacherRouter);
app.use('/api/teacher/samples', sampleRoutes.teacherRouter);
app.use('/api/teacher/reports', reportRoutes);
app.use('/api/scheduler', require('./routes/schedulerRoutes'));
app.use('/api/teacher', teacherRoutes);

/**
 * Settings Routes
 * Public options for the registration form (teacher-editable via /api/teacher/settings)
 */
app.use('/api/settings/samples', sampleRoutes.publicRouter);
app.use('/api/settings', settingsRoutes.publicRouter);
app.use('/api/pastpapers', pastPaperRoutes.publicRouter);
app.use('/api/live', liveRoutes.studentRouter);

/**
 * Parent-specific Routes
 * Parent dashboard, child progress monitoring
 */
app.use('/api/parent', parentRoutes);

/**
 * Announcement Routes
 * System-wide announcements and notifications
 */
app.use('/api/announcements', announcementRoutes);

/**
 * Chat Routes
 * Real-time messaging between students and teachers
 */
app.use('/api/chat', chatRoutes);

/**
 * Notification Routes
 * In-app notifications, Web Push subscriptions and each person's notification choices
 */
app.use('/api/notifications', notificationRoutes);

/**
 * Registration Routes
 * Student registration and approval workflow
 */
app.use('/api/registration', registrationRoutes);

/**
 * Assignment Routes
 * Assignment creation, submission, and grading
 */
app.use('/api/assignments', assignmentRoutes);

/**
 * Quiz Routes
 * Quiz creation, taking, and scoring
 */
app.use('/api/quizzes', quizRoutes);
app.use('/api/theory-quiz', theoryQuizRoutes);

/**
 * Flashcard Routes
 * Flashcard creation, study, and management
 */
app.use('/api/flashcards', flashcardRoutes);

/**
 * Study Guide Routes
 * The Labs revision guide: students read it, the teacher edits and publishes it
 */
app.use('/api/guide', studyGuideRoutes);

/**
 * Activity Routes
 * Teacher notification and activity tracking
 */
app.use('/api/teacher/activities', activityRoutes);

/**
 * Session Routes
 * Device session management and security
 */
app.use('/api/sessions', sessionRoutes);

/**
 * Teacher Session Monitoring Routes
 * Teacher monitoring of student device sessions
 */
app.use('/api/teacher/sessions', teacherSessionRoutes);

/**
 * Leaderboard Routes
 * Session-scoped points leaderboard and Hall of Fame
 */
app.use('/api/leaderboard', leaderboardRoutes);

// ===================================================================
// ERROR HANDLING
// ===================================================================

/**
 * 404 Handler for Undefined Routes
 * Catches all undefined API endpoints
 */
app.all('*', (req, res) => {
  res.status(404).json({
    status: 'error',
    message: `Route ${req.originalUrl} not found`,
    timestamp: new Date().toISOString()
  });
});

/**
 * Global Error Handler
 * Must be the last middleware
 */
app.use(errorHandler);

// ===================================================================
// SERVER STARTUP
// ===================================================================

/**
 * Server Port Configuration
 */
const PORT = process.env.PORT || 5000;

/**
 * Start Server
 * Initialize HTTP server with Socket.IO support
 */
startNotificationScheduler();

server.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════════════════╗
║                    🚀 AT-ICT LMS SERVER STARTED                   ║
╠════════════════════════════════════════════════════════════════════╣
║ Environment: ${(process.env.NODE_ENV || 'development').padEnd(51)} ║
║ Server URL:  http://localhost:${PORT.toString().padEnd(43)} ║
║ Health URL:  http://localhost:${PORT}/health${' '.repeat(31)} ║
║ Database:    ${(process.env.MONGO_URI ? 'Connected ✅' : 'Not Connected ❌').padEnd(51)} ║
║ Socket.IO:   Enabled ✅${' '.repeat(42)} ║
║ Security:    Helmet, CORS, Rate Limiting ✅${' '.repeat(24)} ║
╚════════════════════════════════════════════════════════════════════╝
  `.green.bold);
});

// ===================================================================
// PROCESS EVENT HANDLERS
// ===================================================================

/**
 * Handle Unhandled Promise Rejections
 * Graceful shutdown on critical errors
 */
process.on('unhandledRejection', (err, promise) => {
  console.log(`❌ Unhandled Promise Rejection: ${err.message}`.red.bold);
  console.log('Stack:', err.stack);

  // Close server and exit process
  server.close(() => {
    console.log('🔴 Server closed due to unhandled promise rejection');
    process.exit(1);
  });
});

/**
 * Handle Uncaught Exceptions
 * Last resort error handling
 */
process.on('uncaughtException', (err) => {
  console.log(`❌ Uncaught Exception: ${err.message}`.red.bold);
  console.log('Stack:', err.stack);
  console.log('🔴 Shutting down server due to uncaught exception');
  process.exit(1);
});

/**
 * Graceful Shutdown Handler
 * Handle SIGTERM signals for proper cleanup
 */
process.on('SIGTERM', () => {
  console.log('🔄 SIGTERM received. Shutting down gracefully...'.yellow);

  server.close(() => {
    console.log('✅ Server shutdown complete'.green);
    process.exit(0);
  });
});

/**
 * Handle SIGINT (Ctrl+C)
 * Allow manual server shutdown
 */
process.on('SIGINT', () => {
  console.log('\n🔄 SIGINT received. Shutting down gracefully...'.yellow);

  server.close(() => {
    console.log('✅ Server shutdown complete'.green);
    process.exit(0);
  });
});

// ===================================================================
// MODULE EXPORTS
// ===================================================================

/**
 * Export server components for testing
 */
module.exports = {
  app,
  io,
  server
}; 