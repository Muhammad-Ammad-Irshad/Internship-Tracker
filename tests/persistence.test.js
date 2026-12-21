const { execFileSync } = require('child_process');
const path = require('path');
const { randomUUID } = require('crypto');
const { User, sequelize } = require('../src/models');

const projectRoot = path.resolve(__dirname, '..');

afterAll(async () => {
  await sequelize.close();
});

test('data created before a process restart is available to the restarted application', async () => {
  if (sequelize.config.database !== 'internship_test') {
    throw new Error('Persistence integration tests require the internship_test database.');
  }
  await sequelize.authenticate();
  const email = `restart-${randomUUID()}@example.test`;
  const user = await User.create({
    name: 'Persistent Test User',
    email,
    password_hash: 'test-password-hash',
    role: 'student'
  });

  try {
    const restartedProcessCheck = `
      const { Sequelize, DataTypes } = require('sequelize');
      const config = require('./src/config/config').test;
      const sequelize = new Sequelize(config);
      const User = require('./src/models/user')(sequelize, DataTypes);
      (async () => {
        try {
          await sequelize.authenticate();
          const user = await User.findOne({
            where: { email: process.env.PERSISTENCE_TEST_EMAIL }
          });
          if (!user) {
            throw new Error('Persisted record was not found after restart.');
          }
          process.stdout.write(JSON.stringify({ name: user.name, role: user.role }));
        } finally {
          await sequelize.close();
        }
      })().catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
      });
    `;
    const output = execFileSync(process.execPath, ['-e', restartedProcessCheck], {
      cwd: projectRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PERSISTENCE_TEST_EMAIL: email
      }
    });

    expect(JSON.parse(output)).toEqual({
      name: user.name,
      role: user.role
    });
  } finally {
    await User.destroy({ where: { id: user.id } });
  }
});
