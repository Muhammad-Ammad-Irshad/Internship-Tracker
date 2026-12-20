const { Sequelize } = require('sequelize');
const configs = require('./config');

const environment = process.env.NODE_ENV || 'development';
const config = configs[environment];

if (!config) {
  throw new Error(`Unsupported NODE_ENV: ${environment}`);
}

const sequelize = new Sequelize(config);

module.exports = sequelize;
