const employerService = require('../services/employerService');

function ensureOwnsInternship(paramName = 'internshipId') {
  return async (req, res, next) => {
    try {
      const internshipId = Number.parseInt(req.params[paramName], 10);
      req.internship = await employerService.getOwnedInternship(
        req.session.user.id,
        internshipId
      );
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = ensureOwnsInternship;
