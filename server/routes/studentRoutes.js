const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/me/dashboard', authenticate, studentController.getMyStudentDashboard);
router.put('/me/profile', authenticate, authorize('student'), studentController.updateMyProfile);
router.post('/me/travel-eta', authenticate, studentController.getMyTravelEta);
router.get('/', authenticate, authorize('admin', 'superadmin'), studentController.getAllStudents);
router.get('/:id', authenticate, studentController.getStudentById);
router.post('/', authenticate, authorize('admin', 'superadmin'), studentController.createStudent);
router.put('/:id', authenticate, authorize('admin', 'superadmin'), studentController.updateStudent);
router.delete('/:id', authenticate, authorize('admin', 'superadmin'), studentController.deleteStudent);

module.exports = router;
