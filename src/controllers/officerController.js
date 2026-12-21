const { validationResult } = require('express-validator');
const { AppError } = require('../errors/AppError');
const officerService = require('../services/officerService');
const dashboardService = require('../services/dashboardService');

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
  const dashboardData = await dashboardService.getOfficerDashboardData();
  const chartDataJson = JSON.stringify(dashboardData).replace(/</g, '\\u003c');
  return res.render('officer/dashboard', { dashboardData, chartDataJson });
}

async function showApprovals(req, res) {
  if (redirectIfInvalid(req, res, '/officer/approvals')) {
    return;
  }
  const approvals = await officerService.getPendingApprovals();
  return res.render('officer/approvals', {
    ...approvals,
    activeTab: req.query.tab || 'companies'
  });
}

async function showInternshipDetails(req, res) {
  if (redirectIfInvalid(req, res, '/officer/approvals?tab=internships')) {
    return;
  }
  const internship = await officerService.getInternshipDetails(
    Number.parseInt(req.params.internshipId, 10)
  );
  return res.render('officer/internship-detail', { internship });
}

async function showUsers(req, res) {
  if (redirectIfInvalid(req, res, '/officer/users')) {
    return;
  }
  const filters = {
    search: req.query.search || '',
    role: req.query.role || '',
    page: req.query.page ? Number.parseInt(req.query.page, 10) : 1
  };
  const userResults = await officerService.getUsers(filters);
  return res.render('officer/users', { ...userResults, filters });
}

async function showReports(req, res) {
  const reportData = await dashboardService.getOfficerReportData();
  const reportDataJson = JSON.stringify(reportData).replace(/</g, '\\u003c');
  return res.render('officer/reports', { reportData, reportDataJson });
}

async function getReportsData(req, res) {
  const reportData = await dashboardService.getOfficerReportData();
  return res.json(reportData);
}

function approveCompany(req, res, next) {
  if (redirectIfInvalid(req, res, '/officer/approvals')) {
    return undefined;
  }
  const companyId = Number.parseInt(req.params.companyId, 10);
  return performMutation(
    req,
    res,
    next,
    () => officerService.approveCompany(companyId),
    'Company approved.',
    '/officer/approvals'
  );
}

function rejectCompany(req, res, next) {
  if (redirectIfInvalid(req, res, '/officer/approvals')) {
    return undefined;
  }
  const companyId = Number.parseInt(req.params.companyId, 10);
  return performMutation(
    req,
    res,
    next,
    () => officerService.rejectCompany(companyId, req.body.reason),
    'Company rejected.',
    '/officer/approvals'
  );
}

function approveInternship(req, res, next) {
  if (redirectIfInvalid(req, res, '/officer/approvals?tab=internships')) {
    return undefined;
  }
  const internshipId = Number.parseInt(req.params.internshipId, 10);
  return performMutation(
    req,
    res,
    next,
    () => officerService.approveInternship(internshipId),
    'Internship posting approved.',
    '/officer/approvals?tab=internships'
  );
}

function rejectInternship(req, res, next) {
  if (redirectIfInvalid(req, res, '/officer/approvals?tab=internships')) {
    return undefined;
  }
  const internshipId = Number.parseInt(req.params.internshipId, 10);
  return performMutation(
    req,
    res,
    next,
    () => officerService.rejectInternship(internshipId, req.body.reason),
    'Internship posting rejected.',
    '/officer/approvals?tab=internships'
  );
}

function updateUserStatus(req, res, next) {
  if (redirectIfInvalid(req, res, '/officer/users')) {
    return undefined;
  }
  const userId = Number.parseInt(req.params.userId, 10);
  return performMutation(
    req,
    res,
    next,
    () => officerService.setUserActiveStatus(
      userId,
      req.session.user.id,
      req.body.isActive
    ),
    req.body.isActive ? 'User account activated.' : 'User account deactivated.',
    '/officer/users'
  );
}

module.exports = {
  approveCompany,
  approveInternship,
  getReportsData,
  rejectCompany,
  rejectInternship,
  showApprovals,
  showDashboard,
  showInternshipDetails,
  showReports,
  showUsers,
  updateUserStatus
};
