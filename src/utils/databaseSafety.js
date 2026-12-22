const SAFE_DATABASE_SUFFIX = /_(?:test|perf)$/i;

/**
 * Print and validate a database name before a data-changing operation.
 *
 * @param {string} databaseName - Configured database name.
 * @param {string} operation - Operation that will use the database.
 * @returns {string} The validated database name.
 * @throws {Error} If the database name does not end in `_test` or `_perf`.
 */
function assertSafeDatabaseName(databaseName, operation) {
  console.log(`Database target for ${operation}: ${databaseName || '(unset)'}`);
  if (typeof databaseName !== 'string' || !SAFE_DATABASE_SUFFIX.test(databaseName)) {
    throw new Error(
      `Refusing ${operation}: database name must end in _test or _perf.`
    );
  }
  return databaseName;
}

/**
 * Verify that a Sequelize connection points to its configured safe database.
 *
 * @param {import('sequelize').Sequelize} sequelize - Database connection to verify.
 * @param {string} operation - Operation that will use the connection.
 * @returns {Promise<string>} The connected database name.
 * @throws {Error} If the target name is unsafe or does not match the live connection.
 */
async function assertSafeDatabaseConnection(sequelize, operation) {
  const expectedDatabase = assertSafeDatabaseName(sequelize.config.database, operation);
  const [rows] = await sequelize.query('SELECT current_database() AS database_name');
  const actualDatabase = rows[0]?.database_name;
  if (actualDatabase !== expectedDatabase) {
    throw new Error(
      `Refusing ${operation}: connected to ${actualDatabase || '(unknown)'}, `
        + `expected ${expectedDatabase}.`
    );
  }
  return actualDatabase;
}

module.exports = {
  assertSafeDatabaseConnection,
  assertSafeDatabaseName
};
