const {
  Application,
  Company,
  Interview,
  Internship,
  StudentProfile,
  User,
  sequelize
} = require('../src/models');
const { assertSafeDatabaseConnection } = require('../src/utils/databaseSafety');
const { ValidationError } = require('../src/errors/AppError');
const dashboardService = require('../src/services/dashboardService');

const tables = [
  '"notifications"',
  '"interviews"',
  '"status_history"',
  '"applications"',
  '"internships"',
  '"companies"',
  '"student_profiles"',
  '"users"'
];

async function clearDashboardData() {
  await assertSafeDatabaseConnection(sequelize, 'dashboard service test cleanup');
  await sequelize.query(`TRUNCATE TABLE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
}

async function createUser(name, role) {
  const suffix = `${role}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return User.create({
    name,
    email: `${suffix}@dashboard.test`,
    password_hash: 'test-password-hash',
    role
  });
}

async function createPosting(companyId, title, values = {}) {
  return Internship.create({
    company_id: companyId,
    title,
    description: `${title} description`,
    required_skills: ['JavaScript'],
    location: 'Remote',
    positions: values.positions || 1,
    closes_at: values.closesAt || new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    approval_status: values.approvalStatus || 'approved'
  });
}

async function createApplication(student, internship, status, submittedAt) {
  return Application.create({
    student_id: student.id,
    internship_id: internship.id,
    status,
    snapshot: {
      student_name: student.name,
      program: 'Computer Science',
      submitted_at: submittedAt
    }
  });
}

let fixture;

beforeAll(async () => {
  const databaseName = process.env.DB_NAME_TEST || 'internship_test';
  if (sequelize.config.database !== databaseName) {
    throw new Error('Dashboard service integration tests must use DB_NAME_TEST.');
  }
  await assertSafeDatabaseConnection(sequelize, 'dashboard service integration tests');
  await sequelize.authenticate();
  const existingTables = await sequelize.getQueryInterface().showAllTables();
  const missingTables = tables
    .map((table) => table.replaceAll('"', ''))
    .filter((table) => !existingTables.includes(table));
  if (missingTables.length) {
    throw new Error('Run the database migrations before running dashboard service tests.');
  }
});

beforeEach(async () => {
  await clearDashboardData();
  const [studentOne, studentTwo, employerOne, employerTwo, pendingEmployer] = await Promise.all([
    createUser('Student One', 'student'),
    createUser('Student Two', 'student'),
    createUser('Employer One', 'employer'),
    createUser('Employer Two', 'employer'),
    createUser('Pending Employer', 'employer')
  ]);
  const [companyOne, companyTwo] = await Promise.all([
    Company.create({
      user_id: employerOne.id,
      name: 'Northstar',
      approval_status: 'approved'
    }),
    Company.create({
      user_id: employerTwo.id,
      name: 'Greenfield',
      approval_status: 'approved'
    }),
    Company.create({
      user_id: pendingEmployer.id,
      name: 'Pending Company',
      approval_status: 'pending'
    })
  ]);
  const openOne = await createPosting(companyOne.id, 'Northstar Open', { positions: 2 });
  const pendingPosting = await createPosting(
    companyOne.id,
    'Northstar Pending',
    { approvalStatus: 'pending' }
  );
  const expiredOne = await createPosting(companyOne.id, 'Northstar Closed', {
    positions: 3,
    closesAt: new Date(Date.now() - 60_000)
  });
  const openTwo = await createPosting(companyTwo.id, 'Greenfield Open', { positions: 2 });
  const longDeadline = await createPosting(companyOne.id, 'Northstar Long Deadline', {
    closesAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
  });
  const [interviewApplication, , , otherEmployerSelected] =
    await Promise.all([
      createApplication(studentOne, openOne, 'Interview Scheduled', '2025-01-08T12:00:00.000Z'),
      createApplication(studentTwo, openOne, 'Selected', '2025-01-09T12:00:00.000Z'),
      createApplication(studentOne, pendingPosting, 'Shortlisted', '2025-01-10T12:00:00.000Z'),
      createApplication(studentOne, openTwo, 'Selected', '2025-01-15T12:00:00.000Z')
    ]);
  await Interview.create({
    application_id: interviewApplication.id,
    scheduled_at: new Date(Date.now() + 60 * 60 * 1000),
    location_or_link: 'Online meeting'
  });
  await Promise.all([
    StudentProfile.create({
      user_id: studentOne.id,
      program: 'Computer Science',
      semester: 5
    }),
    StudentProfile.create({
      user_id: studentTwo.id,
      program: 'Software Engineering',
      semester: 6
    })
  ]);

  fixture = {
    studentOne,
    studentTwo,
    employerOne,
    employerTwo,
    companyOne,
    companyTwo,
    openOne,
    pendingPosting,
    expiredOne,
    openTwo,
    longDeadline,
    interviewApplication,
    otherEmployerSelected
  };
});

afterEach(async () => {
  await clearDashboardData();
});

afterAll(async () => {
  await sequelize.close();
});

describe('dashboardService', () => {
  test('aggregates a student’s applications and returns only upcoming interviews and approved deadlines within seven days', async () => {
    const data = await dashboardService.getStudentDashboardData(fixture.studentOne.id);

    expect(data).toMatchObject({
      totalApplications: 3,
      activeApplications: 2,
      shortlisted: 1,
      interviews: 1,
      selected: 1
    });
    expect(data.applicationsByStatus.values).toEqual([0, 0, 1, 1, 1, 0, 0]);
    expect(data.upcomingInterviews).toHaveLength(1);
    expect(data.upcomingInterviews[0].application.id).toBe(fixture.interviewApplication.id);
    expect(data.closingSoon.map((internship) => internship.id).sort())
      .toEqual([fixture.openOne.id, fixture.openTwo.id].sort());
  });

  test('scopes employer counts, chart data, and recent applicants to each employer’s own postings', async () => {
    const [employerOneData, employerTwoData] = await Promise.all([
      dashboardService.getEmployerDashboardData(fixture.employerOne.id),
      dashboardService.getEmployerDashboardData(fixture.employerTwo.id)
    ]);

    expect(employerOneData).toMatchObject({
      activePostings: 2,
      totalApplicants: 3,
      shortlisted: 1,
      selected: 1,
      positionsFilled: 1,
      positionsTotal: 6,
      positionsAvailable: 5,
      applicantsPerPosting: {
        labels: [
          'Northstar Long Deadline',
          'Northstar Closed',
          'Northstar Pending',
          'Northstar Open'
        ],
        values: [0, 0, 1, 2]
      }
    });
    expect(employerOneData.recentApplicants).toHaveLength(3);
    expect(employerOneData.recentApplicants.every((application) => (
      [fixture.openOne.id, fixture.pendingPosting.id, fixture.expiredOne.id, fixture.longDeadline.id]
        .includes(application.internship_id)
    ))).toBe(true);

    expect(employerTwoData).toMatchObject({
      activePostings: 1,
      totalApplicants: 1,
      shortlisted: 0,
      selected: 1,
      positionsFilled: 1,
      positionsTotal: 2,
      positionsAvailable: 1,
      applicantsPerPosting: {
        labels: ['Greenfield Open'],
        values: [1]
      }
    });
    expect(employerTwoData.recentApplicants.map((application) => application.id))
      .toEqual([fixture.otherEmployerSelected.id]);
  });

  test('aggregates officer platform totals and charts from known dashboard fixtures', async () => {
    const data = await dashboardService.getOfficerDashboardData();

    expect(data.stats).toEqual({
      totalStudents: 2,
      totalEmployers: 3,
      approvedPostings: 4,
      totalApplications: 4,
      studentsPlaced: 2
    });
    expect(data).toMatchObject({
      pendingCompanies: 1,
      pendingInternships: 1,
      pendingApprovals: 2,
      applicationsPerStatus: {
        labels: expect.any(Array),
        values: [0, 0, 1, 1, 2, 0, 0]
      },
      selectedStudentsPerCompany: {
        labels: ['Greenfield', 'Northstar'],
        values: [1, 1]
      },
      applicationsPerWeek: {
        labels: ['2025-01-06', '2025-01-13'],
        values: [3, 1]
      }
    });
  });

  test('returns the officer report payload from the same aggregate data', async () => {
    const report = await dashboardService.getOfficerReportData();

    expect(report.stats.totalApplications).toBe(4);
    expect(report.applicationsPerStatus.values).toEqual([0, 0, 1, 1, 2, 0, 0]);
    expect(report.selectedStudentsPerCompany.values).toEqual([1, 1]);
    expect(report.applicationsPerWeek.values).toEqual([3, 1]);
  });

  test('rejects invalid role IDs', async () => {
    await expect(dashboardService.getStudentDashboardData(0))
      .rejects.toBeInstanceOf(ValidationError);
    await expect(dashboardService.getEmployerDashboardData(-1))
      .rejects.toBeInstanceOf(ValidationError);
  });
});
