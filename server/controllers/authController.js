const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const Student = require('../models/Student');
const Driver = require('../models/Driver');
const College = require('../models/College');
const { JWT_SECRET } = require('../middleware/auth');
const { createAndSendOtp, verifyOtp } = require('../services/otpService');
const { isGoogleMapsConfigured } = require('../services/routingService');
const { validateEmail, validateMobile, validatePasswordStrength } = require('../utils/validators');
const { getDepartmentsForCollege, isValidDepartmentForCollege } = require('../utils/collegeDepartments');

const getGoogleClient = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId) return null;
  return new OAuth2Client(clientId, clientSecret || undefined);
};

async function verifyGoogleTokenPayload({ credential, accessToken, code, redirectUri }) {
  const googleClient = getGoogleClient();
  if (!googleClient) {
    throw new Error('Google authentication is not configured on the server.');
  }

  let effectiveIdToken = credential || null;

  // Support authorization code exchange if frontend uses OAuth code flow
  if (!effectiveIdToken && code) {
    if (!process.env.GOOGLE_CLIENT_SECRET) {
      throw new Error('Google client secret is not configured for authorization code exchange.');
    }
    const { tokens } = await googleClient.getToken({
      code,
      redirect_uri: redirectUri || 'postmessage',
    });
    effectiveIdToken = tokens.id_token || null;
    if (!effectiveIdToken && tokens.access_token) {
      accessToken = tokens.access_token;
    }
  }

  if (effectiveIdToken) {
    const ticket = await googleClient.verifyIdToken({
      idToken: effectiveIdToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    return ticket.getPayload();
  }

  if (accessToken) {
    const tokenInfoRes = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!tokenInfoRes.ok) {
      throw new Error('Invalid or expired Google access token.');
    }
    const tokenInfo = await tokenInfoRes.json();
    if (tokenInfo.aud && tokenInfo.aud !== process.env.GOOGLE_CLIENT_ID) {
      throw new Error('Google access token was not issued for this application.');
    }

    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userInfoRes.ok) {
      throw new Error('Failed to retrieve Google user profile.');
    }
    return await userInfoRes.json();
  }

  return null;
}

async function inferCollegeFromEmail(email) {
  const domain = (email.split('@')[1] || '').toLowerCase().trim();
  const genericDomains = new Set([
    'gmail.com',
    'googlemail.com',
    'yahoo.com',
    'outlook.com',
    'hotmail.com',
    'live.com',
    'icloud.com',
    'proton.me',
    'protonmail.com',
  ]);
  if (!domain || genericDomains.has(domain)) return null;

  const activeColleges = await College.find({ status: 'approved', isActive: { $ne: false } }).lean();
  const domainPrefix = domain.split('.')[0];

  for (const col of activeColleges) {
    const contactDomain = (col.contactEmail || '').split('@')[1]?.toLowerCase().trim();
    const code = (col.code || '').toLowerCase().trim();
    const nameLower = (col.collegeName || '').toLowerCase();
    if (
      (contactDomain && contactDomain === domain) ||
      (code && (domainPrefix === code || domain.includes(`${code}.`))) ||
      (domainPrefix.length >= 3 && nameLower.includes(domainPrefix))
    ) {
      return col;
    }
  }
  return null;
}

const issueGoogleRegistrationToken = (payload, extras = {}) => {
  return jwt.sign(
    {
      purpose: 'google_registration',
      sub: payload.sub,
      email: String(payload.email || '').toLowerCase().trim(),
      name: payload.name || '',
      avatar: payload.picture || '',
      ...(extras.existingUserId ? { existingUserId: String(extras.existingUserId) } : {}),
    },
    JWT_SECRET,
    { expiresIn: '20m' }
  );
};

function isStudentProfileComplete(user, student) {
  if (!user || !student) return false;
  const hasName = Boolean(user.fullName && user.fullName.trim().length >= 2);
  const hasMobile = Boolean(user.mobileNumber && validateMobile(user.mobileNumber));
  const hasCollege = Boolean(user.collegeId || student.collegeId);
  const roll = String(student.rollNumber || '').trim();
  const hasRealRoll = Boolean(roll && !/^CBM-/i.test(roll));
  const dept = String(student.department || '').trim();
  const hasRealDept = Boolean(dept && dept.toLowerCase() !== 'general');
  return hasName && hasMobile && hasCollege && hasRealRoll && hasRealDept;
}

