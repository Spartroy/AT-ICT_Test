/**
 * @fileoverview Authentication Controller
 * @description Handles user authentication, registration, and profile management
 * @author AT-ICT Development Team
 * @version 1.0.0
 */

const { nextLoginCount } = require('../utils/loginCount');
const User = require('../models/User');
const DeviceSession = require('../models/DeviceSession');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { validationResult } = require('express-validator');

// ===================================================================
// UTILITY FUNCTIONS
// ===================================================================

/**
 * Create standardized user response object
 * @param {Object} user - User document from database
 * @returns {Object} Sanitized user data for client response
 */
const createUserResponse = (user) => ({
  _id: user._id,
  firstName: user.firstName,
  lastName: user.lastName,
  email: user.email,
  role: user.role,
  registrationStatus: user.registrationStatus,
  dashboardUrl: user.dashboardUrl,
  roleData: user.getRoleData(),
  lastLogin: user.lastLogin,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt
});

/**
 * Log authentication events for security monitoring
 * @param {string} event - Event type (login_success, login_fail, etc.)
 * @param {string} email - User email
 * @param {string} ip - Client IP address
 * @param {string} details - Additional details
 */
const logAuthEvent = (event, email, ip = 'unknown', details = '') => {
  if (process.env.NODE_ENV === 'development') {
    console.log(`🔐 AUTH_EVENT: ${event} | ${email} | ${ip} | ${details}`);
  }
  // In production, this would log to a security audit system
};

/**
 * Generate device fingerprint from request
 * @param {Object} req - Express request object
 * @returns {String} Device fingerprint hash
 */
const generateDeviceId = (req) => {
  const userAgent = req.headers['user-agent'] || '';
  const acceptLanguage = req.headers['accept-language'] || '';
  const acceptEncoding = req.headers['accept-encoding'] || '';
  const ip = req.ip || req.connection.remoteAddress || '';
  
  const fingerprint = `${userAgent}|${acceptLanguage}|${acceptEncoding}|${ip}`;
  return crypto.createHash('sha256').update(fingerprint).digest('hex');
};

/**
 * Get device name from user agent
 * @param {String} userAgent - User agent string
 * @returns {String} Device name
 */
const getDeviceName = (userAgent) => {
  if (!userAgent) return 'Unknown Device';
  
  // Simple device detection
  if (userAgent.includes('Mobile')) {
    if (userAgent.includes('iPhone')) return 'iPhone';
    if (userAgent.includes('Android')) return 'Android Phone';
    return 'Mobile Device';
  }
  
  if (userAgent.includes('iPad')) return 'iPad';
  if (userAgent.includes('Mac')) return 'Mac';
  if (userAgent.includes('Windows')) return 'Windows PC';
  if (userAgent.includes('Linux')) return 'Linux PC';
  
  return 'Desktop Browser';
};

// ===================================================================
// AUTHENTICATION CONTROLLERS
// ===================================================================

/**
 * User Login
 * @desc    Authenticate user and return JWT token
 * @route   POST /api/auth/login
 * @access  Public
 * @param   {Object} req - Express request object
 * @param   {Object} res - Express response object
 */
