require('dotenv').config({ quiet: true });

const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const flash = require('connect-flash');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const routes = require('./routes');
const createSessionMiddleware = require('./config/session');
const notificationService = require('./services/notificationService');
const { sequelize } = require('./models');
const { closeSessionPool } = createSessionMiddleware;
const { AppError } = require('./errors/AppError');

function createApp(options = {}) {
  const app = express();
  const sessionMiddleware = options.sessionMiddleware
    || createSessionMiddleware(options.sessionStore);

  app.set('views', path.join(__dirname, 'views'));
  app.set('view engine', 'ejs');
  app.set('layout', 'layouts/main');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'", 'https://unpkg.com', 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        connectSrc: ["'self'", 'ws:', 'wss:']
      }
    }
  }));
  app.use(morgan('dev'));
  app.use(sessionMiddleware);
  app.use(flash());
  app.use(expressLayouts);
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use(express.static(path.join(__dirname, 'public')));
  app.use(async (req, res, next) => {
    const user = req.session.user;
    res.locals.user = user
      ? { id: user.id, name: user.name, role: user.role }
      : null;
    const userId = user && Number.isInteger(user.id) && user.id > 0
      ? user.id
      : null;
    res.locals.unreadNotificationCount = userId
      ? await notificationService.getUnreadCount(userId)
      : 0;
    res.locals.flash = {
      success: req.flash('success'),
      error: req.flash('error')
    };
    res.locals.currentPath = req.path;
    next();
  });
  app.use(routes);

  app.use((req, res) => {
    res.status(404).render('errors/404');
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }
    console.error(error);
    const statusCode = error instanceof AppError ? error.statusCode : 500;
    const message = error instanceof AppError
      ? error.message
      : 'An unexpected error occurred. Please try again later.';
    return res.status(statusCode).render('errors/500', { errorMessage: message });
  });

  app.sessionMiddleware = sessionMiddleware;
  return app;
}

const app = createApp();
app.createApp = createApp;
let closePromise;
app.close = function closeAppResources() {
  if (!closePromise) {
    closePromise = Promise.all([
      sequelize.close(),
      closeSessionPool()
    ]);
  }
  return closePromise;
};

module.exports = app;
