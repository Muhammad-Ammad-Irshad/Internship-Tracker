const { validationResult } = require('express-validator');
const notificationService = require('../services/notificationService');

async function getNotifications(req, res) {
  const notifications = await notificationService.getLatestNotifications(req.session.user.id);
  const unreadCount = await notificationService.getUnreadCount(req.session.user.id);
  return res.json({ notifications, unreadCount });
}

async function markAllAsRead(req, res) {
  const updatedCount = await notificationService.markAllAsRead(req.session.user.id);
  return res.json({ updatedCount, unreadCount: 0 });
}

async function markAsRead(req, res) {
  const validation = validationResult(req);
  if (!validation.isEmpty()) {
    return res.status(400).json({
      error: validation.array().map((error) => error.msg).join(' ')
    });
  }
  await notificationService.markAsRead(
    req.session.user.id,
    req.params.notificationId
  );
  return res.json({ success: true });
}

module.exports = { getNotifications, markAllAsRead, markAsRead };
