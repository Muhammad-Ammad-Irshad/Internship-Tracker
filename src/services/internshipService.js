const fs = require('fs/promises');
const path = require('path');
const { Op } = require('sequelize');
const { Application, Company, Internship, StudentProfile } = require('../models');
const { NotFoundError, ValidationError } = require('../errors/AppError');

const PAGE_SIZE = 9;
const projectRoot = path.resolve(__dirname, '..', '..');
const cvsRoot = path.resolve(projectRoot, 'uploads', 'cvs');

function assertId(id, label) {
  if (!Number.isInteger(id) || id < 1) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

function eligibleInternshipWhere(now, includeExpired = false) {
  const where = { approval_status: 'approved' };
  if (!includeExpired) {
    where.closes_at = { [Op.gt]: now };
  }
  return where;
}

function approvedCompanyInclude() {
  return {
    model: Company,
    as: 'company',
    where: { approval_status: 'approved' },
    required: true
  };
}

function normalizeFilters(filters) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) {
    throw new ValidationError('Search filters are invalid.');
  }
  const { q = '', location = '', skill = '', sort = 'closing', page = 1 } = filters;
  if ([q, location, skill].some((value) => typeof value !== 'string')) {
    throw new ValidationError('Search and filter values must be text.');
  }
  const normalizedSort = sort || 'closing';
  if (q.length > 100 || location.length > 255 || skill.length > 100) {
    throw new ValidationError('One or more search filters are too long.');
  }
  if (!['closing', 'newest'].includes(normalizedSort)) {
    throw new ValidationError('Choose a valid internship sort order.');
  }
  const pageNumber = page === '' ? 1 : Number(page);
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    throw new ValidationError('Page must be a positive integer.');
  }
  return {
    q: q.trim(),
    location: location.trim(),
    skill: skill.trim(),
    sort: normalizedSort,
    page: pageNumber
  };
}

function buildSearchWhere(now, filters) {
  const where = eligibleInternshipWhere(now);
  if (filters.location) {
    where.location = { [Op.iLike]: filters.location };
  }
  if (filters.skill) {
    where.required_skills = { [Op.contains]: [filters.skill] };
  }
  if (filters.q) {
    const pattern = `%${filters.q}%`;
    where[Op.or] = [
      { title: { [Op.iLike]: pattern } },
      { description: { [Op.iLike]: pattern } },
      { '$company.name$': { [Op.iLike]: pattern } }
    ];
  }
  return where;
}

function sortOrder(sort) {
  return sort === 'newest'
    ? [['id', 'DESC']]
    : [['closes_at', 'ASC'], ['id', 'DESC']];
}

async function hasSavedCv(profile) {
  if (!profile || !profile.cv_path) {
    return false;
  }
  const filePath = path.resolve(projectRoot, profile.cv_path);
  const relativePath = path.relative(cvsRoot, filePath);
  if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new ValidationError('The stored CV path is invalid.');
  }
  try {
    await fs.access(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

/**
 * Search currently approved, open internships and return filter and pagination data.
 *
 * @param {{q?: string, location?: string, skill?: string, sort?: string, page?: number|string}} [filters] - Validated search filters.
 * @returns {Promise<object>} Matching postings, filter options, and pagination metadata.
 * @throws {ValidationError} If a filter or page is invalid.
 */
async function searchInternships(filters = {}) {
  const normalized = normalizeFilters(filters);
  const now = new Date();
  const where = buildSearchWhere(now, normalized);
  const include = [approvedCompanyInclude()];
  const facetRows = await Internship.findAll({
    attributes: ['location', 'required_skills'],
    where: eligibleInternshipWhere(now),
    include: [approvedCompanyInclude()]
  });
  const locations = [...new Set(facetRows.map((posting) => posting.location).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
  const skills = [...new Set(facetRows.flatMap((posting) => posting.required_skills || []))]
    .sort((left, right) => left.localeCompare(right));

  const query = {
    where,
    include,
    order: sortOrder(normalized.sort),
    limit: PAGE_SIZE,
    distinct: true
  };
  let page = normalized.page;
  let result = await Internship.findAndCountAll({ ...query, offset: (page - 1) * PAGE_SIZE });
  const total = Number(result.count);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (page > totalPages) {
    page = totalPages;
    result = await Internship.findAndCountAll({
      ...query,
      offset: (page - 1) * PAGE_SIZE
    });
  }

  return {
    internships: result.rows,
    filters: {
      q: normalized.q,
      location: normalized.location,
      skill: normalized.skill,
      sort: normalized.sort
    },
    locations,
    skills,
    total,
    page,
    pageSize: PAGE_SIZE,
    totalPages,
    hasPrevious: page > 1,
    hasNext: page < totalPages
  };
}

/**
 * Load an approved internship and determine whether the student can apply.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @param {number} internshipId - Internship ID to display.
 * @returns {Promise<{internship: object, profile: object|null, hasApplied: boolean, canApply: boolean, profileIncomplete: boolean, missingCv: boolean, applyBlockers: string[]}>} Posting and eligibility.
 * @throws {ValidationError} If an ID is invalid.
 * @throws {NotFoundError} If the posting or its company is not approved.
 */
async function getInternshipDetails(studentId, internshipId) {
  assertId(studentId, 'Student ID');
  assertId(internshipId, 'Internship ID');
  const selectedInternship = await Internship.findOne({
    where: {
      ...eligibleInternshipWhere(new Date(), true),
      id: internshipId
    },
    include: [approvedCompanyInclude()]
  });
  if (!selectedInternship) {
    throw new NotFoundError('Internship not found.');
  }

  const [profile, existingApplication] = await Promise.all([
    StudentProfile.findOne({ where: { user_id: studentId } }),
    Application.findOne({
      where: { student_id: studentId, internship_id: internshipId },
      attributes: ['id']
    })
  ]);
  const blockers = [];
  if (new Date(selectedInternship.closes_at) <= new Date()) {
    blockers.push('The application deadline has passed.');
  }
  const profileIncomplete = !profile || !profile.program?.trim()
    || profile.semester === null
    || profile.semester === undefined;
  const missingCv = !(await hasSavedCv(profile));
  if (profileIncomplete) {
    blockers.push('Complete your program and semester in your profile before applying.');
  }
  if (missingCv) {
    blockers.push('Upload a PDF CV in your profile before applying.');
  }
  if (existingApplication) {
    blockers.push('You have already applied to this internship.');
  }

  return {
    internship: selectedInternship,
    profile,
    hasApplied: Boolean(existingApplication),
    canApply: blockers.length === 0,
    profileIncomplete,
    missingCv,
    applyBlockers: blockers
  };
}

module.exports = { getInternshipDetails, searchInternships };
