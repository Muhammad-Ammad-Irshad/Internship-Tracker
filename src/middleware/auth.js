const validRoles = new Set(['student', 'employer', 'officer']);

function requireAuth(req, res, next) {
  const user = req.session.user;
  if (!user || !Number.isInteger(user.id) || !validRoles.has(user.role)) {
    return res.redirect('/login');
  }
  return next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user || !roles.includes(req.session.user.role)) {
      return res.status(403).render('errors/403');
    }
    return next();
  };
}

function redirectIfLoggedIn(req, res, next) {
  const user = req.session.user;
  if (user && Number.isInteger(user.id) && validRoles.has(user.role)) {
    return res.redirect('/');
  }
  return next();
}

module.exports = { redirectIfLoggedIn, requireAuth, requireRole };
