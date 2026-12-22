const path = require('path');
const { validationResult } = require('express-validator');
const { AppError } = require('../errors/AppError');
const studentService = require('../services/studentService');
const dashboardService = require('../services/dashboardService');
const internshipService = require('../services/internshipService');
const { removeUploadedFile } = require('../middleware/cvUpload');

function redirectIfInvalid(req, res, destination) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return false;
  }
  req.flash('error', result.array().map((error) => error.msg).join(' '));
  res.redirect(destination);
  return true;
}

async function performMutation(req, res, next, operation, successMessage, destination) {
  try {
    await operation();
    req.flash('success', successMessage);
    return res.redirect(destination);
  } catch (error) {
    if (error instanceof AppError) {
      req.flash('error', error.message);
      return res.redirect(destination);
    }
    return next(error);
  }
}

async function showDashboard(req, res) {
  const dashboardData = await dashboardService.getStudentDashboardData(req.session.user.id);
  const chartDataJson = JSON.stringify(dashboardData.applicationsByStatus).replace(/</g, '\\u003c');
  return res.render('student/dashboard', { dashboardData, chartDataJson });
}

async function showProfile(req, res) {
  const profileData = await studentService.getProfile(req.session.user.id);
  return res.render('student/profile', profileData);
}

async function updateProfile(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    try {
      await removeUploadedFile(req.file);
    } catch (error) {
      return next(error);
    }
    req.flash('error', result.array().map((error) => error.msg).join(' '));
    return res.redirect('/student/profile');
  }

  return performMutation(
    req,
    res,
    next,
    () => studentService.updateProfile(req.session.user.id, req.body, req.file),
    'Profile updated successfully.',
    '/student/profile'
  );
}

async function downloadCv(req, res) {
  if (redirectIfInvalid(req, res, '/student/profile')) {
    return undefined;
  }
  const { filePath, downloadName } = await studentService.getCvDownload(req.session.user.id);
  return res.download(filePath, path.basename(downloadName));
}

async function showInternships(req, res) {
  if (redirectIfInvalid(req, res, '/student/internships')) {
    return undefined;
  }
  const results = await internshipService.searchInternships(req.query);
  return res.render('student/internships', { results });
}

async function searchInternships(req, res) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    return res.status(400).json({
      error: result.array().map((error) => error.msg).join(' ')
    });
  }
  const results = await internshipService.searchInternships(req.query);
  return res.json({
    internships: results.internships.map((internship) => internship.get({ plain: true })),
    filters: results.filters,
    locations: results.locations,
    skills: results.skills,
    total: results.total,
    page: results.page,
    pageSize: results.pageSize,
    totalPages: results.totalPages,
    hasPrevious: results.hasPrevious,
    hasNext: results.hasNext
  });
}

async function showInternshipDetails(req, res) {
  if (redirectIfInvalid(req, res, '/student/internships')) {
    return undefined;
  }
  const details = await internshipService.getInternshipDetails(
    req.session.user.id,
    req.params.internshipId
  );
  return res.render('student/internship-detail', details);
}

function apply(req, res, next) {
  const destination = `/student/internships/${req.params.internshipId}`;
  if (redirectIfInvalid(req, res, destination)) {
    return undefined;
  }
  return performMutation(
    req,
    res,
    next,
    () => studentService.submitApplication(
      req.session.user.id,
      req.params.internshipId
    ),
    'Application submitted successfully.',
    '/student/applications'
  );
}

async function showApplications(req, res) {
  if (redirectIfInvalid(req, res, '/student/applications')) {
    return undefined;
  }
  const results = await studentService.getApplications(req.session.user.id, {
    page: req.query.page ? Number(req.query.page) : 1
  });
  return res.render('student/applications', results);
}

async function showApplicationDetails(req, res) {
  if (redirectIfInvalid(req, res, '/student/applications')) {
    return undefined;
  }
  const application = await studentService.getApplicationDetails(
    req.session.user.id,
    req.params.applicationId
  );
  return res.render('student/application-detail', { application });
}

function withdrawApplication(req, res, next) {
  const applicationUrl = `/student/applications/${req.params.applicationId}`;
  if (redirectIfInvalid(req, res, applicationUrl)) {
    return undefined;
  }
  return performMutation(
    req,
    res,
    next,
    () => studentService.withdrawApplication(
      req.session.user.id,
      req.params.applicationId
    ),
    'Application withdrawn.',
    '/student/applications'
  );
}

module.exports = {
  apply,
  downloadCv,
  searchInternships,
  showApplicationDetails,
  showApplications,
  showDashboard,
  showInternshipDetails,
  showInternships,
  showProfile,
  updateProfile,
  withdrawApplication
};
