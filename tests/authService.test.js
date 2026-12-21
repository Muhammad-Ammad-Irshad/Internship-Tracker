jest.mock('bcrypt', () => ({
  compare: jest.fn(),
  hash: jest.fn()
}));

jest.mock('../src/models', () => ({
  Company: { create: jest.fn() },
  StudentProfile: { create: jest.fn() },
  User: { create: jest.fn(), findOne: jest.fn() },
  sequelize: { close: jest.fn().mockResolvedValue(), transaction: jest.fn() }
}));

const bcrypt = require('bcrypt');
const { Company, StudentProfile, User, sequelize } = require('../src/models');
const authService = require('../src/services/authService');

afterAll(async () => {
  await sequelize.close();
});

function createTransaction() {
  return { commit: jest.fn(), rollback: jest.fn() };
}

function createUser(data) {
  return {
    ...data,
    id: 7,
    is_active: true,
    toJSON() {
      return { ...this };
    }
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  sequelize.transaction.mockResolvedValue(createTransaction());
  User.findOne.mockResolvedValue(null);
  bcrypt.hash.mockResolvedValue('hashed-password');
});

describe('authService.registerUser', () => {
  test('creates a student profile in the same transaction', async () => {
    const transaction = createTransaction();
    sequelize.transaction.mockResolvedValue(transaction);
    User.create.mockImplementation(async (data) => createUser(data));

    const user = await authService.registerUser({
      name: 'Student',
      email: 'student@example.com',
      password: 'pass1234',
      role: 'student'
    });

    expect(bcrypt.hash).toHaveBeenCalledWith('pass1234', 12);
    expect(User.create).toHaveBeenCalledWith(expect.objectContaining({
      email: 'student@example.com',
      password_hash: 'hashed-password'
    }), { transaction });
    expect(User.create.mock.calls[0][0]).not.toHaveProperty('password');
    expect(StudentProfile.create).toHaveBeenCalledWith({ user_id: 7 }, { transaction });
    expect(user).not.toHaveProperty('password_hash');
    expect(transaction.commit).toHaveBeenCalled();
  });

  test('creates a pending company for an employer', async () => {
    const transaction = createTransaction();
    sequelize.transaction.mockResolvedValue(transaction);
    User.create.mockImplementation(async (data) => createUser(data));

    await authService.registerUser({
      name: 'Employer',
      email: 'employer@example.com',
      password: 'pass1234',
      role: 'employer'
    });

    expect(Company.create).toHaveBeenCalledWith({
      user_id: 7,
      name: 'Employer',
      approval_status: 'pending'
    }, { transaction });
    expect(transaction.commit).toHaveBeenCalled();
  });

  test('rejects duplicate email and rolls back', async () => {
    const transaction = createTransaction();
    sequelize.transaction.mockResolvedValue(transaction);
    User.findOne.mockResolvedValue({ id: 2 });

    await expect(authService.registerUser({
      name: 'Student',
      email: 'existing@example.com',
      password: 'pass1234',
      role: 'student'
    })).rejects.toMatchObject({ name: 'DuplicateEmailError' });

    expect(transaction.rollback).toHaveBeenCalled();
    expect(User.create).not.toHaveBeenCalled();
  });

  test('rejects officer registration', async () => {
    await expect(authService.registerUser({
      name: 'Officer',
      email: 'officer@example.com',
      password: 'pass1234',
      role: 'officer'
    })).rejects.toMatchObject({ name: 'InvalidRoleError' });
    expect(sequelize.transaction).not.toHaveBeenCalled();
  });
});

describe('authService.authenticateUser', () => {
  test('rejects a wrong password with a generic message', async () => {
    User.findOne.mockResolvedValue(createUser({ password_hash: 'stored-hash' }));
    bcrypt.compare.mockResolvedValue(false);

    await expect(authService.authenticateUser('person@example.com', 'wrong123'))
      .rejects.toMatchObject({ name: 'AuthenticationError', message: 'Invalid email or password.' });
  });

  test('rejects an unknown email with the same generic message', async () => {
    User.findOne.mockResolvedValue(null);

    await expect(authService.authenticateUser('missing@example.com', 'password123'))
      .rejects.toMatchObject({ name: 'AuthenticationError', message: 'Invalid email or password.' });
  });

  test('rejects an inactive user without checking their password', async () => {
    User.findOne.mockResolvedValue({ ...createUser({ password_hash: 'stored-hash' }), is_active: false });

    await expect(authService.authenticateUser('person@example.com', 'password123'))
      .rejects.toMatchObject({ name: 'AuthenticationError', message: 'Invalid email or password.' });
    expect(bcrypt.compare).not.toHaveBeenCalled();
  });
});
