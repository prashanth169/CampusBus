const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const Student = require('../models/Student');
const Driver = require('../models/Driver');
const { JWT_SECRET } = require('../middleware/auth');
const { sendEmail } = require('../services/emailService');

const generateToken = (user) => {
  return jwt.sign(
    {
      id: user._id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
};

/**
 * Login handler
 * POST /api/auth/login
 */
exports.login = async (req, res) => {
  try {
    const { email, password, role } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both email and password.',
      });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact the administrator.',
      });
    }

    // Optional role check if client passed expected role
    if (role && user.role !== role && user.role !== 'superadmin') {
      return res.status(403).json({
        success: false,
        message: `Account is registered as '${user.role}', not '${role}'. Please select the correct portal.`,
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    // Update last login
    user.lastLogin = new Date();
    await user.save();

    const token = generateToken(user);

    // Fetch linked role-specific details
    let profileData = null;
    if (user.role === 'student') {
      profileData = await Student.findOne({ user: user._id })
        .populate('assignedBus')
        .populate('assignedRoute')
        .populate('assignedStop');
    } else if (user.role === 'driver') {
      profileData = await Driver.findOne({ user: user._id })
        .populate('assignedBus')
        .populate('currentTrip');
    }

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        mobileNumber: user.mobileNumber,
        role: user.role,
        collegeName: user.collegeName,
        avatar: user.avatar,
        lastLogin: user.lastLogin,
      },
      profile: profileData,
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during login. Please try again.',
    });
  }
};

/**
 * Get current authenticated user
 * GET /api/auth/me
 */
exports.getMe = async (req, res) => {
  try {
    const user = req.user;
    let profileData = null;

    if (user.role === 'student') {
      profileData = await Student.findOne({ user: user._id })
        .populate({
          path: 'assignedBus',
          populate: [{ path: 'assignedDriver', populate: { path: 'user', select: 'fullName mobileNumber email' } }],
        })
        .populate({
          path: 'assignedRoute',
          populate: { path: 'stops.stop' },
        })
        .populate('assignedStop');
    } else if (user.role === 'driver') {
      profileData = await Driver.findOne({ user: user._id })
        .populate({
          path: 'assignedBus',
          populate: {
            path: 'assignedRoute',
            populate: { path: 'stops.stop' },
          },
        })
        .populate({
          path: 'currentTrip',
          populate: { path: 'route', populate: { path: 'stops.stop' } },
        });
    }

    return res.status(200).json({
      success: true,
      user,
      profile: profileData,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Change Password
 * POST /api/auth/change-password
 */
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Both current password and new password are required.',
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters.',
      });
    }

    const user = await User.findById(req.user._id);
    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'Current password does not match.',
      });
    }

    user.password = newPassword;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Forgot Password
 * POST /api/auth/forgot-password
 */
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required.' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      // Do not reveal email existence
      return res.status(200).json({
        success: true,
        message: 'If the email is registered, password reset instructions have been sent.',
      });
    }

    const resetToken = crypto.randomBytes(20).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.resetPasswordExpires = Date.now() + 30 * 60 * 1000; // 30 minutes
    await user.save();

    await sendEmail({
      to: user.email,
      subject: 'Password Reset Request',
      text: `You have requested to reset your password. Use the following reset token: ${resetToken}\nThis token is valid for 30 minutes.`,
    });

    return res.status(200).json({
      success: true,
      message: 'If the email is registered, password reset instructions have been sent.',
      demoToken: resetToken, // Provided for instant demo testing
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Reset Password
 * POST /api/auth/reset-password
 */
exports.resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return res.status(400).json({ success: false, message: 'Token and new password are required.' });
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired password reset token.' });
    }

    user.password = newPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password reset successful! You can now log in with your new password.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
