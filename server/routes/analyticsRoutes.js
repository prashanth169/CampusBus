const express = require('express');
const router = express.Router();
const analyticsController = require('../controllers/analyticsController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/dashboard', authenticate, authorize('admin', 'superadmin'), analyticsController.getAdminStats);
router.get('/system-health', authenticate, analyticsController.getSystemHealth);

module.exports = router;
