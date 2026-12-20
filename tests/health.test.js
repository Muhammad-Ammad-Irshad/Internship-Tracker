const request = require('supertest');
const app = require('../src/app');
const healthService = require('../src/services/healthService');

afterAll(async () => {
  await app.close();
});

describe('health service', () => {
  test('returns an ok status', async () => {
    await expect(healthService.getHealthStatus()).resolves.toEqual({ status: 'ok' });
  });
});

describe('GET /health', () => {
  test('returns the application health status', async () => {
    await request(app)
      .get('/health')
      .expect('Content-Type', /json/)
      .expect(200, { status: 'ok' });
  });
});
