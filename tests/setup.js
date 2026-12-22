process.env.NODE_ENV = 'test';

const configurations = require('../src/config/config');
const { assertSafeDatabaseName } = require('../src/utils/databaseSafety');

assertSafeDatabaseName(configurations.test.database, 'Jest test setup');
