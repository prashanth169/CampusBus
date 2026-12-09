const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    collegeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'College',
      default: null,
      index: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      index: true,
    },
    bus: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bus',
      required: true,
      index: true,
    },
    trip: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      default: null,
    },
    stop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Stop',
      default: null,
    },
    date: {
      type: String, // YYYY-MM-DD format for easy daily aggregation
      required: true,
      index: true,
    },
    time: {
      type: Date,
      default: Date.now,
    },
    type: {
      type: String,
      enum: ['boarding', 'arrival'],
      default: 'boarding',
    },
    status: {
      type: String,
      enum: ['present', 'absent', 'late'],
      default: 'present',
    },
    markedBy: {
      type: String,
      enum: ['driver', 'admin', 'qr_code', 'manual'],
      default: 'driver',
    },
  },
  {
    timestamps: true,
  }
);

attendanceSchema.index({ student: 1, date: 1, type: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', attendanceSchema);
