const { Op } = require('sequelize');
const {
  Application,
  Company,
  Internship,
  Notification,
  Sequelize,
  User,
  sequelize
} = require('../models');
const { ConflictError, ForbiddenError, NotFoundError, ValidationError } = require('../errors/AppError');
const { STATUSES } = require('./statusTransitions');
const notificationSocket = require('../sockets/notificationSocket');

const USER_ROLES = ['student', 'employer', 'officer'];
const USERS_PER_PAGE = 10;

function assertId(id, label) {
  if (!Number.isInteger(id) || id < 1) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

function assertPendingApproval(status, label) {
  if (status !== 'pending') {
    throw new ConflictError(`${label} is no longer pending approval.`);
  }
}

async function createEmployerNotification(transaction, userId, message, link) {
  const notification = await Notification.create({
    user_id: userId,
    message,
    link
  }, { transaction });
  transaction.afterCommit(() => {
    notificationSocket.notifyUser(userId, {
      id: notification.id,
      message: notification.message,
      link: notification.link,
      createdAt: notification.created_at,
      isRead: notification.is_read
    });
  });
}

/**
 * Get pending company and internship approvals for the review queue.
 *
 * @returns {Promise<{companies: object[], internships: object[]}>} Pending approvals and their owner details.
 */
async function getPendingApprovals() {
  const [companies, internships] = await Promise.all([
    Company.findAll({
      where: { approval_status: 'pending' },
      include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }],
      order: [['id', 'ASC']]
    }),
    Internship.findAll({
      where: { approval_status: 'pending' },
      include: [{
        model: Company,
        as: 'company',
        include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }]
      }],
      order: [['id', 'ASC']]
    })
  ]);
  return { companies, internships };
}

/**
 * Get an internship posting and its company details.
 *
 * @param {number} internshipId - ID of the internship posting.
 * @returns {Promise<object>} The internship with its company and employer.
 * @throws {ValidationError} If the ID is invalid.
 * @throws {NotFoundError} If the internship does not exist.
 */
async function getInternshipDetails(internshipId) {
  assertId(internshipId, 'Internship ID');
  const internship = await Internship.findByPk(internshipId, {
    include: [{
      model: Company,
      as: 'company',
      include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }]
    }]
  });
  if (!internship) {
    throw new NotFoundError('Internship posting not found.');
  }
  return internship;
}

/**
 * Approve a pending company and notify its employer.
 *
 * @param {number} companyId - ID of the company to approve.
 * @returns {Promise<object>} The approved company.
 * @throws {ValidationError} If the ID is invalid.
 * @throws {NotFoundError} If the company does not exist.
 * @throws {ConflictError} If the company is no longer pending.
 */