const login = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      logAuthEvent('login_fail', email || 'unknown', req.ip, 'Missing credentials');
      return res.status(400).json({
        status: 'error',
        message: 'Please provide email and password'
      });
    }

    // Find user and include password for comparison
    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');

    if (!user) {
      logAuthEvent('login_fail', email, req.ip, 'User not found');
      return res.status(401).json({
        status: 'error',
        message: 'Invalid credentials'
      });
    }

    // Check if account is locked due to failed attempts
    if (user.isLocked()) {
      logAuthEvent('login_fail', email, req.ip, 'Account locked');
      return res.status(423).json({
        status: 'error',
        message: 'Account temporarily locked due to too many failed login attempts'
      });
    }

    // Check if account is active
    if (!user.isActive) {
      logAuthEvent('login_fail', email, req.ip, 'Account deactivated');
      return res.status(401).json({
        status: 'error',
        message: 'Account has been deactivated'
      });
    }

    // Verify password
    const isPasswordValid = await user.matchPassword(password);

    if (!isPasswordValid) {
      logAuthEvent('login_fail', email, req.ip, 'Invalid password');
      // Increment failed login attempts
      await user.incLoginAttempts();
      return res.status(401).json({
        status: 'error',
        message: 'Invalid credentials'
      });
    }
    
    // Check registration status for students
    if (user.role === 'student' && user.registrationStatus !== 'approved') {
      const rejected = user.registrationStatus === 'rejected';

      logAuthEvent('login_fail', email, req.ip, `Registration ${user.registrationStatus}`);
      return res.status(403).json({
        status: 'error',
        code: rejected ? 'REGISTRATION_REJECTED' : 'REGISTRATION_PENDING',
        message: rejected
          ? 'Your registration has been rejected. Please contact support.'
          : "Your account is awaiting admin confirmation. You'll be able to sign in once it's approved."
      });
    }

    // Reset login attempts on successful login
    if (user.loginAttempts > 0) {
      await user.resetLoginAttempts();
    }

    // Students: count the login (first-run tutorial and help hint), before lastLogin is overwritten
    if (user.role === 'student') {
      user.studentInfo.loginCount = nextLoginCount(user.studentInfo?.loginCount, user.lastLogin);
    }

    // Update last login timestamp
    user.lastLogin = new Date();
    await user.save();

    // Generate device fingerprint
    const deviceId = generateDeviceId(req);
    const deviceName = getDeviceName(req.headers['user-agent']);

    // Create device session
    const sessionData = {
      deviceId,
      deviceName,
      userAgent: req.headers['user-agent'] || 'Unknown',
      ipAddress: req.ip || req.connection.remoteAddress || 'Unknown',
      location: 'Unknown' // Could be enhanced with IP geolocation
    };

    const sessionResult = await user.createDeviceSession(sessionData);

    // Log successful login
    logAuthEvent('login_success', email, req.ip, `Role: ${user.role}, Device: ${sessionResult.deviceName}`);

    // Send response
    res.status(200).json({
      status: 'success',
      message: 'Login successful',
      data: {
        user: createUserResponse(user),
        token: sessionResult.token,
        sessionId: sessionResult.sessionId,
        deviceName: sessionResult.deviceName
      }
    });

  } catch (error) {
    logAuthEvent('login_error', req.body.email || 'unknown', req.ip, error.message);
    console.error('Login error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Server error during login'
    });
  }
};

/**
 * Get Current User
 * @desc    Get current logged in user's information
 * @route   GET /api/auth/me
 * @access  Private
 * @param   {Object} req - Express request object with user data
 * @param   {Object} res - Express response object
 */
const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'User not found'
      });
    }

    res.status(200).json({
      status: 'success',
      data: {
        user: createUserResponse(user)
      }
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Server error retrieving user data'
    });
  }
};

/**
 * Update User Profile
 * @desc    Update user's profile information
 * @route   PUT /api/auth/profile
 * @access  Private
 * @param   {Object} req - Express request object with user data
 * @param   {Object} res - Express response object
 */
const updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'User not found'
      });
    }

    const {
      firstName,
      lastName,
      contactNumber,
      alternativeNumber,
      address
    } = req.body;

    // Update basic fields if provided
    if (firstName) user.firstName = firstName.trim();
    if (lastName) user.lastName = lastName.trim();
    if (contactNumber) user.contactNumber = contactNumber.trim();
    if (alternativeNumber) user.alternativeNumber = alternativeNumber.trim();
    if (address) user.address = { ...user.address, ...address };

    // Role data (points, group, session, a parent's children) is never editable here: only teacher routes change it
    await user.save();

    logAuthEvent('profile_update', user.email, req.ip, 'Profile updated');

    res.status(200).json({
      status: 'success',
      message: 'Profile updated successfully',
      data: {
        user: createUserResponse(user)
      }
    });

  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Server error updating profile'
    });
  }
};

/**
 * Change Password
 * @desc    Change user's password with current password verification
 * @route   PUT /api/auth/change-password
 * @access  Private
 * @param   {Object} req - Express request object with user data
 * @param   {Object} res - Express response object
 */
