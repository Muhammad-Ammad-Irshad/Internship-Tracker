const { validationResult } = require('express-validator');
const authService = require('../services/authService');

function showRegister(req, res) {
  res.render('auth/register', { layout: 'layouts/auth', values: {}, errors: [] });
}

async function register(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).render('auth/register', {
      layout: 'layouts/auth',
      values: { name: req.body.name, email: req.body.email, role: req.body.role },
      errors: errors.array()
    });
  }

  try {
    await authService.registerUser(req.body);
    req.flash('success', 'Your account has been created. Please log in.');
    return res.redirect('/login');
  } catch (error) {
    if (error.name === 'DuplicateEmailError' || error.name === 'InvalidRoleError') {
      return res.status(400).render('auth/register', {
        layout: 'layouts/auth',
        values: { name: req.body.name, email: req.body.email, role: req.body.role },
        errors: [{ msg: error.message }]
      });
    }
    return next(error);
  }
}

function showLogin(req, res) {
  res.render('auth/login', { layout: 'layouts/auth', values: {}, errors: [] });
}

async function login(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).render('auth/login', {
      layout: 'layouts/auth',
      values: { email: req.body.email },
      errors: errors.array()
    });
  }

  try {
    const user = await authService.authenticateUser(req.body.email, req.body.password);
    req.session.regenerate((error) => {
      if (error) {
        return next(error);
      }

      req.session.user = { id: user.id, name: user.name, role: user.role };
      req.session.save((saveError) => {
        if (saveError) {
          return next(saveError);
        }
        return res.redirect('/');
      });
    });
  } catch (error) {
    if (error.name === 'AuthenticationError') {
      return res.status(401).render('auth/login', {
        layout: 'layouts/auth',
        values: { email: req.body.email },
        errors: [{ msg: error.message }]
      });
    }
    return next(error);
  }
}

function logout(req, res, next) {
  req.session.destroy((error) => {
    if (error) {
      return next(error);
    }
    res.clearCookie('connect.sid');
    return res.redirect('/login');
  });
}

function redirectByRole(req, res) {
  const user = req.session.user;
  if (!user || !['student', 'employer', 'officer'].includes(user.role)) {
    return res.redirect('/login');
  }
  return res.redirect(`/${user.role}/dashboard`);
}

module.exports = { login, logout, redirectByRole, register, showLogin, showRegister };
