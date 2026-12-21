const express = require('express');
const healthController = require('../controllers/healthController');
const { requireAuth, requireRole } = require('../middleware/auth');
const authRoutes = require('./auth');
const officerRoutes = require('./officer');

const router = express.Router();

router.get('/health', healthController.getHealth);
router.use(authRoutes);
router.use('/officer', requireAuth, requireRole('officer'), officerRoutes);

module.exports = router;
