const express = require('express');
const router = express.Router();
const stopController = require('../controllers/stopController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/geocode', authenticate, stopController.geocodeLocation);
router.get('/reverse-geocode', authenticate, stopController.reverseGeocode);
router.get('/', authenticate, stopController.getAllStops);

// Admin-only operations
router.post('/', authenticate, authorize('admin', 'superadmin'), stopController.createStop);
router.post('/:id/propose-road-fix', authenticate, authorize('admin', 'superadmin'), stopController.proposeStopRoadFix);
router.post('/:id/approve-road-fix', authenticate, authorize('admin', 'superadmin'), stopController.approveStopRoadFix);
router.put('/:id', authenticate, authorize('admin', 'superadmin'), stopController.updateStop);
router.delete('/:id', authenticate, authorize('admin', 'superadmin'), stopController.deleteStop);

module.exports = router;
