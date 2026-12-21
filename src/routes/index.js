const express = require('express');
const healthController = require('../controllers/healthController');
const { requireAuth, requireRole } = require('../middleware/auth');
const authRoutes = require('./auth');
const employerRoutes = require('./employer');
const officerRoutes = require('./officer');
const studentRoutes = require('./student');

const router = express.Router();

router.get('/health', healthController.getHealth);
router.use(authRoutes);
router.use('/student', requireAuth, requireRole('student'), studentRoutes);
router.use('/employer', requireAuth, requireRole('employer'), employerRoutes);
router.use('/officer', requireAuth, requireRole('officer'), officerRoutes);

module.exports = router;
