const express = require('express');
const router = express.Router();
const tripController = require('../controllers/tripController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/active', authenticate, tripController.getActiveTrips);
router.get('/history', authenticate, tripController.getTripHistory);
router.get('/:id', authenticate, tripController.getTripById);

// Driver / Admin trip controls
router.post('/start', authenticate, authorize('driver', 'admin', 'superadmin'), tripController.startTrip);
router.post('/:id/location', authenticate, authorize('driver', 'admin', 'superadmin'), tripController.updateTripLocation);
router.post('/:id/delay', authenticate, authorize('driver', 'admin', 'superadmin'), tripController.reportDelay);
router.post('/:id/emergency', authenticate, authorize('driver', 'admin', 'superadmin'), tripController.reportEmergency);
router.post('/:id/complete', authenticate, authorize('driver', 'admin', 'superadmin'), tripController.completeTrip);

module.exports = router;
