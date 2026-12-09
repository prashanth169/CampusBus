const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/my', authenticate, attendanceController.getMyAttendance);
router.get('/daily', authenticate, authorize('driver', 'admin', 'superadmin'), attendanceController.getDailyAttendance);
router.post('/', authenticate, authorize('driver', 'admin', 'superadmin'), attendanceController.recordAttendance);

module.exports = router;