const verifyGoogleRegistrationToken = (regToken) => {
  const decoded = jwt.verify(regToken, JWT_SECRET);
  if (!decoded || decoded.purpose !== 'google_registration' || !decoded.email || !decoded.sub) {
    throw new Error('Invalid or expired Google verification session. Please sign in with Google again.');
  }
  return decoded;
};

exports.verifyGoogleRegistrationToken = verifyGoogleRegistrationToken;

const generateToken = (user) => {
  return jwt.sign(
    {
      id: user._id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      collegeId: user.collegeId || null,
      tokenVersion: user.tokenVersion || 0,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
};

const formatUserResponse = (user) => ({
  id: user._id,
  fullName: user.fullName,
  email: user.email,
  mobileNumber: user.mobileNumber || '',
  role: user.role,
  collegeId: user.collegeId || null,
  collegeName: user.collegeName || '',
  avatar: user.avatar || '',
  emailVerified: Boolean(user.emailVerified),
  approvalStatus: user.approvalStatus || 'approved',
  authProvider: user.authProvider || 'local',
  lastLogin: user.lastLogin,
});

async function fetchUserProfile(user) {
  if (user.role === 'student') {
    return Student.findOne({ user: user._id })
      .populate('user', 'fullName email mobileNumber avatar collegeName collegeId')
      .populate('collegeId', 'collegeName code location')
      .populate({
        path: 'assignedBus',
        populate: [{ path: 'assignedDriver', populate: { path: 'user', select: 'fullName email' } }],
      })
      .populate({
        path: 'assignedRoute',
        populate: { path: 'stops.stop' },
      })
      .populate('assignedStop');
  }
  if (user.role === 'driver') {
    return Driver.findOne({ user: user._id })
      .populate('user', 'fullName email mobileNumber avatar collegeName collegeId')
      .populate('collegeId', 'collegeName code location')
      .populate({
        path: 'assignedBus',
        populate: { path: 'assignedRoute', populate: { path: 'stops.stop' } },
      })
      .populate({
        path: 'currentTrip',
        populate: { path: 'route', populate: { path: 'stops.stop' } },
      });
  }
  return null;
}

/**
 * Public auth & map configuration (never exposes secrets)
 * GET /api/auth/config
 */
exports.getAuthConfig = (req, res) => {
  const googleClientId = process.env.GOOGLE_CLIENT_ID || null;
  return res.status(200).json({
    success: true,
    googleAuthEnabled: Boolean(googleClientId),
    googleClientId,
    googleMapsEnabled: isGoogleMapsConfigured(),
    googleMapsApiKey: isGoogleMapsConfigured() ? process.env.GOOGLE_MAPS_API_KEY : null,
  });
};

/**
 * Student Registration with Email OTP Verification
 * POST /api/auth/register/student
 */
exports.registerStudent = async (req, res) => {
  try {
    const {
      fullName,
      email,
      mobileNumber,
      password,
      confirmPassword,
      collegeId,
      rollNumber,
      department,
      year,
    } = req.body;

    if (!fullName || !fullName.trim()) {
      return res.status(400).json({ success: false, message: 'Full name is required.' });
    }
    if (!validateEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }
    if (!validateMobile(mobileNumber)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit mobile number.' });
    }
    if (!collegeId) {
      return res.status(400).json({ success: false, message: 'Please select your college.' });
    }
    if (!rollNumber || !rollNumber.trim()) {
      return res.status(400).json({ success: false, message: 'Roll number is required.' });
    }
    if (!password || !confirmPassword) {
      return res.status(400).json({ success: false, message: 'Password and confirm password are required.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'Password and confirm password do not match.' });
    }

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      return res.status(400).json({ success: false, message: strength.message });
    }

    const college = await College.findOne({ _id: collegeId, status: 'approved', isActive: { $ne: false } });
    if (!college) {
      return res.status(400).json({ success: false, message: 'Selected college is invalid or inactive.' });
    }

    const collegeDepts = getDepartmentsForCollege(college);
    if (collegeDepts.length > 0 && (!department || !isValidDepartmentForCollege(college, department))) {
      return res.status(400).json({
        success: false,
        message: `Please select a valid undergraduate department for ${college.collegeName}.`,
      });
    }
    if (collegeDepts.length === 0 && (!department || !department.trim())) {
      return res.status(400).json({ success: false, message: 'Department selection is required.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const cleanedMobile = mobileNumber.trim();
    const normalizedRoll = rollNumber.toUpperCase().trim();

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      if (existingUser.emailVerified) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email already exists. Please log in instead.',
        });
      }
      if (existingUser.role !== 'student') {
        return res.status(409).json({
          success: false,
          message: 'An account with this email already exists.',
        });
      }
    }

    // Check duplicate mobile number on another verified account
    const mobileConflict = await User.findOne({
      mobileNumber: cleanedMobile,
      email: { $ne: normalizedEmail },
    });
    if (mobileConflict) {
      return res.status(409).json({
        success: false,
        message: 'This mobile number is already registered to another account.',
      });
    }

    const rollConflict = await Student.findOne({ rollNumber: normalizedRoll }).populate('user', 'email');
    if (rollConflict && rollConflict.user?.email !== normalizedEmail) {
      return res.status(409).json({
        success: false,
        message: 'A student with this roll number is already registered.',
      });
    }

    let user = existingUser;
    if (!user) {
      user = new User({
        fullName: fullName.trim(),
        email: normalizedEmail,
        mobileNumber: cleanedMobile,
        password,
        role: 'student',
        collegeId: college._id,
        collegeName: college.collegeName,
        emailVerified: false,
        approvalStatus: 'approved',
        isActive: false,
        authProvider: 'local',
      });
    } else {
      user.fullName = fullName.trim();
      user.mobileNumber = cleanedMobile;
      user.password = password;
      user.collegeId = college._id;
      user.collegeName = college.collegeName;
      user.isActive = false;
    }

    await user.save();

    let student = await Student.findOne({ user: user._id });
    if (!student) {
      student = new Student({
        user: user._id,
        collegeId: college._id,
        department: department?.trim() || 'General',
        year: year?.trim() || '1st Year',
      });
      if (rollNumber && rollNumber.trim()) {
        student.rollNumber = rollNumber.toUpperCase().trim();
      }
    } else {
      student.collegeId = college._id;
      if (department) student.department = department.trim();
      if (year) student.year = year.trim();
      if (rollNumber && rollNumber.trim()) student.rollNumber = rollNumber.toUpperCase().trim();
    }
    await student.save();

    const otpRes = await createAndSendOtp({
      email: normalizedEmail,
      mobileNumber: cleanedMobile,
      purpose: 'student_registration',
      userName: user.fullName,
    });

    if (!otpRes.success) {
      if (!existingUser) {
        await Student.deleteOne({ user: user._id });
        await User.deleteOne({ _id: user._id });
      }
      return res.status(otpRes.status || 502).json({
        success: false,
        retryAfterSeconds: otpRes.retryAfterSeconds,
        message: otpRes.message,
      });
    }

    return res.status(201).json({
      success: true,
      requiresOtpVerification: true,
      email: normalizedEmail,
      expiryMinutes: otpRes.expiryMinutes,
      cooldownSeconds: otpRes.cooldownSeconds,
      message: `Verification OTP sent to ${normalizedEmail}. Please verify your email to activate your account.`,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A student account with this email, mobile number, or roll number already exists.',
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Verify Registration OTP & Activate Student Account
 * POST /api/auth/verify-otp
 */
exports.verifyRegistrationOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!validateEmail(email) || !otp) {
      return res.status(400).json({ success: false, message: 'Email and OTP code are required.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found. Please register first.' });
    }

    if (user.emailVerified && user.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Account is already verified and active. Please log in.',
      });
    }

    const verifyRes = await verifyOtp({
      email: normalizedEmail,
      otp,
      purpose: 'student_registration',
      markUsed: true,
    });

    if (!verifyRes.success) {
      return res.status(verifyRes.status || 400).json({
        success: false,
        message: verifyRes.message,
      });
    }

    user.emailVerified = true;
    user.isActive = true;
    user.lastLogin = new Date();
    await user.save();

    const token = generateToken(user);
    const profile = await fetchUserProfile(user);

    return res.status(200).json({
      success: true,
      message: 'Email verified successfully! Your student account is now active.',
      token,
      user: formatUserResponse(user),
      profile,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Resend OTP (Registration or Password Reset)
 * POST /api/auth/resend-otp
 */
exports.resendOtp = async (req, res) => {
  try {
    const { email, purpose = 'student_registration' } = req.body;
    if (!validateEmail(email)) {
      return res.status(400).json({ success: false, message: 'Valid email address is required.' });
    }
    if (!['student_registration', 'password_reset'].includes(purpose)) {
      return res.status(400).json({ success: false, message: 'Invalid OTP purpose.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      if (purpose === 'password_reset') {
        return res.status(200).json({
          success: true,
          message: 'If this email is registered, a new OTP has been sent.',
        });
      }
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }

    if (purpose === 'student_registration' && user.emailVerified && user.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Email is already verified. Please log in.',
      });
    }

    const otpRes = await createAndSendOtp({
      email: normalizedEmail,
      mobileNumber: user.mobileNumber || null,
      purpose,
      userName: user.fullName,
    });

    if (!otpRes.success) {
      return res.status(otpRes.status || 429).json({
        success: false,
        retryAfterSeconds: otpRes.retryAfterSeconds,
        message: otpRes.message,
      });
    }

    return res.status(200).json({
      success: true,
      expiryMinutes: otpRes.expiryMinutes,
      cooldownSeconds: otpRes.cooldownSeconds,
      message: `A new OTP has been sent to ${normalizedEmail}.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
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

    if (user.role === 'driver' && user.approvalStatus && user.approvalStatus !== 'approved') {
      return res.status(403).json({
        success: false,
        approvalStatus: user.approvalStatus,
        message:
          user.approvalStatus === 'pending'
            ? `Your driver access request for ${user.collegeName || 'your college'} is pending administrator approval.`
            : `Your driver access request was rejected.${user.approvalReason ? ` Reason: ${user.approvalReason}` : ''}`,
      });
    }

    if (user.role === 'student' && user.emailVerified === false) {
      return res.status(403).json({
        success: false,
        requiresOtpVerification: true,
        email: user.email,
        message: 'Please verify your email with the OTP sent during registration before logging in.',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your account is inactive or deactivated. Please contact the administrator.',
      });
    }

    if (role && user.role !== role && user.role !== 'superadmin') {
      return res.status(403).json({
        success: false,
        message: `Account is registered as '${user.role}', not '${role}'. Please select the correct portal.`,
      });
    }

    if (user.authProvider === 'google' && !user.password) {
      return res.status(400).json({
        success: false,
        message: 'This account uses Google Sign-In. Please click "Sign in with Google" or use Forgot Password to set a password.',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    user.lastLogin = new Date();
    await user.save();

    const token = generateToken(user);
    const profileData = await fetchUserProfile(user);

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: formatUserResponse(user),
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
 * Google Sign-In & Sign-Up
 * POST /api/auth/google
 */
exports.googleAuth = async (req, res) => {
  try {
    const { credential, accessToken, code, redirectUri, collegeId, role } = req.body;
    const googleClient = getGoogleClient();

    if (!googleClient) {
      return res.status(503).json({
        success: false,
        message: 'Google authentication is not configured on the server.',
      });
    }

    if (!credential && !accessToken && !code) {
      return res.status(400).json({
        success: false,
        message: 'Google authentication credential is required.',
      });
    }

    let payload;
    try {
      payload = await verifyGoogleTokenPayload({ credential, accessToken, code, redirectUri });
    } catch (verifyErr) {
      return res.status(401).json({
        success: false,
        message: verifyErr.message || 'Google authentication could not be verified. Please try again.',
      });
    }

    if (!payload || !payload.email || payload.email_verified === false) {
      return res.status(400).json({
        success: false,
        message: 'A verified Google email address is required.',
      });
    }

    const normalizedEmail = payload.email.toLowerCase().trim();
    const matchedUsers = await User.find({
      $or: [{ email: normalizedEmail }, { googleId: payload.sub }],
    });

    if (matchedUsers.length > 1) {
      return res.status(409).json({
        success: false,
        message:
          'Multiple conflicting account records exist for this Google identity. Please contact your college administrator.',
      });
    }

    let user = matchedUsers[0] || null;

    if (user) {
      if (user.role === 'driver' && user.approvalStatus && user.approvalStatus !== 'approved') {
        return res.status(403).json({
          success: false,
          message:
            user.approvalStatus === 'pending'
              ? 'Your driver access request is pending administrator approval.'
              : `Your driver access request was rejected.${user.approvalReason ? ` Reason: ${user.approvalReason}` : ''}`,
        });
      }

      // Database-stored role is authoritative regardless of whichever role tab user selected before Google Sign-In
      // Admins still require active status verified below; students/drivers never elevate privileges.
      if (user.role === 'student' && !user.emailVerified) {
        user.emailVerified = true;
        user.isActive = true;
      }

      if (!user.isActive) {
        return res.status(403).json({
          success: false,
          message: 'Your account has been deactivated. Please contact the administrator.',
        });
      }

      if (!user.googleId) user.googleId = payload.sub;
      if (!user.avatar && payload.picture) user.avatar = payload.picture;
      if (user.authProvider === 'local') user.authProvider = 'both';
      user.lastLogin = new Date();
      await user.save();

      if (user.role === 'student') {
        const studentDoc = await Student.findOne({ user: user._id });
        if (!isStudentProfileComplete(user, studentDoc)) {
          const existingRoll = String(studentDoc?.rollNumber || '').trim();
          const existingDept = String(studentDoc?.department || '').trim();
          const googleRegistrationToken = issueGoogleRegistrationToken(payload, {
            existingUserId: user._id,
          });
          return res.status(200).json({
            success: true,
            isNewUser: false,
            isIncompleteProfile: true,
            registrationRequired: true,
            role: 'student',
            googleRegistrationToken,
            inferredCollegeId: user.collegeId || studentDoc?.collegeId || null,
            googleProfile: {
              email: normalizedEmail,
              fullName: user.fullName || payload.name || '',
              mobileNumber: user.mobileNumber || '',
              rollNumber: existingRoll && !/^CBM-/i.test(existingRoll) ? existingRoll : '',
              department: existingDept && existingDept.toLowerCase() !== 'general' ? existingDept : '',
              year: studentDoc?.year || '1st Year',
              avatar: user.avatar || payload.picture || '',
            },
            message: 'Please complete your required student details to access the student dashboard.',
          });
        }
      }

      const token = generateToken(user);
      const profile = await fetchUserProfile(user);

      return res.status(200).json({
        success: true,
        message: 'Signed in with Google successfully.',
        token,
        user: formatUserResponse(user),
        profile,
      });
    }

    // New user registration via Google: do NOT auto-create user in DB until full registration form is submitted
    const requestedRole = role === 'driver' ? 'driver' : role === 'admin' ? 'admin' : 'student';

    if (requestedRole === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Administrator accounts cannot be self-registered. Please contact your system administrator.',
      });
    }

    const inferredCollege =
      requestedRole === 'student' ? await inferCollegeFromEmail(normalizedEmail) : null;
    const googleRegistrationToken = issueGoogleRegistrationToken(payload);

    return res.status(200).json({
      success: true,
      isNewUser: true,
      registrationRequired: true,
      role: requestedRole,
      googleRegistrationToken,
      inferredCollegeId: inferredCollege?._id || null,
      googleProfile: {
        email: normalizedEmail,
        fullName: payload.name || '',
        avatar: payload.picture || '',
      },
      message:
        requestedRole === 'driver'
          ? 'Google account verified. Complete all required driver and licence details to submit your access request.'
          : 'Google account verified. Please complete all required student registration details to create your account.',
    });
  } catch (error) {
    console.error('Google Auth error:', error);
    return res.status(500).json({
      success: false,
      message: 'Google authentication failed. Please try again.',
    });
  }
};

/**
 * Complete Google Student Registration after verifying all mandatory student details
 * POST /api/auth/google/complete-student
 */
exports.completeGoogleStudentRegistration = async (req, res) => {
  try {
    const {
      googleRegistrationToken,
      credential,
      accessToken,
      code,
      redirectUri,
      fullName,
      mobileNumber,
      collegeId,
      rollNumber,
      department,
      year,
    } = req.body;

    let googleInfo = null;
    if (googleRegistrationToken) {
      try {
        const decoded = verifyGoogleRegistrationToken(googleRegistrationToken);
        googleInfo = {
          sub: decoded.sub,
          email: decoded.email,
          name: decoded.name,
          picture: decoded.avatar,
          existingUserId: decoded.existingUserId || null,
        };
      } catch (err) {
        return res.status(401).json({
          success: false,
          message: err.message || 'Google verification expired. Please click Continue with Google again.',
        });
      }
    } else if (credential || accessToken || code) {
      try {
        googleInfo = await verifyGoogleTokenPayload({ credential, accessToken, code, redirectUri });
      } catch (err) {
        return res.status(401).json({ success: false, message: 'Google token verification failed.' });
      }
    } else {
      return res.status(400).json({
        success: false,
        message: 'Google authentication token is required. Please sign in with Google first.',
      });
    }

    if (!googleInfo?.email || !googleInfo?.sub) {
      return res.status(400).json({ success: false, message: 'Verified Google email is required.' });
    }

    if (!fullName || !fullName.trim()) {
      return res.status(400).json({ success: false, message: 'Full name is required.' });
    }
    if (!validateMobile(mobileNumber)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit mobile number.' });
    }
    if (!collegeId) {
      return res.status(400).json({ success: false, message: 'Please select your college.' });
    }
    if (!rollNumber || !rollNumber.trim()) {
      return res.status(400).json({ success: false, message: 'Roll number is required.' });
    }

    const college = await College.findOne({ _id: collegeId, status: 'approved', isActive: { $ne: false } });
    if (!college) {
      return res.status(400).json({ success: false, message: 'Selected college is invalid or inactive.' });
    }

    const collegeDepts = getDepartmentsForCollege(college);
    if (collegeDepts.length > 0 && (!department || !isValidDepartmentForCollege(college, department))) {
      return res.status(400).json({
        success: false,
        message: `Please select a valid undergraduate department for ${college.collegeName}.`,
      });
    }
    if (collegeDepts.length === 0 && (!department || !department.trim())) {
      return res.status(400).json({ success: false, message: 'Department is required.' });
    }

    const normalizedEmail = googleInfo.email.toLowerCase().trim();
    const cleanedMobile = mobileNumber.trim();
    const normalizedRoll = rollNumber.toUpperCase().trim();

    let user = await User.findOne({
      $or: [{ email: normalizedEmail }, { googleId: googleInfo.sub }],
    });

    if (user && !googleInfo.existingUserId) {
      const existingStudent = await Student.findOne({ user: user._id });
      if (isStudentProfileComplete(user, existingStudent)) {
        return res.status(409).json({
          success: false,
          message: 'An account with this Google account already exists. Please sign in instead.',
        });
      }
    }

    const mobileConflict = await User.findOne({
      mobileNumber: cleanedMobile,
      ...(user ? { _id: { $ne: user._id } } : {}),
    });
    if (mobileConflict) {
      return res.status(409).json({
        success: false,
        message: 'This mobile number is already registered with another account.',
      });
    }

    const dupRoll = await Student.findOne({
      rollNumber: normalizedRoll,
      ...(user ? { user: { $ne: user._id } } : {}),
    });
    if (dupRoll) {
      return res.status(409).json({
        success: false,
        message: 'A student with this roll number is already registered.',
      });
    }

    if (!user) {
      user = new User({
        fullName: fullName.trim(),
        email: normalizedEmail,
        mobileNumber: cleanedMobile,
        googleId: googleInfo.sub,
        authProvider: 'google',
        role: 'student',
        collegeId: college._id,
        collegeName: college.collegeName,
        avatar: googleInfo.picture || '',
        emailVerified: true,
        approvalStatus: 'approved',
        isActive: true,
        lastLogin: new Date(),
      });
    } else {
      user.fullName = fullName.trim();
      user.mobileNumber = cleanedMobile;
      if (!user.googleId) user.googleId = googleInfo.sub;
      user.collegeId = college._id;
      user.collegeName = college.collegeName;
      user.emailVerified = true;
      user.isActive = true;
      user.lastLogin = new Date();
    }
    await user.save();

    let student = await Student.findOne({ user: user._id });
    if (!student) {
      student = new Student({
        user: user._id,
        collegeId: college._id,
        rollNumber: normalizedRoll,
        department: department.trim(),
        year: year?.trim() || '1st Year',
      });
    } else {
      student.collegeId = college._id;
      student.rollNumber = normalizedRoll;
      student.department = department.trim();
      if (year && year.trim()) student.year = year.trim();
    }
    await student.save();

    const token = generateToken(user);
    const profile = await fetchUserProfile(user);

    return res.status(googleInfo.existingUserId ? 200 : 201).json({
      success: true,
      message: 'Student account registered successfully with Google.',
      token,
      user: formatUserResponse(user),
      profile,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A student account with these details already exists.',
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get current authenticated user
 * GET /api/auth/me
 */
exports.getMe = async (req, res) => {
  try {
    const user = req.user;
    const profileData = await fetchUserProfile(user);

    return res.status(200).json({
      success: true,
      user: formatUserResponse(user),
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
 * Update authenticated user's profile (name, mobile number, etc.)
 * PUT /api/auth/profile
 */
exports.updateProfile = async (req, res) => {
  try {
    const { fullName, mobileNumber } = req.body;
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (fullName !== undefined) {
      const cleanedName = String(fullName).trim();
      if (cleanedName.length < 2) {
        return res.status(400).json({ success: false, message: 'Full name must be at least 2 characters.' });
      }
      user.fullName = cleanedName;
    }

    if (mobileNumber !== undefined) {
      const cleanedMobile = String(mobileNumber).trim();
      if (cleanedMobile && !validateMobile(cleanedMobile)) {
        return res.status(400).json({ success: false, message: 'Please enter a valid mobile number.' });
      }
      user.mobileNumber = cleanedMobile || undefined;
    }

    await user.save();
    const profile = await fetchUserProfile(user);

    return res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      user: formatUserResponse(user),
      profile,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Change Password (authenticated) - invalidates older sessions and returns a new token
 * POST /api/auth/change-password
 */
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Both current password and new password are required.',
      });
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirm password do not match.',
      });
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      return res.status(400).json({ success: false, message: strength.message });
    }

    const user = await User.findById(req.user._id);
    if (user.password) {
      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        return res.status(400).json({
          success: false,
          message: 'Current password does not match.',
        });
      }
    }

    user.password = newPassword;
    if (user.authProvider === 'google') {
      user.authProvider = 'both';
    }
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      token,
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
 * Forgot Password - Step 1: Send OTP to registered email
 * POST /api/auth/forgot-password
 */
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!validateEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid registered email address.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(200).json({
        success: true,
        message: 'If this email is registered, a password reset OTP has been sent.',
      });
    }

    const otpRes = await createAndSendOtp({
      email: normalizedEmail,
      mobileNumber: user.mobileNumber || null,
      purpose: 'password_reset',
      userName: user.fullName,
    });

    if (!otpRes.success) {
      return res.status(otpRes.status || 502).json({
        success: false,
        retryAfterSeconds: otpRes.retryAfterSeconds,
        message: otpRes.message,
      });
    }

    return res.status(200).json({
      success: true,
      expiryMinutes: otpRes.expiryMinutes,
      cooldownSeconds: otpRes.cooldownSeconds,
      message: 'If this email is registered, a password reset OTP has been sent.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Forgot Password - Step 2: Verify OTP before displaying new password form
 * POST /api/auth/verify-reset-otp
 */
exports.verifyResetOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!validateEmail(email) || !otp) {
      return res.status(400).json({ success: false, message: 'Email and OTP are required.' });
    }

    const verifyRes = await verifyOtp({
      email,
      otp,
      purpose: 'password_reset',
      markUsed: false,
    });

    if (!verifyRes.success) {
      return res.status(verifyRes.status || 400).json({
        success: false,
        message: verifyRes.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: 'OTP verified. You can now set a new password.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Forgot Password - Step 3: Reset Password using verified OTP
 * POST /api/auth/reset-password
 */
exports.resetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword, confirmPassword } = req.body;

    if (!validateEmail(email) || !otp || !newPassword || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Email, OTP, new password, and confirm password are all required.',
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirm password must match.',
      });
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      return res.status(400).json({ success: false, message: strength.message });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid password reset request.' });
    }

    const verifyRes = await verifyOtp({
      email: normalizedEmail,
      otp,
      purpose: 'password_reset',
      markUsed: true,
      requireAlreadyVerified: true,
    });

    if (!verifyRes.success) {
      return res.status(verifyRes.status || 400).json({
        success: false,
        message: verifyRes.message,
      });
    }

    user.password = newPassword;
    if (user.authProvider === 'google') {
      user.authProvider = 'both';
    }
    user.emailVerified = true;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password reset successful! You can now log in with your new password.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Logout handler (client clears token; endpoint confirms session signout)
 * POST /api/auth/logout
 */
exports.logout = async (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
};
