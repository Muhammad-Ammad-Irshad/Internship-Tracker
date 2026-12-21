const { validationResult } = require('express-validator');
const { AppError } = require('../errors/AppError');
const interviewService = require('../services/interviewService');

async function scheduleInterview(req, res, next) {
  const validation = validationResult(req);
  if (!validation.isEmpty()) {
    req.flash('error', validation.array().map((error) => error.msg).join(' '));
    return res.redirect(`/employer/applications/${req.params.applicationId}`);
  }

  try {
    await interviewService.scheduleInterview(
      req.session.user.id,
      Number.parseInt(req.params.applicationId, 10),
      req.body.scheduledAt,
      req.body.locationOrLink,
      req.body.notes || ''
    );
    req.flash('success', 'Interview scheduled.');
    return res.redirect(`/employer/applications/${req.params.applicationId}`);
  } catch (error) {
    if (error instanceof AppError) {
      req.flash('error', error.message);
      return res.redirect(`/employer/applications/${req.params.applicationId}`);
    }
    return next(error);
  }
}

module.exports = { scheduleInterview };
