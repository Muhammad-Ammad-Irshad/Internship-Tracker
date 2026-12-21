const fs = require('fs/promises');
const path = require('path');
const { Op } = require('sequelize');
const {
  Application,
  Company,
  Interview,
  Internship,
  StatusHistory,
  StudentProfile,
  User,
  sequelize
} = require('../models');
const { ForbiddenError, NotFoundError, ValidationError } = require('../errors/AppError');
const { STATUSES, TRANSITIONS } = require('./statusTransitions');
const applicationService = require('./applicationService');

const projectRoot = path.resolve(__dirname, '..', '..');
const snapshotRoot = path.resolve(projectRoot, 'uploads', 'snapshots');

function assertId(id, label) {
  if (!Number.isInteger(id) || id < 1) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

async function findCompany(employerId, transaction) {
  assertId(employerId, 'Employer ID');
  const company = await Company.findOne({
    where: { user_id: employerId },
    transaction,
    ...(transaction ? { lock: transaction.LOCK.UPDATE } : {})
  });
  if (!company) {
    throw new NotFoundError('Company profile not found.');
  }
  return company;
}

function normalizePostingData(data) {
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const description = typeof data.description === 'string' ? data.description.trim() : '';
  const location = typeof data.location === 'string' ? data.location.trim() : '';
  const positions = Number(data.positions);
  const closesAt = new Date(data.closes_at);
  const skills = Array.isArray(data.required_skills)
    ? data.required_skills.map((skill) => String(skill).trim()).filter(Boolean)
    : [];

  if (!title || title.length > 255) {
    throw new ValidationError('Enter a posting title of 1 to 255 characters.');
  }
  if (!description) {
    throw new ValidationError('Enter a posting description.');
  }
  if (!location || location.length > 255) {
    throw new ValidationError('Enter a location of 1 to 255 characters.');
  }
  if (!Number.isInteger(positions) || positions < 1) {
    throw new ValidationError('Positions must be a whole number of at least 1.');
  }
  if (Number.isNaN(closesAt.getTime()) || closesAt <= new Date()) {
    throw new ValidationError('The closing date and time must be in the future.');
  }

  return {
    title,
    description,
    location,
    positions,
    closes_at: closesAt,
    required_skills: skills
  };
}

function countStatuses(applications) {
  return applications.reduce((counts, application) => {
    counts[application.status] = (counts[application.status] || 0) + 1;
    return counts;
  }, {});
}

/**
 * Get the authenticated employer's company profile.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @returns {Promise<object>} The employer's company.
 * @throws {ValidationError} If the employer ID is invalid.
 * @throws {NotFoundError} If the employer has no company profile.
 */
async function getCompanyProfile(employerId) {
  return findCompany(employerId);
}

/**
 * Update company profile fields without changing its approval status.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @param {{name: string, description?: string, website?: string}} profileData - Validated profile fields.
 * @returns {Promise<object>} The updated company.
 * @throws {ValidationError} If a profile field is invalid.
 * @throws {NotFoundError} If the employer has no company profile.
 */
async function updateCompanyProfile(employerId, profileData) {
  const name = typeof profileData.name === 'string' ? profileData.name.trim() : '';
  const description = typeof profileData.description === 'string'
    ? profileData.description.trim()
    : '';
  const website = typeof profileData.website === 'string' && profileData.website.trim()
    ? profileData.website.trim()
    : null;
  if (!name || name.length > 255) {
    throw new ValidationError('Enter a company name of 1 to 255 characters.');
  }
  if (description.length > 5000) {
    throw new ValidationError('The company description must be 5000 characters or fewer.');
  }
  if (website && !/^https?:\/\//i.test(website)) {
    throw new ValidationError('Enter a website URL beginning with http:// or https://.');
  }

  return sequelize.transaction(async (transaction) => {
    const company = await findCompany(employerId, transaction);
    await company.update({ name, description: description || null, website }, { transaction });
    return company;
  });
}

/**
 * Load and authorize an internship owned by the employer.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @param {number} internshipId - Internship ID to load.
 * @returns {Promise<object>} The internship and its company.
 * @throws {ValidationError} If either ID is invalid.
 * @throws {NotFoundError} If the internship does not exist.
 * @throws {import('../errors/AppError').ForbiddenError} If another employer owns the internship.
 */
async function getOwnedInternship(employerId, internshipId) {
  assertId(employerId, 'Employer ID');
  assertId(internshipId, 'Internship ID');
  const internship = await Internship.findByPk(internshipId, {
    include: [{ model: Company, as: 'company' }]
  });
  if (!internship) {
    throw new NotFoundError('Internship posting not found.');
  }
  if (!internship.company || internship.company.user_id !== employerId) {
    throw new ForbiddenError('You are not allowed to access this internship posting.');
  }
  return internship;
}

/**
 * List the employer's postings with applicant and selected counts.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @returns {Promise<object[]>} Owned postings with application counts.
 * @throws {NotFoundError} If the employer has no company profile.
 */
async function getPostings(employerId) {
  const company = await findCompany(employerId);
  const postings = await Internship.findAll({
    where: { company_id: company.id },
    include: [{
      model: Application,
      as: 'applications',
      attributes: ['id', 'status'],
      required: false
    }],
    order: [['id', 'DESC']]
  });
  return postings.map((posting) => {
    const record = posting.get({ plain: true });
    const applications = record.applications || [];
    return {
      ...record,
      applicantCount: applications.length,
      selectedCount: applications.filter((application) => application.status === 'Selected').length
    };
  });
}

/**
 * Create a pending internship posting for an approved company.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @param {object} postingData - Validated posting fields.
 * @returns {Promise<object>} The created pending posting.
 * @throws {ValidationError} If the posting is invalid or the company is not approved.
 * @throws {NotFoundError} If the employer has no company profile.
 */
async function createPosting(employerId, postingData) {
  assertId(employerId, 'Employer ID');
  const values = normalizePostingData(postingData);
  return sequelize.transaction(async (transaction) => {
    const company = await findCompany(employerId, transaction);
    if (company.approval_status !== 'approved') {
      throw new ValidationError('Your company must be approved before creating a posting.');
    }
    return Internship.create({
      ...values,
      company_id: company.id,
      approval_status: 'pending',
      rejection_reason: null
    }, { transaction });
  });
}

/**
 * Update an owned posting and return it to pending approval.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @param {number} internshipId - Posting ID to update.
 * @param {object} postingData - Validated posting fields.
 * @returns {Promise<object>} The updated pending posting.
 * @throws {ValidationError} If the posting data is invalid.
 * @throws {NotFoundError} If the posting does not exist.
 * @throws {import('../errors/AppError').ForbiddenError} If another employer owns the posting.
 */
async function updatePosting(employerId, internshipId, postingData) {
  assertId(employerId, 'Employer ID');
  assertId(internshipId, 'Internship ID');
  const values = normalizePostingData(postingData);
  return sequelize.transaction(async (transaction) => {
    const posting = await Internship.findByPk(internshipId, {
      include: [{ model: Company, as: 'company' }],
      transaction,
      lock: {
        level: transaction.LOCK.UPDATE,
        of: Internship
      }
    });
    if (!posting) {
      throw new NotFoundError('Internship posting not found.');
    }
    if (!posting.company || posting.company.user_id !== employerId) {
      throw new ForbiddenError('You are not allowed to edit this internship posting.');
    }
    await posting.update({
      ...values,
      approval_status: 'pending',
      rejection_reason: null
    }, { transaction });
    return posting;
  });
}

/**
 * Get applicants for an owned posting, filtered by status and student name.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @param {number} internshipId - Owned internship ID.
 * @param {{status?: string, search?: string}} [filters] - Optional applicant filters.
 * @returns {Promise<object[]>} Applicant applications with student profile data.
 * @throws {ValidationError} If a filter is invalid.
 * @throws {NotFoundError} If the posting does not exist.
 * @throws {import('../errors/AppError').ForbiddenError} If another employer owns the posting.
 */
async function getApplicants(employerId, internshipId, { status = '', search = '' } = {}) {
  assertId(employerId, 'Employer ID');
  await getOwnedInternship(employerId, internshipId);
  if (status && !STATUSES.includes(status)) {
    throw new ValidationError('Choose a valid application status.');
  }
  if (typeof search !== 'string') {
    throw new ValidationError('Search must be text.');
  }

  const where = { internship_id: internshipId };
  if (status) {
    where.status = status;
  }
  const studentSearch = search.trim()
    ? { name: { [Op.iLike]: `%${search.trim()}%` } }
    : undefined;
  return Application.findAll({
    where,
    include: [{
      model: User,
      as: 'student',
      attributes: ['id', 'name', 'email'],
      required: Boolean(studentSearch),
      where: studentSearch,
      include: [{
        model: StudentProfile,
        as: 'studentProfile',
        attributes: ['program', 'cgpa', 'skills'],
        required: false
      }]
    }],
    order: [['id', 'DESC']]
  });
}

async function findOwnedApplication(employerId, applicationId, includeDetails) {
  assertId(employerId, 'Employer ID');
  assertId(applicationId, 'Application ID');
  const includes = [{
    model: Internship,
    as: 'internship',
    include: [{ model: Company, as: 'company' }]
  }];
  if (includeDetails) {
    includes.push({
      model: StatusHistory,
      as: 'statusHistory',
      separate: true,
      order: [['created_at', 'ASC'], ['id', 'ASC']],
      include: [{ model: User, as: 'actor', attributes: ['id', 'name', 'role'] }]
    });
    includes.push({
      model: Interview,
      as: 'interviews',
      separate: true,
      order: [['scheduled_at', 'DESC'], ['id', 'DESC']]
    });
  }

  const application = await Application.findByPk(applicationId, { include: includes });
  if (!application) {
    throw new NotFoundError('Application not found.');
  }
  if (!application.internship?.company
    || application.internship.company.user_id !== employerId) {
    throw new ForbiddenError('You are not allowed to access this application.');
  }
  return application;
}

/**
 * Get an owned application, its immutable snapshot, history, interviews, and valid next statuses.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @param {number} applicationId - Application ID to view.
 * @returns {Promise<{application: object, validNextStatuses: string[]}>} Application details.
 * @throws {NotFoundError} If the application does not exist.
 * @throws {import('../errors/AppError').ForbiddenError} If another employer owns it.
 */
async function getApplicationDetails(employerId, applicationId) {
  const application = await findOwnedApplication(employerId, applicationId, true);
  return {
    application,
    validNextStatuses: (TRANSITIONS[application.status] || [])
      .filter((status) => status !== 'Withdrawn')
  };
}

/**
 * Resolve the owned application's CV snapshot to a safe download path.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @param {number} applicationId - Application ID.
 * @returns {Promise<{filePath: string, downloadName: string}>} Safe file path and download name.
 * @throws {NotFoundError} If the application or its CV snapshot does not exist.
 * @throws {import('../errors/AppError').ForbiddenError} If another employer owns the application.
 */
async function getApplicationCv(employerId, applicationId) {
  const application = await findOwnedApplication(employerId, applicationId, false);
  if (!application.cv_snapshot_path) {
    throw new NotFoundError('CV snapshot not found.');
  }
  const filePath = path.resolve(projectRoot, application.cv_snapshot_path);
  const relativePath = path.relative(snapshotRoot, filePath);
  if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new ValidationError('The stored CV snapshot path is invalid.');
  }
  try {
    await fs.access(filePath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new NotFoundError('CV snapshot not found.');
    }
    throw error;
  }
  const originalName = application.snapshot?.cv_original_name || path.basename(filePath);
  return { filePath, downloadName: path.basename(originalName) };
}

