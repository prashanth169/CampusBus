const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/vapid-public-key', notificationController.getVapidPublicKey);
router.get('/push/status', authenticate, notificationController.getPushStatus);
router.post('/push/subscribe', authenticate, notificationController.subscribePush);
router.put('/push/preferences', authenticate, notificationController.updatePushPreferences);
router.post('/push/unsubscribe', authenticate, notificationController.unsubscribePush);

router.get('/', authenticate, notificationController.getNotifications);
router.put('/:id/read', authenticate, notificationController.markAsRead);
router.put('/read-all', authenticate, notificationController.markAllAsRead);

// Admin-only broadcast
router.post('/broadcast', authenticate, authorize('admin', 'superadmin'), notificationController.broadcastAnnouncement);

module.exports = router;
