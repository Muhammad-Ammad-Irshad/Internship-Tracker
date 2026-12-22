const path = require('path');
const { validationResult } = require('express-validator');
const { AppError } = require('../errors/AppError');
const employerService = require('../services/employerService');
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

function postingFormData(body) {
  return {
    title: body.title,
    description: body.description,
    required_skills: typeof body.requiredSkills === 'string'
      ? body.requiredSkills.split(',').map((skill) => skill.trim()).filter(Boolean)
      : [],
    location: body.location,
    positions: body.positions,
    closes_at: body.closes_at
  };
}

function toDateTimeLocal(value) {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = (part) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function showDashboard(req, res) {
  const dashboardData = await dashboardService.getEmployerDashboardData(req.session.user.id);
  const chartDataJson = JSON.stringify(dashboardData.applicantsPerPosting).replace(/</g, '\\u003c');
  return res.render('employer/dashboard', { dashboardData, chartDataJson });
}

async function showCompany(req, res) {
  const company = await employerService.getCompanyProfile(req.session.user.id);
  return res.render('employer/company', { company });
}

function updateCompany(req, res, next) {
  if (redirectIfInvalid(req, res, '/employer/company')) {
    return undefined;
  }
  const profileData = {
    name: req.body.name,
    description: req.body.description || '',
    website: req.body.website || ''
  };
  return performMutation(
    req,
    res,
    next,
    () => employerService.updateCompanyProfile(req.session.user.id, profileData),
    'Company profile updated.',
    '/employer/company'
  );
}

async function showPostings(req, res) {
  const postings = await employerService.getPostings(req.session.user.id);
  return res.render('employer/postings', { postings });
}

async function showNewPosting(req, res) {
  const company = await employerService.getCompanyProfile(req.session.user.id);
  return res.render('employer/posting-form', {
    posting: null,
    company,
    formAction: '/employer/postings/new',
    requiredSkillsValue: '',
    closesAtValue: ''
  });
}

function createPosting(req, res, next) {
  if (redirectIfInvalid(req, res, '/employer/postings/new')) {
    return undefined;
  }
  return performMutation(
    req,
    res,
    next,
    () => employerService.createPosting(
      req.session.user.id,
      postingFormData(req.body)
    ),
    'Internship posting submitted for approval.',
    '/employer/postings'
  );
}

async function showEditPosting(req, res) {
  const company = await employerService.getCompanyProfile(req.session.user.id);
  return res.render('employer/posting-form', {
    posting: req.internship,
    company,
    formAction: `/employer/postings/${req.internship.id}/edit`,
    requiredSkillsValue: (req.internship.required_skills || []).join(', '),
    closesAtValue: toDateTimeLocal(req.internship.closes_at)
  });
}

function updatePosting(req, res, next) {
  const destination = `/employer/postings/${req.internship.id}/edit`;
  if (redirectIfInvalid(req, res, destination)) {
    return undefined;
  }
  return performMutation(
    req,
    res,
    next,
    () => employerService.updatePosting(
      req.session.user.id,
      req.internship.id,
      postingFormData(req.body)
    ),
    'Internship posting updated and submitted for approval.',
    '/employer/postings'
  );
}

async function showApplicants(req, res) {
  if (redirectIfInvalid(req, res, `/employer/postings/${req.internship.id}/applicants`)) {
    return;
  }
  const filters = {
    status: req.query.status || '',
    search: req.query.search || '',
    page: req.query.page ? Number(req.query.page) : 1
  };
  const applicantResults = await employerService.getApplicants(
    req.session.user.id,
    req.internship.id,
    filters
  );
  return res.render('employer/applicants', {
    ...applicantResults,
    internship: req.internship,
    filters: {
      status: filters.status,
      search: filters.search
    }
  });
}

async function showApplicationDetails(req, res) {
  if (redirectIfInvalid(req, res, '/employer/postings')) {
    return;
  }
  const { application, validNextStatuses } = await employerService.getApplicationDetails(
    req.session.user.id,
    Number.parseInt(req.params.applicationId, 10)
  );
  const interview = (application.interviews || [])[0] || null;
  return res.render('employer/application-detail', {
    application,
    validNextStatuses,
    interview,
    interviewDateValue: interview ? toDateTimeLocal(interview.scheduled_at) : ''
  });
}

async function downloadApplicationCv(req, res) {
  if (redirectIfInvalid(req, res, '/employer/postings')) {
    return;
  }
  const { filePath, downloadName } = await employerService.getApplicationCv(
    req.session.user.id,
    Number.parseInt(req.params.applicationId, 10)
  );
  return res.download(filePath, path.basename(downloadName));
}

function changeApplicationStatus(req, res, next) {
  if (redirectIfInvalid(req, res, `/employer/applications/${req.params.applicationId}`)) {
    return undefined;
  }
  return performMutation(
    req,
    res,
    next,
    () => employerService.changeApplicantStatus(
      req.session.user.id,
      Number.parseInt(req.params.applicationId, 10),
      req.body.status
    ),
    'Application status updated.',
    `/employer/applications/${req.params.applicationId}`
  );
}

module.exports = {
  changeApplicationStatus,
  createPosting,
  downloadApplicationCv,
  showApplicants,
  showApplicationDetails,
  showCompany,
  showDashboard,
  showEditPosting,
  showNewPosting,
  showPostings,
  updateCompany,
  updatePosting
};
