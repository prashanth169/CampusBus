const express = require('express');
const router = express.Router();
const driverController = require('../controllers/driverController');
const { authenticate, authorize } = require('../middleware/auth');

// Public driver registration / access request
router.post('/register', driverController.registerDriverRequest);
router.post('/register/google', driverController.registerGoogleDriverRequest);

// Driver portal
router.get('/me/dashboard', authenticate, driverController.getMyDriverDashboard);

// Admin driver request approval workflow
router.get('/requests', authenticate, authorize('admin', 'superadmin'), driverController.getDriverRequests);
router.post('/requests/:id/approve', authenticate, authorize('admin', 'superadmin'), driverController.approveDriverRequest);
router.post('/requests/:id/reject', authenticate, authorize('admin', 'superadmin'), driverController.rejectDriverRequest);

// Admin driver registry CRUD
router.get('/', authenticate, authorize('admin', 'superadmin'), driverController.getAllDrivers);
router.get('/:id', authenticate, driverController.getDriverById);
router.post('/', authenticate, authorize('admin', 'superadmin'), driverController.createDriver);
router.put('/:id', authenticate, authorize('admin', 'superadmin'), driverController.updateDriver);
router.delete('/:id', authenticate, authorize('admin', 'superadmin'), driverController.deleteDriver);

module.exports = router;
