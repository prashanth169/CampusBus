const mongoose = require('mongoose');

const routeStopSchema = new mongoose.Schema(
  {
    stop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Stop',
      required: true,
    },
    order: {
      type: Number,
      required: true,
    },
    scheduledTimeOffsetMinutes: {
      type: Number,
      default: 0,
    },
  },
  { _id: false }
);

const pointSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    address: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const routeSchema = new mongoose.Schema(
  {
    collegeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'College',
      default: null,
      index: true,
    },
    academicYear: {
      type: String,
      default: '2026–27',
      trim: true,
    },
    busNumber: {
      type: String,
      trim: true,
      uppercase: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Route name is required'],
      trim: true,
    },
    code: {
      type: String,
      required: [true, 'Route code is required'],
      trim: true,
      uppercase: true,
    },
    startingLocation: {
      type: String,
      trim: true,
      default: '',
    },
    destination: {
      type: String,
      trim: true,
      default: '',
    },
    morningPickupTime: {
      type: String,
      trim: true,
      default: '8:00 AM',
    },
    eveningDepartureTime: {
      type: String,
      trim: true,
      default: '4:35 PM',
    },
    color: {
      type: String,
      trim: true,
      default: '#2563EB',
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    startPoint: {
      type: pointSchema,
      required: true,
    },
    endPoint: {
      type: pointSchema,
      required: true,
    },
    stops: [routeStopSchema],
    roadGeometry: {
      type: [[Number]], // Array of [latitude, longitude] points along actual roads
      default: [],
    },
    legDurations: {
      type: [Number], // Minutes per consecutive stop leg
      default: [],
    },
    legDistances: {
      type: [Number], // Meters per consecutive stop leg
      default: [],
    },
    returnRoadGeometry: {
      type: [[Number]], // Opposite-carriageway return trip road geometry
      default: [],
    },
    returnLegDurations: {
      type: [Number],
      default: [],
    },
    returnLegDistances: {
      type: [Number],
      default: [],
    },
    returnDistanceKm: {
      type: Number,
      default: 0,
    },
    returnEstimatedDurationMinutes: {
      type: Number,
      default: 0,
    },
    uturnCount: {
      type: Number,
      default: 0,
    },
    routingWarnings: {
      type: [String],
      default: [],
    },
    routingStatus: {
      type: String,
      enum: ['ok', 'error'],
      default: 'ok',
    },
    routingError: {
      type: String,
      default: '',
    },
    distanceKm: {
      type: Number,
      default: 0,
    },
    estimatedDurationMinutes: {
      type: Number,
      default: 0,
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

routeSchema.index({ collegeId: 1, code: 1 }, { unique: true, partialFilterExpression: { code: { $type: 'string' } } });

module.exports = mongoose.model('Route', routeSchema);
