const mongoose = require('mongoose');

const otpRecordSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    mobileNumber: {
      type: String,
      trim: true,
      default: null,
    },
    purpose: {
      type: String,
      enum: ['student_registration', 'password_reset', 'email_verification'],
      required: true,
      index: true,
    },
    otpHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    resendCount: {
      type: Number,
      default: 1,
    },
    windowStartAt: {
      type: Date,
      default: Date.now,
    },
    lastSentAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

otpRecordSchema.index({ email: 1, purpose: 1, createdAt: -1 });
otpRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

module.exports = mongoose.model('OtpRecord', otpRecordSchema);
