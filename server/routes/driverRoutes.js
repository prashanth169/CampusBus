const express = require('express');
const router = express.Router();
const driverController = require('../controllers/driverController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/me/dashboard', authenticate, driverController.getMyDriverDashboard);
router.get('/', authenticate, authorize('admin', 'superadmin'), driverController.getAllDrivers);
router.get('/:id', authenticate, driverController.getDriverById);
router.post('/', authenticate, authorize('admin', 'superadmin'), driverController.createDriver);
router.put('/:id', authenticate, authorize('admin', 'superadmin'), driverController.updateDriver);
router.delete('/:id', authenticate, authorize('admin', 'superadmin'), driverController.deleteDriver);

module.exports = router;
