const jwt = require('jsonwebtoken');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET || 'campusbus_super_secure_jwt_secret_2026';

/**
 * Protect routes: verify JWT in Authorization header and session validity
 */
const authenticate = async (req, res, next) => {
  try {
    let token;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No authentication token provided.',
      });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid session. User account no longer exists.',
      });
    }

    // Invalidate sessions issued before password reset / change
    if (
      typeof decoded.tokenVersion === 'number' &&
      typeof user.tokenVersion === 'number' &&
      decoded.tokenVersion !== user.tokenVersion
    ) {
      return res.status(401).json({
        success: false,
        message: 'Session has been invalidated due to a password change. Please log in again.',
      });
    }

    if (user.role === 'driver' && user.approvalStatus && user.approvalStatus !== 'approved') {
      return res.status(403).json({
        success: false,
        message:
          user.approvalStatus === 'pending'
            ? 'Your driver access request is awaiting administrator approval.'
            : 'Your driver access request was rejected.',
      });
    }

    if (user.isActive === false) {
      return res.status(403).json({
        success: false,
        message: 'Account is inactive or unverified. Please complete verification or contact your administrator.',
      });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Authentication token has expired. Please log in again.',
      });
    }
    return res.status(401).json({
      success: false,
      message: 'Invalid authentication token.',
    });
  }
};

/**
 * Authorize specific roles
 * @param  {...string} roles Allowed roles, e.g. 'admin', 'superadmin'
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    // Superadmin has platform-wide access
    if (req.user.role === 'superadmin') {
      return next();
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: role '${req.user.role}' is not authorized to access this resource.`,
      });
    }

    next();
  };
};

/**
 * Resolve college scope for administrative queries/writes.
 * Regular college admins are strictly bound to their assigned collegeId.
 * Superadmins can filter by collegeId or view across all colleges.
 */
const resolveAdminCollegeScope = (req, explicitCollegeId = null) => {
  if (!req.user) return null;
  if (req.user.role === 'superadmin') {
    return explicitCollegeId || req.query.collegeId || req.body?.collegeId || null;
  }
  return req.user.collegeId ? String(req.user.collegeId) : null;
};

const assertCollegeAccess = (req, resourceCollegeId) => {
  if (!req.user) return false;
  if (req.user.role === 'superadmin') return true;
  if (!req.user.collegeId || !resourceCollegeId) return false;
  return String(req.user.collegeId) === String(resourceCollegeId);
};

module.exports = {
  authenticate,
  authorize,
  resolveAdminCollegeScope,
  assertCollegeAccess,
  JWT_SECRET,
};
