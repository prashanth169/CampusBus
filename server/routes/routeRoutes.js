const express = require('express');
const router = express.Router();
const routeController = require('../controllers/routeController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/', authenticate, routeController.getAllRoutes);
router.get('/:id', authenticate, routeController.getRouteById);

// Admin-only operations
router.post('/preview-road', authenticate, authorize('admin', 'superadmin'), routeController.previewRoadPath);
router.post('/:id/recalculate', authenticate, authorize('admin', 'superadmin'), routeController.recalculateRoadRoute);
router.post('/', authenticate, authorize('admin', 'superadmin'), routeController.createRoute);
router.put('/:id', authenticate, authorize('admin', 'superadmin'), routeController.updateRoute);
router.delete('/:id', authenticate, authorize('admin', 'superadmin'), routeController.deleteRoute);

module.exports = router;
