jest.mock('../src/services/authService', () => ({
  authenticateUser: jest.fn(),
  registerUser: jest.fn()
}));

const session = require('express-session');
const request = require('supertest');
const app = require('../src/app');
const authService = require('../src/services/authService');

afterAll(async () => {
  await app.close();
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
    await agent.get('/officer/dashboard').expect(403).expect(/Access denied/);
  });
});
