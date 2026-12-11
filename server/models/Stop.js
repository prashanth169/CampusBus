const mongoose = require('mongoose');

const stopSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Stop name is required'],
      trim: true,
      index: true,
    },
    area: {
      type: String,
      trim: true,
      default: 'Hyderabad',
      index: true,
    },
    city: {
      type: String,
      trim: true,
      default: 'Hyderabad, Telangana',
    },
    latitude: {
      type: Number,
      required: [true, 'Latitude is required'],
      min: -90,
      max: 90,
    },
    longitude: {
      type: Number,
      required: [true, 'Longitude is required'],
      min: -180,
      max: 180,
    },
    originalCoordinates: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
    },
    onwardCoordinates: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      bearing: { type: Number, default: null },
      snapped: { type: Boolean, default: false },
      roadSegmentId: { type: String, default: '' },
      roadName: { type: String, default: '' },
      distanceFromOriginalM: { type: Number, default: 0 },
      status: { type: String, enum: ['verified', 'snapped', 'needs_review'], default: 'verified' },
    },
    returnCoordinates: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      bearing: { type: Number, default: null },
      snapped: { type: Boolean, default: false },
      roadSegmentId: { type: String, default: '' },
      roadName: { type: String, default: '' },
      distanceFromOriginalM: { type: Number, default: 0 },
      status: { type: String, enum: ['verified', 'snapped', 'needs_review'], default: 'needs_review' },
    },
    bearing: {
      type: Number,
      min: 0,
      max: 360,
      default: null,
    },
    needsManualReview: {
      type: Boolean,
      default: false,
    },
    reviewReason: {
      type: String,
      trim: true,
      default: '',
    },
    proposedCorrection: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      roadName: { type: String, trim: true, default: '' },
      placeId: { type: String, trim: true, default: '' },
      provider: { type: String, trim: true, default: '' },
      distanceFromOriginalM: { type: Number, default: null },
      proposedAt: { type: Date, default: null },
      status: { type: String, enum: ['none', 'pending_review', 'approved', 'rejected'], default: 'none' },
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    landmark: {
      type: String,
      trim: true,
      default: '',
    },
    createdByCollege: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'College',
      default: null,
      index: true,
    },
    createdByUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isShared: {
      type: Boolean,
      default: true,
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: ['verified', 'needs_manual_verification'],
      default: 'needs_manual_verification',
    },
    verificationNote: {
      type: String,
      trim: true,
      default: '',
    },
    order: {
      type: Number,
      default: 0,
    },
    studentsCount: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Stop', stopSchema);
