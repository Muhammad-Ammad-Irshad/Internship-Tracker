/**
 * Get the current application health status.
 *
 * @returns {Promise<{status: string}>} The application health status.
 */
async function getHealthStatus() {
  return { status: 'ok' };
}

module.exports = { getHealthStatus };
