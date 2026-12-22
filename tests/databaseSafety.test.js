const originalDatabaseName = process.env.DB_NAME;
const originalTestDatabaseName = process.env.DB_NAME_TEST;
const originalEnvironment = process.env.NODE_ENV;

afterAll(() => {
  if (originalDatabaseName === undefined) {
    delete process.env.DB_NAME;
  } else {
    process.env.DB_NAME = originalDatabaseName;
  }
  if (originalTestDatabaseName === undefined) {
    delete process.env.DB_NAME_TEST;
  } else {
    process.env.DB_NAME_TEST = originalTestDatabaseName;
  }
  if (originalEnvironment === undefined) {
    delete process.env.NODE_ENV;
  } else {
    process.env.NODE_ENV = originalEnvironment;
  }
});

test('NODE_ENV=test selects DB_NAME_TEST instead of DB_NAME', async () => {
  process.env.NODE_ENV = 'test';
  process.env.DB_NAME = 'internship_development';
  process.env.DB_NAME_TEST = 'explicit_test';

  let sequelize;
  jest.isolateModules(() => {
    sequelize = require('../src/config/db');
  });

  try {
    expect(sequelize.config.database).toBe('explicit_test');
  } finally {
    await sequelize.close();
  }
});

test.each(['internship_development', 'internship', '', undefined])(
  'refuses unsafe database names: %s',
  (databaseName) => {
    const { assertSafeDatabaseName } = require('../src/utils/databaseSafety');
    expect(() => assertSafeDatabaseName(databaseName, 'test cleanup'))
      .toThrow('database name must end in _test or _perf');
  }
);

test.each(['internship_test', 'internship_perf'])(
  'allows isolated database names ending in %s',
  (databaseName) => {
    const { assertSafeDatabaseName } = require('../src/utils/databaseSafety');
    expect(assertSafeDatabaseName(databaseName, 'test cleanup')).toBe(databaseName);
  }
);
