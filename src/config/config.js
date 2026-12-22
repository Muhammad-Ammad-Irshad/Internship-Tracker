require('dotenv').config({ quiet: true });

const base = {
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  dialect: 'postgres',
  seederStorage: 'sequelize',
  seederStorageTableName: 'SequelizeData'
};

module.exports = {
  development: { ...base, database: process.env.DB_NAME },
  test: {
    ...base,
    database: process.env.DB_NAME_TEST || 'internship_test',
    logging: false
  },
  production: { ...base, database: process.env.DB_NAME, logging: false },
  performance: {
    ...base,
    database: process.env.DB_NAME_PERF || 'internship_perf',
    logging: false
  }
};