const mongoose = require('mongoose');

const stopTimingSchema = new mongoose.Schema(
  {
    stop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Stop',
      required: true,
    },
    stopName: {
      type: String,
      trim: true,
      default: '',
    },
    order: {
      type: Number,
      required: true,
      min: 1,
    },
    arrivalMinutes: {
      type: Number,
      required: true,
      min: 0,
      max: 1439,
    },
    arrivalTimeFormatted: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
);

const busScheduleSchema = new mongoose.Schema(
  {
    collegeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'College',
      required: true,
      index: true,
    },
    route: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Route',
      required: true,
      index: true,
    },
    bus: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bus',
      default: null,
      index: true,
    },
    tripPeriod: {
      type: String,
      enum: ['morning', 'evening'],
      required: true,
    },
    direction: {
      type: String,
      enum: ['college_to_stops', 'stops_to_college'],
      required: true,
    },
    departureMinutes: {
      type: Number,
      required: true,
      min: 0,
      max: 1439,
    },
    departureTimeFormatted: {
      type: String,
      required: true,
      trim: true,
    },
    timezone: {
      type: String,
      default: 'Asia/Kolkata',
    },
    daysOfWeek: {
      type: [Number], // 0 = Sun ... 6 = Sat
      default: [1, 2, 3, 4, 5, 6],
    },
    stopTimings: {
      type: [stopTimingSchema],
      default: [],
    },
    active: {
      type: Boolean,
      default: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

busScheduleSchema.index(
  { collegeId: 1, route: 1, bus: 1, tripPeriod: 1, direction: 1 },
  { unique: true }
);

module.exports = mongoose.model('BusSchedule', busScheduleSchema);
