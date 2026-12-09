const express = require('express');
const router = express.Router();
const busController = require('../controllers/busController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/', authenticate, busController.getAllBuses);
router.get('/:id', authenticate, busController.getBusById);
router.get('/:id/location', authenticate, busController.getBusLiveLocation);

// Admin-only operations
router.post('/', authenticate, authorize('admin', 'superadmin'), busController.createBus);
router.put('/:id', authenticate, authorize('admin', 'superadmin'), busController.updateBus);
router.delete('/:id', authenticate, authorize('admin', 'superadmin'), busController.deleteBus);

module.exports = router;
