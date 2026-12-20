const express = require('express');
const healthController = require('../controllers/healthController');
const authRoutes = require('./auth');

const router = express.Router();

router.get('/health', healthController.getHealth);
router.use(authRoutes);

module.exports = router;
