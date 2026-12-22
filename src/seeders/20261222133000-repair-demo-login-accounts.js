'use strict';

const bcrypt = require('bcrypt');
const { StudentProfile, User, sequelize } = require('../models');
const { assertSafeDatabaseConnection } = require('../utils/databaseSafety');

const accounts = [
  {
    name: 'University Officer',
    email: 'officer@university.edu',
    password: 'Officer@123',
    role: 'officer'
  },
  {
    name: 'Maddy Student',
    email: 'maddy@student.university.edu',
    password: 'maddy123',
    role: 'student',
    profile: {
      program: 'Computer Science',
      semester: 6,
      cgpa: 3.5,
      skills: ['JavaScript', 'Node.js', 'PostgreSQL']
    }
  }
];

async function ensureAccount(account, passwordHash, transaction) {
  const user = await User.findOne({
    where: { email: account.email },
    transaction,
    lock: transaction.LOCK.UPDATE
  });
  if (user) {
    await user.update({
      name: account.name,
      password_hash: passwordHash,
      role: account.role,
      is_active: true
    }, { transaction });
    return user;
  }
  return User.create({
    name: account.name,
    email: account.email,
    password_hash: passwordHash,
    role: account.role,
    is_active: true
  }, { transaction });
}

module.exports = {
  async up(queryInterface) {
    const queryDatabase = await assertSafeDatabaseConnection(
      queryInterface.sequelize,
      'demo login repair seeder'
    );
    const modelDatabase = await assertSafeDatabaseConnection(
      sequelize,
      'demo login repair seeder models'
    );
    if (modelDatabase !== queryDatabase) {
      throw new Error(
        'Refusing demo login repair: model and seeder database connections do not match.'
      );
    }
    const transaction = await queryInterface.sequelize.transaction();
    try {
      for (const account of accounts) {
        const passwordHash = await bcrypt.hash(account.password, 12);
        const user = await ensureAccount(account, passwordHash, transaction);
        if (account.profile) {
          const profile = await StudentProfile.findOne({
            where: { user_id: user.id },
            transaction
          });
          if (!profile) {
            await StudentProfile.create({
              user_id: user.id,
              ...account.profile
            }, { transaction });
          }
        }
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const queryDatabase = await assertSafeDatabaseConnection(
      queryInterface.sequelize,
      'demo login repair seeder rollback'
    );
    const modelDatabase = await assertSafeDatabaseConnection(
      sequelize,
      'demo login repair seeder rollback models'
    );
    if (modelDatabase !== queryDatabase) {
      throw new Error(
        'Refusing demo login repair rollback: database connections do not match.'
      );
    }
    throw new Error(
      'Demo login repair cannot be rolled back safely because it resets account passwords.'
    );
  }
};