/**
 * Change an applicant status using the shared application transition service.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @param {number} applicationId - Application ID.
 * @param {string} newStatus - Requested next status.
 * @returns {Promise<object>} The updated application.
 */
async function changeApplicantStatus(employerId, applicationId, newStatus) {
  assertId(employerId, 'Employer ID');
  assertId(applicationId, 'Application ID');
  return applicationService.changeStatus(
    { id: employerId, role: 'employer' },
    applicationId,
    newStatus
  );
}

/**
 * Get employer dashboard statistics and applicant counts per posting.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @returns {Promise<object>} Posting, applicant, shortlist, selection, and capacity statistics.
 * @throws {NotFoundError} If the employer has no company profile.
 */
async function getDashboardData(employerId) {
  const postings = await getPostings(employerId);
  const activePostings = postings.filter((posting) => (
    posting.approval_status === 'approved'
    && new Date(posting.closes_at) > new Date()
  ));
  const approvedPostings = postings.filter((posting) => posting.approval_status === 'approved');
  const applications = postings.flatMap((posting) => posting.applications || []);
  const selected = applications.filter((application) => application.status === 'Selected');
  const positionsTotal = approvedPostings.reduce((total, posting) => total + posting.positions, 0);
  const positionsFilled = approvedPostings.reduce((total, posting) => (
    total + (posting.applications || []).filter((application) => application.status === 'Selected').length
  ), 0);

  return {
    activePostings: activePostings.length,
    totalApplicants: applications.length,
    shortlisted: applications.filter((application) => application.status === 'Shortlisted').length,
    selected: selected.length,
    positionsFilled,
    positionsTotal,
    positionsAvailable: Math.max(positionsTotal - positionsFilled, 0),
    applicantsPerPosting: {
      labels: postings.map((posting) => posting.title),
      values: postings.map((posting) => posting.applicantCount)
    }
  };
}

module.exports = {
  changeApplicantStatus,
  createPosting,
  getApplicants,
  getApplicationCv,
  getApplicationDetails,
  getCompanyProfile,
  getDashboardData,
  getOwnedInternship,
  getPostings,
  updateCompanyProfile,
  updatePosting
};
