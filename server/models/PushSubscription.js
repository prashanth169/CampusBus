const mongoose = require('mongoose');

const pushSubscriptionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    collegeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'College',
      default: null,
      index: true,
    },
    role: {
      type: String,
      enum: ['student', 'driver', 'admin', 'superadmin'],
      required: true,
      index: true,
    },
    endpoint: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: {
      type: String,
      default: '',
    },
    preferences: {
      tripStarted: { type: Boolean, default: true },
      busApproaching: { type: Boolean, default: true },
      etaDelay: { type: Boolean, default: true },
      tripCancelled: { type: Boolean, default: true },
      routeChanges: { type: Boolean, default: true },
      driverRequests: { type: Boolean, default: true },
    },
    active: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('PushSubscription', pushSubscriptionSchema);
