const mongoose = require('mongoose');

/**
 * Relational Route-Stop mapping preserving ordered stops across shared Stop documents
 */
const routeStopSchema = new mongoose.Schema(
  {
    route: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Route',
      required: true,
      index: true,
    },
    stop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Stop',
      required: true,
      index: true,
    },
    collegeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'College',
      default: null,
      index: true,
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
  {
    timestamps: true,
  }
);

routeStopSchema.index({ route: 1, order: 1 }, { unique: true });

module.exports = mongoose.model('RouteStop', routeStopSchema);
