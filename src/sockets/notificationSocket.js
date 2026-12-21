const validRoles = new Set(['student', 'employer', 'officer']);
let ioInstance;

/**
 * Register session authentication and private notification rooms.
 *
 * @param {import('socket.io').Server} io - Socket.IO server configured with the Express session middleware.
 * @returns {import('socket.io').Server} The initialized Socket.IO server.
 */
function init(io) {
  if (!io || typeof io.use !== 'function' || typeof io.on !== 'function') {
    throw new TypeError('A Socket.IO server instance is required.');
  }
  ioInstance = io;
  io.use((socket, next) => {
    const user = socket.request.session?.user;
    if (!user || !Number.isInteger(user.id) || user.id < 1 || !validRoles.has(user.role)) {
      next(new Error('Authentication required.'));
      return;
    }
    socket.data.userId = user.id;
    next();
  });
  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
  });
  return io;
}

/**
 * Send a notification event to the authenticated user's private room.
 *
 * @param {number} userId - Recipient's user ID.
 * @param {object} payload - Notification event data.
 * @returns {boolean} Whether a live event was emitted by an initialized server.
 * @throws {TypeError} If the recipient or payload is invalid.
 */
function notifyUser(userId, payload) {
  if (!Number.isInteger(userId) || userId < 1) {
    throw new TypeError('Notification recipient ID must be a positive integer.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('Notification payload must be an object.');
  }
  if (!ioInstance) {
    return false;
  }
  ioInstance.to(`user:${userId}`).emit('notification', payload);
  return true;
}

module.exports = { init, notifyUser };
