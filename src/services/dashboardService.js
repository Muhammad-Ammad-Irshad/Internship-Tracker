const { Op } = require('sequelize');
const {
  Application,
  Company,
  Interview,
  Internship,
  Sequelize,
  StudentProfile,
  User
} = require('../models');
const { ValidationError } = require('../errors/AppError');
const { STATUSES } = require('./statusTransitions');

const activeApplicationStatuses = [
  'Submitted',
  'Under Review',
  'Shortlisted',
  'Interview Scheduled'
];

function assertId(id, label) {
  if (!Number.isInteger(id) || id < 1) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

function statusCountsFromRows(rows) {
  return new Map(rows.map((row) => [row.status, Number(row.count)]));
}

function statusChart(statusCounts) {
  return {
    labels: STATUSES,
    values: STATUSES.map((status) => statusCounts.get(status) || 0)
  };
}

function formatWeek(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/**
 * Load aggregate application statistics and related activity for a student.
 *
 * @param {number} studentId - Authenticated student's user ID.
 * @returns {Promise<object>} Student dashboard counts, chart data, interviews, and closing internships.
 * @throws {ValidationError} If the student ID is invalid.
 */
async function getStudentDashboardData(studentId) {
  assertId(studentId, 'Student ID');
  const now = new Date();
  const closingDeadline = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const [statusRows, upcomingInterviews, closingSoon] = await Promise.all([
    Application.findAll({
      attributes: [
        'status',
        [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
      ],
      where: { student_id: studentId },
      group: ['status'],
      raw: true
    }),
    Interview.findAll({
      where: { scheduled_at: { [Op.gte]: now } },
      include: [{
        model: Application,
        as: 'application',
        where: {
          student_id: studentId,
          status: 'Interview Scheduled'
        },
        required: true,
        include: [{
          model: Internship,
          as: 'internship',
          attributes: ['id', 'title'],
          include: [{
            model: Company,
            as: 'company',
            attributes: ['id', 'name']
          }]
        }]
      }],
      order: [['scheduled_at', 'ASC'], ['id', 'ASC']],
      limit: 5
    }),
    Internship.findAll({
      where: {
        approval_status: 'approved',
        closes_at: {
          [Op.gt]: now,
          [Op.lte]: closingDeadline
        }
      },
      include: [{
        model: Company,
        as: 'company',
        attributes: ['id', 'name'],
        where: { approval_status: 'approved' },
        required: true
      }],
      order: [['closes_at', 'ASC'], ['id', 'ASC']],
      limit: 5
    })
  ]);
  const counts = statusCountsFromRows(statusRows);
  const totalApplications = Array.from(counts.values())
    .reduce((total, count) => total + count, 0);

  return {
    totalApplications,
    activeApplications: activeApplicationStatuses.reduce(
      (total, status) => total + (counts.get(status) || 0),
      0
    ),
    shortlisted: counts.get('Shortlisted') || 0,
    interviews: counts.get('Interview Scheduled') || 0,
    selected: counts.get('Selected') || 0,
    applicationsByStatus: statusChart(counts),
    upcomingInterviews,
    closingSoon
  };
}

/**
 * Load aggregate posting and applicant statistics scoped to one employer.
 *
 * @param {number} employerId - Authenticated employer's user ID.
 * @returns {Promise<object>} Employer dashboard counts, chart data, and recent applicants.
 * @throws {ValidationError} If the employer ID is invalid.
 */
async function getEmployerDashboardData(employerId) {
  assertId(employerId, 'Employer ID');
  const company = await Company.findOne({
    attributes: ['id'],
    where: { user_id: employerId }
  });
  if (!company) {
    return {
      activePostings: 0,
      totalApplicants: 0,
      shortlisted: 0,
      selected: 0,
      positionsFilled: 0,
      positionsTotal: 0,
      positionsAvailable: 0,
      applicantsPerPosting: { labels: [], values: [] },
      recentApplicants: []
    };
  }

  const now = new Date();
  const postings = await Internship.findAll({
    attributes: ['id', 'title', 'positions', 'approval_status', 'closes_at'],
    where: { company_id: company.id },
    order: [['id', 'DESC']]
  });
  const postingIds = postings.map((posting) => posting.id);
  const approvedPostingIds = postings
    .filter((posting) => posting.approval_status === 'approved')
    .map((posting) => posting.id);
  const [activePostings, positionsTotal, applicationRows, recentApplicants] = await Promise.all([
    Internship.count({
      where: {
        company_id: company.id,
        approval_status: 'approved',
        closes_at: { [Op.gt]: now }
      }
    }),
    Internship.sum('positions', {
      where: {
        company_id: company.id,
        approval_status: 'approved'
      }
    }),
    postingIds.length
      ? Application.findAll({
        attributes: [
          'internship_id',
          'status',
          [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
        ],
        where: { internship_id: { [Op.in]: postingIds } },
        group: ['internship_id', 'status'],
        raw: true
      })
      : Promise.resolve([]),
    postingIds.length
      ? Application.findAll({
        where: { internship_id: { [Op.in]: postingIds } },
        include: [
          {
            model: User,
            as: 'student',
            attributes: ['id', 'name'],
            include: [{
              model: StudentProfile,
              as: 'studentProfile',
              attributes: ['program']
            }]
          },
          {
            model: Internship,
            as: 'internship',
            attributes: ['id', 'title']
          }
        ],
        order: [['id', 'DESC']],
        limit: 6
      })
      : Promise.resolve([])
  ]);

  const applicantsByPosting = new Map();
  let totalApplicants = 0;
  let shortlisted = 0;
  let selected = 0;
  let positionsFilled = 0;
  for (const row of applicationRows) {
    const count = Number(row.count);
    applicantsByPosting.set(
      row.internship_id,
      (applicantsByPosting.get(row.internship_id) || 0) + count
    );
    totalApplicants += count;
    if (row.status === 'Shortlisted') {
      shortlisted += count;
    }
    if (row.status === 'Selected') {
      selected += count;
      if (approvedPostingIds.includes(row.internship_id)) {
        positionsFilled += count;
      }
    }
  }

  return {
    activePostings,
    totalApplicants,
    shortlisted,
    selected,
    positionsFilled,
    positionsTotal: Number(positionsTotal) || 0,
    positionsAvailable: Math.max((Number(positionsTotal) || 0) - positionsFilled, 0),
    applicantsPerPosting: {
      labels: postings.map((posting) => posting.title),
      values: postings.map((posting) => applicantsByPosting.get(posting.id) || 0)
    },
    recentApplicants
  };
}

async function getOfficerStats() {
  const [totalStudents, totalEmployers, approvedPostings, totalApplications, studentsPlaced] = await Promise.all([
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

async function getOfficerCharts() {
  const weekExpression = Sequelize.literal(
    `date_trunc('week', ("Application"."snapshot"->>'submitted_at')::timestamptz)`
  );
  const [statusRows, selectedStudentRows, weeklyRows] = await Promise.all([
    Application.findAll({
      attributes: [
        'status',
        [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
      ],
      group: ['status'],
      raw: true
    }),
    Company.findAll({
      attributes: [
        'id',
        'name',
        [
          Sequelize.fn(
            'COUNT',
            Sequelize.fn('DISTINCT', Sequelize.col('internships.applications.student_id'))
          ),
          'count'
        ]
      ],
      include: [{
        model: Internship,
        as: 'internships',
        attributes: [],
        required: true,
        include: [{
          model: Application,
          as: 'applications',
          attributes: [],
          where: { status: 'Selected' },
          required: true
        }]
      }],
      group: [Sequelize.col('Company.id'), Sequelize.col('Company.name')],
      order: [[Sequelize.col('Company.name'), 'ASC']],
      raw: true
    }),
    Application.findAll({
      attributes: [
        [weekExpression, 'week'],
        [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
      ],
      where: Sequelize.literal(`"Application"."snapshot"->>'submitted_at' IS NOT NULL`),
      group: [weekExpression],
      order: [[weekExpression, 'ASC']],
      raw: true
    })
  ]);
  const counts = statusCountsFromRows(statusRows);
  const weeklyCounts = weeklyRows
    .map((row) => ({ week: formatWeek(row.week), count: Number(row.count) }))
    .filter((row) => row.week);

  return {
    applicationsPerStatus: statusChart(counts),
    selectedStudentsPerCompany: {
      labels: selectedStudentRows.map((row) => row.name),
      values: selectedStudentRows.map((row) => Number(row.count))
    },
    applicationsPerWeek: {
      labels: weeklyCounts.map((row) => row.week),
      values: weeklyCounts.map((row) => row.count)
    }
  };
}

/**
 * Load platform statistics, approval totals, and report charts for an officer.
 *
 * @returns {Promise<object>} Officer dashboard statistics and all three report chart series.
 */
async function getOfficerDashboardData() {
  const [stats, pendingCompanies, pendingInternships, charts] = await Promise.all([
    getOfficerStats(),
    Company.count({ where: { approval_status: 'pending' } }),
    Internship.count({ where: { approval_status: 'pending' } }),
    getOfficerCharts()
  ]);
  return {
    stats,
    pendingCompanies,
    pendingInternships,
    pendingApprovals: pendingCompanies + pendingInternships,
    ...charts
  };
}

/**
 * Load the officer report payload, including platform stats and chart datasets.
 *
 * @returns {Promise<object>} Report statistics and datasets.
 */
async function getOfficerReportData() {
  const dashboardData = await getOfficerDashboardData();
  return {
    stats: dashboardData.stats,
    applicationsPerStatus: dashboardData.applicationsPerStatus,
    selectedStudentsPerCompany: dashboardData.selectedStudentsPerCompany,
    applicationsPerWeek: dashboardData.applicationsPerWeek
  };
}

module.exports = {
  getEmployerDashboardData,
  getOfficerDashboardData,
  getOfficerReportData,
  getStudentDashboardData
};
