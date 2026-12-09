const mongoose = require('mongoose');

const tripSchema = new mongoose.Schema(
  {
    collegeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'College',
      default: null,
      index: true,
    },
    bus: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bus',
      required: true,
      index: true,
    },
    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Driver',
      required: true,
      index: true,
    },
    route: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Route',
      required: true,
      index: true,
    },
    tripType: {
      type: String,
      enum: ['morning_pickup', 'evening_drop', 'special'],
      default: 'morning_pickup',
    },
    startTime: {
      type: Date,
      default: null,
    },
    endTime: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['scheduled', 'in_progress', 'completed', 'cancelled', 'delayed'],
      default: 'scheduled',
      index: true,
    },
    currentStopIndex: {
      type: Number,
      default: 0,
    },
    nextStop: {
      stopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Stop', default: null },
      name: { type: String, default: '' },
      etaMinutes: { type: Number, default: 0 },
      distanceMeters: { type: Number, default: 0 },
    },
    delayMinutes: {
      type: Number,
      default: 0,
    },
    delayReason: {
      type: String,
      default: '',
    },
    emergencyAlert: {
      active: { type: Boolean, default: false },
      message: { type: String, default: '' },
      reportedAt: { type: Date, default: null },
      resolvedAt: { type: Date, default: null },
    },
    polylineHistory: [
      {
        latitude: { type: Number, required: true },
        longitude: { type: Number, required: true },
        speed: { type: Number, default: 0 },
        heading: { type: Number, default: 0 },
        timestamp: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Trip', tripSchema);
