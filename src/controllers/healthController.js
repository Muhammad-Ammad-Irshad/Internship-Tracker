const healthService = require('../services/healthService');

async function getHealth(req, res, next) {
  try {
    const status = await healthService.getHealthStatus();
    res.json(status);
  } catch (error) {
    next(error);
  }
}

module.exports = { getHealth };
