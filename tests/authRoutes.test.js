jest.mock('../src/services/authService', () => ({
  authenticateUser: jest.fn(),
  registerUser: jest.fn()
}));

jest.mock('../src/services/dashboardService', () => ({
  getStudentDashboardData: jest.fn()
}));

const session = require('express-session');
const request = require('supertest');
const app = require('../src/app');
const authService = require('../src/services/authService');
const dashboardService = require('../src/services/dashboardService');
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
    dashboardService.getStudentDashboardData.mockResolvedValue({
      totalApplications: 0,
      activeApplications: 0,
      shortlisted: 0,
      interviews: 0,
      selected: 0,
      applicationsByStatus: { labels: ['Submitted'], values: [0] },
      upcomingInterviews: [],
      closingSoon: []
    });
  });

  test('redirects to login when the root page is requested while logged out', async () => {
    await request(testApp).get('/').expect(302).expect('Location', '/login');
  });

  test('redirects unauthenticated requests to role-protected dashboards to login', async () => {
    for (const path of [
      '/student/dashboard',
      '/employer/dashboard',
      '/officer/dashboard'
    ]) {
      await request(testApp).get(path).expect(302).expect('Location', '/login');
    }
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

  test('returns 403 when a student visits employer or officer routes', async () => {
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
      '/employer/dashboard',
      '/employer/postings',
      '/officer/dashboard',
      '/officer/approvals',
      '/officer/users',
      '/officer/reports',
      '/officer/reports/data'
    ]) {
      await agent.get(path).expect(403).expect(/Access denied/);
    }
  });

  test('does not expose unexpected error details or stack traces to clients', async () => {
    authService.authenticateUser.mockResolvedValue({
      id: 12,
      name: 'Test Student',
      role: 'student'
    });
    dashboardService.getStudentDashboardData.mockRejectedValue(
      new Error('internal dashboard failure sentinel')
    );
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const agent = request.agent(testApp);

    await agent
      .post('/login')
      .type('form')
      .send({ email: 'student@example.com', password: 'valid123' })
      .expect(302);
    const response = await agent.get('/student/dashboard').expect(500);

    expect(response.text).toMatch(/unexpected error occurred/i);
    expect(response.text).not.toContain('internal dashboard failure sentinel');
    expect(response.text).not.toMatch(/at .*\.js:\d+:\d+/);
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
