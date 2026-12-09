const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/', authenticate, notificationController.getNotifications);
router.put('/:id/read', authenticate, notificationController.markAsRead);
router.put('/read-all', authenticate, notificationController.markAllAsRead);

// Admin-only broadcast
router.post('/broadcast', authenticate, authorize('admin', 'superadmin'), notificationController.broadcastAnnouncement);

module.exports = router;
