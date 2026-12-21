jest.mock('../src/services/authService', () => ({
  authenticateUser: jest.fn(),
  registerUser: jest.fn()
}));

const session = require('express-session');
const request = require('supertest');
const app = require('../src/app');
const authService = require('../src/services/authService');
const { ValidationError } = require('../src/errors/AppError');

afterAll(async () => {
  await app.close();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('authentication routes', () => {
  let testApp;

  beforeEach(() => {
    jest.clearAllMocks();
    testApp = app.createApp({ sessionStore: new session.MemoryStore() });
  });

  test('redirects to login when the root page is requested while logged out', async () => {
    await request(testApp).get('/').expect(302).expect('Location', '/login');
  });

  test('renders the split authentication layout for the login form', async () => {
    await request(testApp)
      .get('/login')
      .expect(200)
      .expect(/auth-brand-panel/)
      .expect(/Sign in to your account/);
  });

  test('renders registration fields with password guidance and visibility control', async () => {
    await request(testApp)
      .get('/register')
      .expect(200)
      .expect(/I am registering as/)
      .expect(/At least 8 characters, including a letter and a number/)
      .expect(/data-password-toggle/);
  });

  test('renders the role-aware student dashboard shell and statistic cards', async () => {
    authService.authenticateUser.mockResolvedValue({
      id: 12,
      name: 'Test Student',
      role: 'student'
    });

    const agent = request.agent(testApp);
    await agent
      .post('/login')
      .type('form')
      .send({ email: 'student@example.com', password: 'valid123' })
      .expect(302);
    await agent
      .get('/student/dashboard')
      .expect(200)
      .expect(/Browse Internships/)
      .expect(/Applications submitted/)
      .expect(/data-sidebar-toggle/);
  });

  test('returns 403 when a student visits the officer dashboard', async () => {
    authService.authenticateUser.mockResolvedValue({
      id: 12,
      name: 'Test Student',
      role: 'student'
    });

    const agent = request.agent(testApp);
    await agent
      .post('/login')
      .type('form')
      .send({ email: 'student@example.com', password: 'valid123' })
      .expect(302)
      .expect('Location', '/');
    for (const path of [
      '/officer/dashboard',
      '/officer/approvals',
      '/officer/users',
      '/officer/reports',
      '/officer/reports/data'
    ]) {
      await agent.get(path).expect(403).expect(/Access denied/);
    }
  });

  test('uses the status and message from an AppError', async () => {
    authService.authenticateUser.mockRejectedValue(
      new ValidationError('Invalid account details.')
    );
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await request(testApp)
      .post('/login')
      .type('form')
      .send({ email: 'student@example.com', password: 'valid123' })
      .expect(400)
      .expect(/Invalid account details\./);
  });
});
