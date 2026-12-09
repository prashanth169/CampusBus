const crypto = require('crypto');
const OtpRecord = require('../models/OtpRecord');
const { sendEmail } = require('./emailService');
const { sendSms, isSmsConfigured } = require('./smsService');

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

/**
 * Generate, store, and deliver a secure 6-digit OTP via Email (and MSG91 SMS if configured)
 */
async function createAndSendOtp({ email, mobileNumber = null, purpose, userName = 'User' }) {
  const normalizedEmail = email.toLowerCase().trim();
  const now = new Date();

  // Clean up stale expired OTP records older than 1 hour for this email
  await OtpRecord.deleteMany({
    email: normalizedEmail,
    expiresAt: { $lt: new Date(now.getTime() - 60 * 60 * 1000) },
  });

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
      <div style="font-family: 'Segoe UI', Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 16px; overflow: hidden; background: #FFFFFF; box-shadow: 0 4px 12px rgba(20, 45, 78, 0.06);">
        <div style="background: linear-gradient(135deg, #142D4E 0%, #1E40AF 100%); padding: 24px 28px; color: #FFFFFF;">
          <p style="margin: 0; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; opacity: 0.85; font-weight: 700;">Campus Bus Mate</p>
          <h1 style="margin: 6px 0 0 0; font-size: 20px; font-weight: 700;">${purposeTitle}</h1>
        </div>
        <div style="padding: 28px;">
          <p style="color: #334155; font-size: 15px; margin: 0 0 12px 0;">Hello <strong>${userName}</strong>,</p>
          <p style="color: #475569; font-size: 14px; line-height: 1.6; margin: 0 0 20px 0;">
            Use the following 6-digit One-Time Password (OTP) to ${purposeAction}:
          </p>
          <div style="background: #F8FAFC; border: 2px dashed #2563EB; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0;">
            <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #142D4E; font-family: 'Courier New', monospace;">${otp}</span>
          </div>
          <p style="color: #0F172A; font-size: 13px; font-weight: 600; margin: 16px 0 8px 0;">
            Valid for ${OTP_EXPIRY_MINUTES} minutes only.
          </p>
          <p style="color: #64748B; font-size: 12px; line-height: 1.5; margin: 0;">
            For your security, never share this code with anyone. If you did not initiate this request, you can safely ignore this email.
          </p>
        </div>
        <div style="background: #F8FAFC; padding: 14px 28px; border-top: 1px solid #E2E8F0; color: #94A3B8; font-size: 11px;">
          Sent by Campus Bus Mate (${process.env.EMAIL_USER || 'campusbusmate@gmail.com'})
        </div>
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
