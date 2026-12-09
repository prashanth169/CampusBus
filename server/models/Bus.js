const mongoose = require('mongoose');

const busSchema = new mongoose.Schema(
  {
    collegeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'College',
      default: null,
      index: true,
    },
    busNumber: {
      type: String,
      required: [true, 'Bus number is required'],
      trim: true,
      uppercase: true,
      index: true,
    },
    registrationNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    capacity: {
      type: Number,
      required: [true, 'Capacity is required'],
      min: 1,
      default: 40,
    },
    model: {
      type: String,
      trim: true,
      default: 'College Standard Bus',
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'maintenance', 'on_trip'],
      default: 'active',
      index: true,
    },
    assignedDriver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Driver',
      default: null,
    },
    assignedRoute: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Route',
      default: null,
    },
    currentLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      speed: { type: Number, default: 0 },
      heading: { type: Number, default: 0 },
      updatedAt: { type: Date, default: null },
    },
    lastKnownStop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Stop',
      default: null,
    },
    deviceStatus: {
      type: String,
      enum: ['online', 'offline'],
      default: 'offline',
    },
  },
  {
    timestamps: true,
  }
);

busSchema.index({ collegeId: 1, busNumber: 1 }, { unique: true });

module.exports = mongoose.model('Bus', busSchema);
