const session = require('express-session');
const connectPgSimple = require('connect-pg-simple');
const { Pool } = require('pg');
const configs = require('./config');

const environment = process.env.NODE_ENV || 'development';
const databaseConfig = configs[environment];
const secureCookieSetting = process.env.SESSION_COOKIE_SECURE;
if (secureCookieSetting !== undefined
  && !['true', 'false'].includes(secureCookieSetting)) {
  throw new Error('SESSION_COOKIE_SECURE must be either true or false.');
}
const secureCookie = secureCookieSetting === undefined
  ? environment === 'production'
  : secureCookieSetting === 'true';
const PgSessionStore = connectPgSimple(session);
const pool = new Pool({
  user: databaseConfig.username,
  password: databaseConfig.password,
  host: databaseConfig.host,
  port: databaseConfig.port,
  database: databaseConfig.database
});
let poolClosePromise;

function createSessionMiddleware(store) {
  if (!process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET must be configured.');
  }

  return session({
    store: store || new PgSessionStore({
      pool,
      createTableIfMissing: true
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookie,
      maxAge: 24 * 60 * 60 * 1000
    }
  });
}

function closeSessionPool() {
  if (!poolClosePromise) {
    poolClosePromise = pool.end();
  }
  return poolClosePromise;
}

module.exports = createSessionMiddleware;
module.exports.closeSessionPool = closeSessionPool;
