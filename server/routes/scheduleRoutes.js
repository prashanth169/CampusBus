const express = require('express');
const router = express.Router();
const scheduleController = require('../controllers/scheduleController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/', authenticate, scheduleController.getSchedules);
router.get('/daily', authenticate, scheduleController.getDailyScheduleForView);
router.post('/', authenticate, authorize('admin', 'superadmin'), scheduleController.createSchedule);
router.put('/:id', authenticate, authorize('admin', 'superadmin'), scheduleController.updateSchedule);
router.delete('/:id', authenticate, authorize('admin', 'superadmin'), scheduleController.deleteSchedule);

module.exports = router;
