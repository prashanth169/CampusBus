const express = require('express');
const router = express.Router();
const collegeController = require('../controllers/collegeController');
const { authenticate, authorize } = require('../middleware/auth');

router.get('/', collegeController.getColleges);
router.get('/:id', collegeController.getCollegeById);

router.post('/', authenticate, authorize('superadmin'), collegeController.createCollege);
router.put('/:id', authenticate, authorize('admin', 'superadmin'), collegeController.updateCollege);

module.exports = router;
