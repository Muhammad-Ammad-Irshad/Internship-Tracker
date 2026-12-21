const express = require('express');
const { param } = require('express-validator');
const notificationController = require('../controllers/notificationController');

const router = express.Router();

router.get('/', notificationController.getNotifications);
router.post('/read-all', notificationController.markAllAsRead);
router.post('/:notificationId/read', [
  param('notificationId')
    .isInt({ min: 1 })
    .withMessage('Notification ID must be a positive integer.')
    .toInt()
], notificationController.markAsRead);

module.exports = router;
