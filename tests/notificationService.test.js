jest.mock('../src/models', () => ({
  Notification: {
    count: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn()
  },
  sequelize: {
    transaction: jest.fn(async (callback) => callback({ id: 'transaction' }))
  }
}));

const { Notification } = require('../src/models');
const { NotFoundError, ValidationError } = require('../src/errors/AppError');
const notificationService = require('../src/services/notificationService');

describe('notificationService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('gets the latest notifications for the requested user', async () => {
    Notification.findAll.mockResolvedValue([]);

    await expect(notificationService.getLatestNotifications(12)).resolves.toEqual([]);

    expect(Notification.findAll).toHaveBeenCalledWith({
      where: { user_id: 12 },
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: 10
    });
  });

  test('counts only unread notifications belonging to the requested user', async () => {
    Notification.count.mockResolvedValue(3);

    await expect(notificationService.getUnreadCount(12)).resolves.toBe(3);

    expect(Notification.count).toHaveBeenCalledWith({
      where: { user_id: 12, is_read: false }
    });
  });

  test('marks all unread notifications as read inside a transaction', async () => {
    Notification.update.mockResolvedValue([2]);

    await expect(notificationService.markAllAsRead(12)).resolves.toBe(2);

    expect(Notification.update).toHaveBeenCalledWith(
      { is_read: true },
      {
        where: { user_id: 12, is_read: false },
        transaction: { id: 'transaction' }
      }
    );
  });

  test('marks an owned notification as read and does not expose another user\'s notification', async () => {
    Notification.update.mockResolvedValueOnce([1]).mockResolvedValueOnce([0]);
    Notification.findOne.mockResolvedValue(null);

    await expect(notificationService.markAsRead(12, 4)).resolves.toBeUndefined();
    await expect(notificationService.markAsRead(12, 5)).rejects.toBeInstanceOf(NotFoundError);

    expect(Notification.update).toHaveBeenNthCalledWith(
      2,
      { is_read: true },
      {
        where: { id: 5, user_id: 12, is_read: false },
        transaction: { id: 'transaction' }
      }
    );
    expect(Notification.findOne).toHaveBeenCalledWith({
      where: { id: 5, user_id: 12 },
      transaction: { id: 'transaction' }
    });
  });

  test('rejects invalid IDs before querying notifications', async () => {
    await expect(notificationService.getLatestNotifications(0))
      .rejects.toBeInstanceOf(ValidationError);
    await expect(notificationService.markAsRead(12, '4'))
      .rejects.toBeInstanceOf(ValidationError);

    expect(Notification.findAll).not.toHaveBeenCalled();
    expect(Notification.update).not.toHaveBeenCalled();
  });
});
