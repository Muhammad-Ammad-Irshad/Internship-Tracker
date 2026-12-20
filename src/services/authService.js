const bcrypt = require('bcrypt');
const { Company, StudentProfile, User, sequelize } = require('../models');

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password.';

/**
 * Register a student or employer and create their role-specific record.
 *
 * @param {{name: string, email: string, password: string, role: string}} userData - Validated registration fields.
 * @returns {Promise<object>} The created user without its password hash.
 * @throws {Error} If the role is not registrable or the email is already in use.
 */
async function registerUser({ name, email, password, role }) {
  if (role !== 'student' && role !== 'employer') {
    const error = new Error('Only student and employer accounts can be registered.');
    error.name = 'InvalidRoleError';
    throw error;
  }

  const transaction = await sequelize.transaction();

  try {
    const existingUser = await User.findOne({ where: { email }, transaction });
    if (existingUser) {
      const error = new Error('An account with this email already exists.');
      error.name = 'DuplicateEmailError';
      throw error;
    }

    const password_hash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email,
      password_hash,
      role
    }, { transaction });

    if (role === 'student') {
      await StudentProfile.create({ user_id: user.id }, { transaction });
    } else {
      await Company.create({
        user_id: user.id,
        name,
        approval_status: 'pending'
      }, { transaction });
    }

    await transaction.commit();
    const result = user.toJSON();
    delete result.password_hash;
    return result;
  } catch (error) {
    await transaction.rollback();
    if (error.name === 'SequelizeUniqueConstraintError') {
      const duplicateError = new Error('An account with this email already exists.');
      duplicateError.name = 'DuplicateEmailError';
      throw duplicateError;
    }
    throw error;
  }
}

/**
 * Authenticate an active user by email and password.
 *
 * @param {string} email - User email address.
 * @param {string} password - Plaintext password to verify.
 * @returns {Promise<object>} The authenticated user without its password hash.
 * @throws {Error} With a generic message when credentials are invalid or the user is inactive.
 */
async function authenticateUser(email, password) {
  const user = await User.findOne({ where: { email } });
  if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
    const error = new Error(INVALID_CREDENTIALS_MESSAGE);
    error.name = 'AuthenticationError';
    throw error;
  }

  const result = user.toJSON();
  delete result.password_hash;
  return result;
}

module.exports = { authenticateUser, registerUser };
