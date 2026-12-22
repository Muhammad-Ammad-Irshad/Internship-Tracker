jest.mock('express-session', () => {
  const session = jest.fn((options) => options);
  session.Store = class Store {};
  return session;
});

jest.mock('connect-pg-simple', () => () => class PgSessionStore {});

const originalEnvironment = process.env.NODE_ENV;
const originalSecureSetting = process.env.SESSION_COOKIE_SECURE;
const originalSecret = process.env.SESSION_SECRET;

function getCookieSecure(environment, secureSetting) {
  process.env.NODE_ENV = environment;
  process.env.SESSION_SECRET = 'test-session-secret';
  if (secureSetting === undefined) {
    delete process.env.SESSION_COOKIE_SECURE;
  } else {
    process.env.SESSION_COOKIE_SECURE = secureSetting;
  }

  let middlewareOptions;
  jest.isolateModules(() => {
    const createSessionMiddleware = require('../src/config/session');
    middlewareOptions = createSessionMiddleware({});
  });
  return middlewareOptions.cookie.secure;
}

afterAll(() => {
  if (originalEnvironment === undefined) {
    delete process.env.NODE_ENV;
  } else {
    process.env.NODE_ENV = originalEnvironment;
  }
  if (originalSecureSetting === undefined) {
    delete process.env.SESSION_COOKIE_SECURE;
  } else {
    process.env.SESSION_COOKIE_SECURE = originalSecureSetting;
  }
  if (originalSecret === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalSecret;
  }
});

test('secure cookies default on in production and can be disabled for local HTTP', () => {
  expect(getCookieSecure('production', undefined)).toBe(true);
  expect(getCookieSecure('production', 'false')).toBe(false);
  expect(getCookieSecure('development', undefined)).toBe(false);
});

test('rejects invalid SESSION_COOKIE_SECURE values', () => {
  expect(() => getCookieSecure('production', 'yes'))
    .toThrow('SESSION_COOKIE_SECURE must be either true or false.');
});
