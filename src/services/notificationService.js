const { Notification, sequelize } = require('../models');
const { NotFoundError, ValidationError } = require('../errors/AppError');

function assertId(id, label) {
  if (!Number.isInteger(id) || id < 1) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

/**
 * Get the latest ten notifications for one authenticated user.
 *
 * @param {number} userId - Authenticated user's ID.
 * @returns {Promise<object[]>} Notifications ordered newest first.
 * @throws {ValidationError} If the user ID is invalid.
 */
async function getLatestNotifications(userId) {
  assertId(userId, 'User ID');
  return Notification.findAll({
    where: { user_id: userId },
    order: [['created_at', 'DESC'], ['id', 'DESC']],
    limit: 10
  });
}

/**
 * Count unread notifications for one authenticated user.
 *
 * @param {number} userId - Authenticated user's ID.
 * @returns {Promise<number>} Number of unread notifications.
 * @throws {ValidationError} If the user ID is invalid.
 */
async function getUnreadCount(userId) {
  assertId(userId, 'User ID');
  return Notification.count({
    where: { user_id: userId, is_read: false }
  });
}

/**
 * Mark all unread notifications as read for one authenticated user.
 *
 * @param {number} userId - Authenticated user's ID.
 * @returns {Promise<number>} Number of rows updated.
 * @throws {ValidationError} If the user ID is invalid.
 */
async function markAllAsRead(userId) {
  assertId(userId, 'User ID');
  return sequelize.transaction(async (transaction) => {
    const [updatedCount] = await Notification.update(
      { is_read: true },
      {
        where: { user_id: userId, is_read: false },
        transaction
      }
    );
    return updatedCount;
  });
}

/**
 * Mark one of the authenticated user's notifications as read.
 *
 * @param {number} userId - Authenticated user's ID.
 * @param {number} notificationId - Notification ID.
 * @returns {Promise<void>} Resolves after the notification is marked read.
 * @throws {ValidationError} If either ID is invalid.
 * @throws {NotFoundError} If the notification is not owned by the user.
 */
async function markAsRead(userId, notificationId) {
  assertId(userId, 'User ID');
  assertId(notificationId, 'Notification ID');
  await sequelize.transaction(async (transaction) => {
    const [updatedCount] = await Notification.update(
      { is_read: true },
      {
        where: { id: notificationId, user_id: userId, is_read: false },
        transaction
      }
    );
    if (!updatedCount) {
      const notification = await Notification.findOne({
        where: { id: notificationId, user_id: userId },
        transaction
      });
      if (!notification) {
        throw new NotFoundError('Notification not found.');
      }
    }
  });
}

module.exports = {
  getLatestNotifications,
  getUnreadCount,
  markAllAsRead,
  markAsRead
};
