const crypto = require('crypto');
const OtpRecord = require('../models/OtpRecord');
const { sendEmail } = require('./emailService');

const OTP_EXPIRY_MINUTES = Math.max(1, Number(process.env.OTP_EXPIRY_MINUTES) || 5);
const OTP_RESEND_COOLDOWN_SECONDS = Math.max(15, Number(process.env.OTP_RESEND_COOLDOWN_SECONDS) || 60);
const OTP_MAX_SENDS_PER_HOUR = 5;
const OTP_MAX_ATTEMPTS = 5;

function hashOtp(otp, email) {
  return crypto
    .createHash('sha256')
    .update(`${String(otp).trim()}:${String(email).toLowerCase().trim()}`)
    .digest('hex');
}

function timingSafeHexEqual(a, b) {
  const bufA = Buffer.from(String(a), 'hex');
  const bufB = Buffer.from(String(b), 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Generate a cryptographically random 6-digit OTP, store its salted hash,
 * enforce rate limits/cooldowns, and deliver via email. Never logs OTPs.
 */
async function createAndSendOtp({ email, purpose, userName = 'Student' }) {
  const normalizedEmail = String(email || '').toLowerCase().trim();
  const now = new Date();

  await OtpRecord.deleteMany({
    email: normalizedEmail,
    expiresAt: { $lt: new Date(now.getTime() - 60 * 60 * 1000) },
  });

  const latest = await OtpRecord.findOne({ email: normalizedEmail, purpose }).sort({ createdAt: -1 });
  if (latest) {
    const secondsSinceLast = Math.floor((now.getTime() - new Date(latest.lastSentAt).getTime()) / 1000);
    if (secondsSinceLast < OTP_RESEND_COOLDOWN_SECONDS && !latest.usedAt) {
      const waitSeconds = OTP_RESEND_COOLDOWN_SECONDS - secondsSinceLast;
      return {
        success: false,
        status: 429,
        retryAfterSeconds: waitSeconds,
        message: `Please wait ${waitSeconds} seconds before requesting another OTP.`,
      };
    }

    const windowStart = latest.windowStartAt ? new Date(latest.windowStartAt) : new Date(latest.createdAt);
    const withinHour = now.getTime() - windowStart.getTime() < 60 * 60 * 1000;
    if (withinHour && (latest.resendCount || 1) >= OTP_MAX_SENDS_PER_HOUR) {
      return {
        success: false,
        status: 429,
        message: 'Too many OTP requests. Please try again later.',
      };
    }
  }

  await OtpRecord.updateMany(
    { email: normalizedEmail, purpose, usedAt: null },
    { $set: { usedAt: now } }
  );

  const otp = crypto.randomInt(100000, 1000000).toString();
  const otpHash = hashOtp(otp, normalizedEmail);
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);

  const withinPrevHour =
    latest &&
    now.getTime() - new Date(latest.windowStartAt || latest.createdAt).getTime() < 60 * 60 * 1000;

  const record = await OtpRecord.create({
    email: normalizedEmail,
    purpose,
    otpHash,
    expiresAt,
    resendCount: withinPrevHour ? (latest.resendCount || 1) + 1 : 1,
    windowStartAt: withinPrevHour ? latest.windowStartAt || latest.createdAt : now,
    lastSentAt: now,
  });

  const isReset = purpose === 'password_reset';
  const subjectTitle = isReset ? 'Password Reset Verification Code' : 'Email Verification OTP';
  const actionLine = isReset
    ? 'reset your CampusBus account password'
    : 'verify your email address and activate your CampusBus account';
  const safeName = escapeHtml(userName);

  const emailResult = await sendEmail({
    to: normalizedEmail,
    subject: `${subjectTitle} - CampusBus`,
    text: `Hello ${userName},\n\nYour 6-digit verification OTP to ${actionLine} is: ${otp}\n\nThis code expires in ${OTP_EXPIRY_MINUTES} minutes. Do not share it with anyone.\n\nCampusBus Team`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 540px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 14px; overflow: hidden; background: #FFFFFF;">
        <div style="background: #142D4E; padding: 22px 26px; color: #FFFFFF;">
          <div style="font-size: 11px; letter-spacing: 1.4px; text-transform: uppercase; opacity: 0.8; font-weight: 700;">CampusBus</div>
          <h2 style="margin: 6px 0 0; font-size: 19px;">${subjectTitle}</h2>
        </div>
        <div style="padding: 26px;">
          <p style="color: #334155; font-size: 14px; margin: 0 0 12px;">Hello <strong>${safeName}</strong>,</p>
          <p style="color: #475569; font-size: 14px; line-height: 1.5; margin: 0 0 18px;">
            Enter the 6-digit OTP below to ${actionLine}:
          </p>
          <div style="background: #F8FAFC; border: 2px dashed #2563EB; border-radius: 10px; padding: 16px; text-align: center; margin: 16px 0;">
            <span style="font-size: 30px; font-weight: 800; letter-spacing: 8px; color: #142D4E; font-family: monospace;">${otp}</span>
          </div>
          <p style="color: #0F172A; font-size: 13px; font-weight: 600; margin: 14px 0 6px;">Valid for ${OTP_EXPIRY_MINUTES} minutes.</p>
          <p style="color: #64748B; font-size: 12px; margin: 0;">If you did not request this code, please ignore this email.</p>
        </div>
      </div>
    `,
  });

  if (!emailResult.success) {
    await OtpRecord.findByIdAndDelete(record._id);
    return {
      success: false,
      status: 502,
      message: 'Failed to deliver verification email. Please verify your email address or try again later.',
    };
  }

  return {
    success: true,
    expiresAt,
    expiryMinutes: OTP_EXPIRY_MINUTES,
    cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    emailSent: true,
    provider: emailResult.provider,
  };
}

/**
 * Verify a hashed OTP code enforcing expiration, max attempts, and single-use.
 */
async function verifyOtp({ email, otp, purpose, markUsed = true, requireAlreadyVerified = false }) {
  const normalizedEmail = String(email || '').toLowerCase().trim();
  const trimmedOtp = String(otp || '').trim();

  if (!trimmedOtp) {
    return { success: false, status: 400, message: 'OTP code is required.' };
  }

  const record = await OtpRecord.findOne({
    email: normalizedEmail,
    purpose,
    usedAt: null,
  }).sort({ createdAt: -1 });

  if (!record) {
    return { success: false, status: 400, message: 'No active OTP found. Please request a new OTP.' };
  }

  if (record.expiresAt <= new Date()) {
    return { success: false, status: 400, message: 'OTP has expired. Please request a new OTP.' };
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    return {
      success: false,
      status: 429,
      message: 'Too many invalid OTP attempts. Please request a new OTP.',
    };
  }

  if (requireAlreadyVerified && !record.verifiedAt) {
    return {
      success: false,
      status: 400,
      message: 'Please verify your OTP before resetting your password.',
    };
  }

  if (!requireAlreadyVerified && record.verifiedAt) {
    return {
      success: false,
      status: 400,
      message: 'This OTP has already been used. Please request a new OTP.',
    };
  }

  const candidateHash = hashOtp(trimmedOtp, normalizedEmail);
  if (!timingSafeHexEqual(candidateHash, record.otpHash)) {
    record.attempts += 1;
    await record.save();
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - record.attempts);
    return {
      success: false,
      status: 400,
      message:
        remaining > 0
          ? `Invalid OTP. ${remaining} attempt(s) remaining.`
          : 'Too many invalid attempts. Please request a new OTP.',
    };
  }

  const now = new Date();
  if (!record.verifiedAt) record.verifiedAt = now;
  if (markUsed) record.usedAt = now;
  await record.save();

  return { success: true, record };
}

module.exports = {
  createAndSendOtp,
  verifyOtp,
  OTP_EXPIRY_MINUTES,
  OTP_RESEND_COOLDOWN_SECONDS,
};