const changePassword = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { currentPassword, newPassword } = req.body;

    // Validate input
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        status: 'error',
        message: 'Please provide both current and new password'
      });
    }

    // Validate new password strength
    if (newPassword.length < 6) {
      return res.status(400).json({
        status: 'error',
        message: 'New password must be at least 6 characters long'
      });
    }

    const user = await User.findById(req.user.id).select('+password');

    // Verify current password
    const isCurrentPasswordValid = await user.matchPassword(currentPassword);
    if (!isCurrentPasswordValid) {
      logAuthEvent('password_change_fail', user.email, req.ip, 'Invalid current password');
      return res.status(400).json({
        status: 'error',
        message: 'Current password is incorrect'
      });
    }

    // Update password (will be hashed by pre-save middleware)
    user.password = newPassword;
    await user.save();

    // End every other device's session so a stolen or shared token cannot outlive the change.
    // Keep the current session active so the user stays signed in where they just changed it.
    await DeviceSession.updateMany(
      { userId: user._id, isActive: true, ...(req.session ? { _id: { $ne: req.session._id } } : {}) },
      { isActive: false }
    ).catch(() => {});

    logAuthEvent('password_change_success', user.email, req.ip, 'Password changed');

    res.status(200).json({
      status: 'success',
      message: 'Password changed successfully'
    });

  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Server error changing password'
    });
  }
};

/**
 * User Logout
 * @desc    Logout user and deactivate current session
 * @route   POST /api/auth/logout
 * @access  Private
 * @param   {Object} req - Express request object with user data
 * @param   {Object} res - Express response object
 */
const logout = async (req, res) => {
  try {
    // Deactivate current session if it exists
    if (req.session) {
      await req.session.deactivate();
      logAuthEvent('logout', req.user?.email || 'unknown', req.ip, `Session deactivated: ${req.session.deviceName}`);
    } else {
      logAuthEvent('logout', req.user?.email || 'unknown', req.ip, 'User logged out (no session)');
    }
    
    res.status(200).json({
      status: 'success',
      message: 'Logged out successfully',
      data: {}
    });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Server error during logout'
    });
  }
};

/**
 * Forgot Password (Placeholder)
 * @desc    Initiate password reset process
 * @route   POST /api/auth/forgot-password
 * @access  Public
 * @param   {Object} req - Express request object
 * @param   {Object} res - Express response object
 * @todo    Implement email functionality with reset tokens
 */
const forgotPassword = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        status: 'error',
        message: 'Please provide email address'
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });

    if (!user) {
      // Return success even if user not found (security best practice)
      return res.status(200).json({
        status: 'success',
        message: 'If an account with this email exists, password reset instructions have been sent'
      });
    }

    logAuthEvent('password_reset_request', email, req.ip, 'Reset requested');

    // TODO: Implement email functionality with reset tokens
    res.status(200).json({
      status: 'success',
      message: 'If an account with this email exists, password reset instructions have been sent'
    });

  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Server error processing forgot password request'
    });
  }
};

/**
 * Reset Password (Placeholder)
 * @desc    Reset password using reset token
 * @route   PUT /api/auth/reset-password/:resettoken
 * @access  Public
 * @param   {Object} req - Express request object
 * @param   {Object} res - Express response object
 * @todo    Implement token validation and password reset
 */
const resetPassword = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { password } = req.body;
    const { resettoken } = req.params;

    if (!password) {
      return res.status(400).json({
        status: 'error',
        message: 'Please provide new password'
      });
    }

    // TODO: Implement token validation and password reset
    res.status(200).json({
      status: 'success',
      message: 'Password has been reset successfully'
    });

  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Server error resetting password'
    });
  }
};

/**
 * Get Dashboard URL
 * @desc    Get role-specific dashboard URL for user
 * @route   GET /api/auth/dashboard-url
 * @access  Private
 * @param   {Object} req - Express request object with user data
 * @param   {Object} res - Express response object
 */
const getDashboardUrl = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'User not found'
      });
    }

    res.status(200).json({
      status: 'success',
      data: {
        dashboardUrl: user.dashboardUrl,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Get dashboard URL error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Server error retrieving dashboard URL'
    });
  }
};

// ===================================================================
// MODULE EXPORTS
// ===================================================================

module.exports = {
  login,
  getMe,
  updateProfile,
  changePassword,
  logout,
  forgotPassword,
  resetPassword,
  getDashboardUrl
}; 