async function approveCompany(companyId) {
  assertId(companyId, 'Company ID');
  return sequelize.transaction(async (transaction) => {
    const company = await Company.findByPk(companyId, {
      transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (!company) {
      throw new NotFoundError('Company not found.');
    }
    assertPendingApproval(company.approval_status, 'Company');

    await company.update({
      approval_status: 'approved',
      rejection_reason: null
    }, { transaction });
    await createEmployerNotification(
      transaction,
      company.user_id,
      'Your company approval request has been approved.',
      '/employer/dashboard'
    );
    return company;
  });
}

/**
 * Reject a pending company, save the reason, and notify its employer.
 *
 * @param {number} companyId - ID of the company to reject.
 * @param {string} reason - User-safe rejection reason.
 * @returns {Promise<object>} The rejected company.
 * @throws {ValidationError} If the ID or reason is invalid.
 * @throws {NotFoundError} If the company does not exist.
 * @throws {ConflictError} If the company is no longer pending.
 */
async function rejectCompany(companyId, reason) {
  assertId(companyId, 'Company ID');
  const rejectionReason = validateReason(reason);
  return sequelize.transaction(async (transaction) => {
    const company = await Company.findByPk(companyId, {
      transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (!company) {
      throw new NotFoundError('Company not found.');
    }
    assertPendingApproval(company.approval_status, 'Company');

    await company.update({
      approval_status: 'rejected',
      rejection_reason: rejectionReason
    }, { transaction });
    await createEmployerNotification(
      transaction,
      company.user_id,
      'Your company approval request was rejected.',
      '/employer/dashboard'
    );
    return company;
  });
}

/**
 * Approve a pending posting if its company is approved, then notify its employer.
 *
 * @param {number} internshipId - ID of the posting to approve.
 * @returns {Promise<object>} The approved internship.
 * @throws {ValidationError} If the ID is invalid or its company is not approved.
 * @throws {NotFoundError} If the posting does not exist.
 * @throws {ConflictError} If the posting is no longer pending.
 */
async function approveInternship(internshipId) {
  assertId(internshipId, 'Internship ID');
  return sequelize.transaction(async (transaction) => {
    const internship = await Internship.findByPk(internshipId, {
      include: [{ model: Company, as: 'company' }],
      transaction,
      lock: {
        level: transaction.LOCK.UPDATE,
        of: Internship
      }
    });
    if (!internship) {
      throw new NotFoundError('Internship posting not found.');
    }
    assertPendingApproval(internship.approval_status, 'Internship posting');
    if (internship.company?.approval_status !== 'approved') {
      throw new ValidationError('The company must be approved before its posting can be approved.');
    }

    await internship.update({
      approval_status: 'approved',
      rejection_reason: null
    }, { transaction });
    await createEmployerNotification(
      transaction,
      internship.company.user_id,
      'Your internship posting has been approved.',
      '/employer/dashboard'
    );
    return internship;
  });
}

/**
 * Reject a pending posting, save the reason, and notify its employer.
 *
 * @param {number} internshipId - ID of the posting to reject.
 * @param {string} reason - User-safe rejection reason.
 * @returns {Promise<object>} The rejected internship.
 * @throws {ValidationError} If the ID or reason is invalid.
 * @throws {NotFoundError} If the posting does not exist.
 * @throws {ConflictError} If the posting is no longer pending.
 */
async function rejectInternship(internshipId, reason) {
  assertId(internshipId, 'Internship ID');
  const rejectionReason = validateReason(reason);
  return sequelize.transaction(async (transaction) => {
    const internship = await Internship.findByPk(internshipId, {
      include: [{ model: Company, as: 'company' }],
      transaction,
      lock: {
        level: transaction.LOCK.UPDATE,
        of: Internship
      }
    });
    if (!internship) {
      throw new NotFoundError('Internship posting not found.');
    }
    assertPendingApproval(internship.approval_status, 'Internship posting');

    await internship.update({
      approval_status: 'rejected',
      rejection_reason: rejectionReason
    }, { transaction });
    await createEmployerNotification(
      transaction,
      internship.company.user_id,
      'Your internship posting was rejected.',
      '/employer/dashboard'
    );
    return internship;
  });
}

function validateReason(reason) {
  if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 1000) {
    throw new ValidationError('Provide a rejection reason of 1 to 1000 characters.');
  }
  return reason.trim();
}

/**
 * Search users by name or email and return a page of results.
 *
 * @param {{search?: string, role?: string, page?: number}} options - Search, role, and page filters.
 * @returns {Promise<{users: object[], count: number, page: number, pageSize: number, totalPages: number}>} The matching users.
 * @throws {ValidationError} If the role or page is invalid.
 */
async function getUsers({ search = '', role = '', page = 1 } = {}) {
  if (!Number.isInteger(page) || page < 1) {
    throw new ValidationError('Page must be a positive integer.');
  }
  if (role && !USER_ROLES.includes(role)) {
    throw new ValidationError('Choose a valid user role.');
  }
  if (typeof search !== 'string') {
    throw new ValidationError('Search must be text.');
  }

  const where = {};
  if (role) {
    where.role = role;
  }
  if (search.trim()) {
    const pattern = `%${search.trim()}%`;
    where[Op.or] = [
      { name: { [Op.iLike]: pattern } },
      { email: { [Op.iLike]: pattern } }
    ];
  }

  const { rows, count } = await User.findAndCountAll({
    where,
    attributes: ['id', 'name', 'email', 'role', 'is_active', 'created_at'],
    order: [['created_at', 'DESC'], ['id', 'DESC']],
    limit: USERS_PER_PAGE,
    offset: (page - 1) * USERS_PER_PAGE
  });
  return {
    users: rows,
    count,
    page,
    pageSize: USERS_PER_PAGE,
    totalPages: Math.max(1, Math.ceil(count / USERS_PER_PAGE))
  };
}

/**
 * Activate or deactivate a user, preventing the officer from deactivating themself.
 *
 * @param {number} userId - ID of the account to change.
 * @param {number} officerId - ID of the acting officer.
 * @param {boolean} isActive - Whether the account should be active.
 * @returns {Promise<object>} The updated user.
 * @throws {ValidationError} If IDs or the requested state are invalid.
 * @throws {ForbiddenError} If the officer tries to deactivate their own account.
 * @throws {NotFoundError} If the account does not exist.
 */
async function setUserActiveStatus(userId, officerId, isActive) {
  assertId(userId, 'User ID');
  assertId(officerId, 'Officer ID');
  if (typeof isActive !== 'boolean') {
    throw new ValidationError('Account status must be a boolean value.');
  }
  if (userId === officerId && !isActive) {
    throw new ForbiddenError('You cannot deactivate your own account.');
  }

  return sequelize.transaction(async (transaction) => {
    const user = await User.findByPk(userId, {
      transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (!user) {
      throw new NotFoundError('User not found.');
    }
    await user.update({ is_active: isActive }, { transaction });
    return user;
  });
}

async function getPlatformStats() {
  const [
    totalStudents,
    totalEmployers,
    approvedPostings,
    totalApplications,
    studentsPlaced
  ] = await Promise.all([
    User.count({ where: { role: 'student' } }),
    User.count({ where: { role: 'employer' } }),
    Internship.count({ where: { approval_status: 'approved' } }),
    Application.count(),
    Application.count({
      distinct: true,
      col: 'student_id',
      where: { status: 'Selected' }
    })
  ]);
  return { totalStudents, totalEmployers, approvedPostings, totalApplications, studentsPlaced };
}

/**
 * Get platform statistics and pending approval counts for the officer dashboard.
 *
 * @returns {Promise<object>} Dashboard statistics and approval queue counts.
 */
async function getDashboardData() {
  const [stats, pendingCompanies, pendingInternships] = await Promise.all([
    getPlatformStats(),
    Company.count({ where: { approval_status: 'pending' } }),
    Internship.count({ where: { approval_status: 'pending' } })
  ]);
  return {
    ...stats,
    pendingCompanies,
    pendingInternships,
    pendingApprovals: pendingCompanies + pendingInternships
  };
}

function getWeekStart(dateValue) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const dayOffset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayOffset);
  date.setUTCHours(0, 0, 0, 0);
  return date.toISOString().slice(0, 10);
}

/**
 * Get dashboard statistics and chart series for the officer reports page.
 *
 * @returns {Promise<object>} Statistics and datasets for the three report charts.
 */
async function getReportData() {
  const [stats, statusRows, selectedApplications, applications] = await Promise.all([
    getPlatformStats(),
    Application.findAll({
      attributes: ['status', [Sequelize.fn('COUNT', Sequelize.col('status')), 'count']],
      group: ['status'],
      raw: true
    }),
    Application.findAll({
      attributes: ['student_id'],
      where: { status: 'Selected' },
      include: [{
        model: Internship,
        as: 'internship',
        attributes: ['id'],
        include: [{
          model: Company,
          as: 'company',
          attributes: ['id', 'name']
        }]
      }]
    }),
    Application.findAll({
      attributes: ['snapshot'],
      raw: true
    })
  ]);

  const statusCounts = new Map(statusRows.map((row) => [row.status, Number(row.count)]));
  const companyStudents = new Map();
  for (const application of selectedApplications) {
    const company = application.internship?.company;
    if (!company) {
      continue;
    }
    if (!companyStudents.has(company.id)) {
      companyStudents.set(company.id, { name: company.name, studentIds: new Set() });
    }
    companyStudents.get(company.id).studentIds.add(application.student_id);
  }

  const weeklyCounts = new Map();
  for (const application of applications) {
    const week = getWeekStart(application.snapshot?.submitted_at);
    if (week) {
      weeklyCounts.set(week, (weeklyCounts.get(week) || 0) + 1);
    }
  }

  const companyRows = Array.from(companyStudents.values())
    .sort((left, right) => left.name.localeCompare(right.name));
  const weekRows = Array.from(weeklyCounts.entries()).sort(([left], [right]) => left.localeCompare(right));

  return {
    stats,
    applicationsPerStatus: {
      labels: STATUSES,
      values: STATUSES.map((status) => statusCounts.get(status) || 0)
    },
    selectedStudentsPerCompany: {
      labels: companyRows.map((company) => company.name),
      values: companyRows.map((company) => company.studentIds.size)
    },
    applicationsPerWeek: {
      labels: weekRows.map(([week]) => week),
      values: weekRows.map(([, count]) => count)
    }
  };
}

module.exports = {
  approveCompany,
  approveInternship,
  getDashboardData,
  getInternshipDetails,
  getPendingApprovals,
  getReportData,
  getUsers,
  rejectCompany,
  rejectInternship,
  setUserActiveStatus
};
