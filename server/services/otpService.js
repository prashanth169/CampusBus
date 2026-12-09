const crypto = require('crypto');
const OtpRecord = require('../models/OtpRecord');
const { sendEmail } = require('./emailService');
const { sendSms, isSmsConfigured } = require('./smsService');

const OTP_EXPIRY_MINUTES = Math.max(1, Number(process.env.OTP_EXPIRY_MINUTES) || 10);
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

/**
 * Generate, store, and deliver a secure 6-digit OTP via Email (and MSG91 SMS if configured)
 */
async function createAndSendOtp({ email, mobileNumber = null, purpose, userName = 'User' }) {
  const normalizedEmail = email.toLowerCase().trim();
  const now = new Date();

  // Check rate limiting & resend cooldown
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
        message: 'Too many OTP requests. Please try again after an hour.',
      };
    }
  }

  // Invalidate any previous unused OTPs for this email & purpose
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
    mobileNumber: mobileNumber || null,
    purpose,
    otpHash,
    expiresAt,
    resendCount: withinPrevHour ? (latest.resendCount || 1) + 1 : 1,
    windowStartAt: withinPrevHour ? latest.windowStartAt || latest.createdAt : now,
    lastSentAt: now,
  });

  const purposeTitle =
    purpose === 'password_reset'
      ? 'Password Reset Verification Code'
      : 'Email Verification OTP';

  const purposeAction =
    purpose === 'password_reset'
      ? 'reset your Campus Bus Mate account password'
      : 'verify your email and activate your Campus Bus Mate student account';

  const emailResult = await sendEmail({
    to: normalizedEmail,
    subject: `${purposeTitle} - Campus Bus Mate`,
    text: `Hello ${userName},\n\nYour 6-digit verification OTP to ${purposeAction} is: ${otp}\n\nThis OTP is valid for ${OTP_EXPIRY_MINUTES} minutes. Do not share this code with anyone.\n\nRegards,\nCampus Bus Mate Team`,
    html: `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 12px; padding: 24px; background: #FFFFFF;">
        <h2 style="color: #142D4E; margin: 0 0 8px 0;">Campus Bus Mate</h2>
        <p style="color: #475569; font-size: 14px; margin: 0 0 18px 0;">Hello ${userName},</p>
        <p style="color: #1E293B; font-size: 14px; margin: 0 0 16px 0;">
          Use the following 6-digit One-Time Password (OTP) to ${purposeAction}:
        </p>
        <div style="background: #F1F5F9; border: 1px dashed #2563EB; border-radius: 10px; padding: 16px; text-align: center; margin: 16px 0;">
          <span style="font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #142D4E; font-family: monospace;">${otp}</span>
        </div>
        <p style="color: #64748B; font-size: 12px; margin: 16px 0 0 0;">
          This code expires in <strong>${OTP_EXPIRY_MINUTES} minutes</strong>. If you did not request this, please ignore this email.
        </p>
      </div>
    `,
  });

  if (!emailResult.success) {
    // Clean up record so user isn't penalized for SMTP failure
    await OtpRecord.findByIdAndDelete(record._id);
    return {
      success: false,
      status: 502,
      message: 'Failed to deliver verification email. Please verify your email address or try again later.',
    };
  }

  let smsResult = null;
  if (mobileNumber && isSmsConfigured()) {
    smsResult = await sendSms({
      mobiles: mobileNumber,
      message: `Your Campus Bus Mate OTP is ${otp}. Valid for ${OTP_EXPIRY_MINUTES} mins.`,
    });
  }

  return {
    success: true,
    expiresAt,
    expiryMinutes: OTP_EXPIRY_MINUTES,
    cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    emailSent: true,
    smsSent: Boolean(smsResult?.success),
  };
}

/**
 * Verify an OTP record
 */
async function verifyOtp({ email, otp, purpose, markUsed = true, requireAlreadyVerified = false }) {
  const normalizedEmail = email.toLowerCase().trim();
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
      message: 'This OTP has already been verified. Please request a new OTP if needed.',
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
  if (!record.verifiedAt) {
    record.verifiedAt = now;
  }
  if (markUsed) {
    record.usedAt = now;
  }
  await record.save();

  return { success: true, record };
}

module.exports = {
  createAndSendOtp,
  verifyOtp,
  OTP_EXPIRY_MINUTES,
  OTP_RESEND_COOLDOWN_SECONDS,
};
