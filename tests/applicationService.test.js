const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const {
  Application,
  Company,
  Internship,
  Notification,
  sequelize,
  StatusHistory,
  StudentProfile,
  User
} = require('../src/models');
const { assertSafeDatabaseConnection } = require('../src/utils/databaseSafety');
const { ConflictError, ForbiddenError, ValidationError } = require('../src/errors/AppError');
const applicationService = require('../src/services/applicationService');

const projectRoot = path.resolve(__dirname, '..');
const snapshotsRoot = path.join(projectRoot, 'uploads', 'snapshots');
const applicationTables = [
  '"notifications"',
  '"interviews"',
  '"status_history"',
  '"applications"',
  '"internships"',
  '"companies"',
  '"student_profiles"',
  '"users"'
];
let temporaryDirectories = [];

async function truncateApplicationTables() {
  await assertSafeDatabaseConnection(sequelize, 'application service test cleanup');
  await sequelize.query(
    `TRUNCATE TABLE ${applicationTables.join(', ')} RESTART IDENTITY CASCADE`
  );
}

async function createUser(name, role) {
  return User.create({
    name,
    email: `${role}-${randomUUID()}@example.test`,
    password_hash: 'test-password-hash',
    role
  });
}

async function createStudent(name = 'Test Student', overrides = {}) {
  const user = await createUser(name, 'student');
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'internship-tracker-'));
  temporaryDirectories.push(directory);
  const cvFilePath = path.join(directory, 'resume.pdf');
  await fs.writeFile(cvFilePath, overrides.cvContents || 'original CV contents');
  const profile = await StudentProfile.create({
    user_id: user.id,
    program: 'Computer Science',
    semester: 6,
    cgpa: 3.75,
    skills: ['Node.js', 'PostgreSQL'],
    phone: '555-0100',
    cv_path: cvFilePath,
    cv_original_name: 'resume.pdf',
    ...overrides.profile
  });

  return { user, profile, cvFilePath };
}

async function createScenario({
  internshipApprovalStatus = 'approved',
  companyApprovalStatus = 'approved',
  positions = 3,
  closesAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
} = {}) {
  const employer = await createUser('Test Employer', 'employer');
  const company = await Company.create({
    user_id: employer.id,
    name: `Test Company ${employer.id}`,
    approval_status: companyApprovalStatus
  });
  const internship = await Internship.create({
    company_id: company.id,
    title: 'Test Internship',
    description: 'A test internship.',
    required_skills: ['Node.js'],
    location: 'Remote',
    positions,
    closes_at: closesAt,
    approval_status: internshipApprovalStatus
  });
  const student = await createStudent();

  return { employer, company, internship, student };
}

async function createApplicationAtInterviewScheduled(studentId, internshipId, employerId) {
  const application = await Application.create({
    student_id: studentId,
    internship_id: internshipId,
    status: 'Interview Scheduled',
    snapshot: { student_name: 'Test Student' }
  });
  await StatusHistory.create({
    application_id: application.id,
    from_status: 'Shortlisted',
    to_status: 'Interview Scheduled',
    actor_id: employerId
  });
  return application;
}

beforeAll(async () => {
  if (sequelize.config.database !== 'internship_test') {
    throw new Error('Application service integration tests require the internship_test database.');
  }
  await sequelize.authenticate();

  const tables = await sequelize.getQueryInterface().showAllTables();
  const missingTables = applicationTables
    .map((table) => table.replaceAll('"', ''))
    .filter((table) => !tables.includes(table));
  if (missingTables.length > 0) {
    throw new Error('Run the database migrations before running application service tests.');
  }
});

beforeEach(async () => {
  temporaryDirectories = [];
  await truncateApplicationTables();
});

afterEach(async () => {
  jest.useRealTimers();
  try {
    const applications = await Application.findAll({
      attributes: ['cv_snapshot_path'],
      where: { cv_snapshot_path: { [Op.ne]: null } }
    });

    for (const application of applications) {
      const snapshotPath = path.resolve(projectRoot, application.cv_snapshot_path);
      const relativePath = path.relative(snapshotsRoot, snapshotPath);
      if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        throw new Error('Refusing to remove a snapshot file outside the test snapshots directory.');
      }
      await fs.rm(snapshotPath, { force: true });
    }
  } finally {
    try {
      await truncateApplicationTables();
    } finally {
      await Promise.all(temporaryDirectories.map((directory) => (
        fs.rm(directory, { recursive: true, force: true })
      )));
    }
  }
});

afterAll(async () => {
  await sequelize.close();
});

describe('applicationService.submitApplication', () => {
  test('creates an application, profile snapshot, copied CV, and initial history', async () => {
    const { employer, internship, student } = await createScenario();

    const application = await applicationService.submitApplication(
      student.user.id,
      internship.id
    );

    expect(application.status).toBe('Submitted');
    expect(application.cv_snapshot_path).toMatch(
      new RegExp(`^uploads/snapshots/${application.id}-resume\\.pdf$`)
    );
    expect(application.snapshot).toMatchObject({
      student_name: student.user.name,
      email: student.user.email,
      program: 'Computer Science',
      semester: 6,
      cv_original_name: 'resume.pdf'
    });
    const history = await StatusHistory.findAll({
      where: { application_id: application.id }
    });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      from_status: null,
      to_status: 'Submitted',
      actor_id: student.user.id
    });
    await expect(Notification.findOne({
      where: { user_id: employer.id }
    })).resolves.toMatchObject({
      message: `New application received for ${internship.title}.`,
      link: `/employer/applications/${application.id}`
    });
  });

  test('rejects a duplicate application with ConflictError', async () => {
    const { internship, student } = await createScenario();
    await applicationService.submitApplication(student.user.id, internship.id);

    await expect(applicationService.submitApplication(student.user.id, internship.id))
      .rejects.toBeInstanceOf(ConflictError);
  });

  test('enforces the exact closing-time boundary', async () => {
    const closesAt = new Date('2035-01-01T12:00:00.000Z');
    const { internship, student } = await createScenario({ closesAt });
    const atDeadline = await createStudent('At Deadline');
    const afterDeadline = await createStudent('After Deadline');

    jest.useFakeTimers({
      doNotFake: ['nextTick', 'setImmediate', 'setTimeout'],
      now: new Date(closesAt.getTime() - 1000)
    });
    const successfulApplication = await applicationService.submitApplication(
      student.user.id,
      internship.id
    );
    expect(successfulApplication.status).toBe('Submitted');

    jest.setSystemTime(closesAt);
    await expect(applicationService.submitApplication(atDeadline.user.id, internship.id))
      .rejects.toBeInstanceOf(ValidationError);

    jest.setSystemTime(new Date(closesAt.getTime() + 1000));
    await expect(applicationService.submitApplication(afterDeadline.user.id, internship.id))
      .rejects.toBeInstanceOf(ValidationError);

  });

  test.each([
    ['unapproved internship', { internshipApprovalStatus: 'pending' }],
    ['unapproved company', { companyApprovalStatus: 'pending' }]
  ])('rejects an application for an %s', async (_label, options) => {
    const { internship, student } = await createScenario(options);

    await expect(applicationService.submitApplication(student.user.id, internship.id))
      .rejects.toBeInstanceOf(ValidationError);
  });

  test('rejects a submission when the student has no CV', async () => {
    const { internship, student } = await createScenario();
    await student.profile.update({ cv_path: null });

    await expect(applicationService.submitApplication(student.user.id, internship.id))
      .rejects.toBeInstanceOf(ValidationError);
  });
});

describe('applicationService.changeStatus', () => {
  test('creates a student notification row when a status change commits', async () => {
    const { employer, internship, student } = await createScenario();
    const application = await applicationService.submitApplication(
      student.user.id,
      internship.id
    );

    const reviewedApplication = await applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      application.id,
      'Under Review'
    );
    expect(reviewedApplication.status).toBe('Under Review');
    await expect(StatusHistory.findOne({
      where: {
        application_id: application.id,
        to_status: 'Under Review'
      }
    })).resolves.toMatchObject({
      from_status: 'Submitted',
      actor_id: employer.id
    });

    await expect(Notification.findOne({
      where: {
        user_id: student.user.id,
        message: 'Your application status has been updated to Under Review.'
      }
    })).resolves.toMatchObject({
      link: `/student/applications/${application.id}`
    });
  });

  test('forbids a different employer from changing the application status', async () => {
    const { internship, student } = await createScenario();
    const application = await applicationService.submitApplication(
      student.user.id,
      internship.id
    );
    const otherEmployer = await createUser('Other Employer', 'employer');
    await Company.create({
      user_id: otherEmployer.id,
      name: 'Other Employer Company',
      approval_status: 'approved'
    });

    await expect(applicationService.changeStatus(
      { id: otherEmployer.id, role: 'employer' },
      application.id,
      'Under Review'
    )).rejects.toBeInstanceOf(ForbiddenError);
  });

  test('rejects an invalid Submitted to Selected transition', async () => {
    const { employer, internship, student } = await createScenario();
    const application = await applicationService.submitApplication(
      student.user.id,
      internship.id
    );

    await expect(applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      application.id,
      'Selected'
    )).rejects.toBeInstanceOf(ValidationError);
  });

  test('allows students to withdraw their own application but not change other statuses or withdraw another application', async () => {
    const { employer, internship, student } = await createScenario();
    const application = await applicationService.submitApplication(
      student.user.id,
      internship.id
    );
    const otherStudent = await createStudent('Other Student');

    await expect(applicationService.changeStatus(
      { id: student.user.id, role: 'student' },
      application.id,
      'Under Review'
    )).rejects.toBeInstanceOf(ForbiddenError);

    const withdrawnApplication = await applicationService.changeStatus(
      { id: student.user.id, role: 'student' },
      application.id,
      'Withdrawn'
    );
    expect(withdrawnApplication.status).toBe('Withdrawn');
    await expect(Notification.count({
      where: { user_id: employer.id }
    })).resolves.toBe(2);

    await expect(applicationService.changeStatus(
      { id: otherStudent.user.id, role: 'student' },
      application.id,
      'Withdrawn'
    )).rejects.toBeInstanceOf(ForbiddenError);
  });

  test('does not allow a final status to change again', async () => {
    const { employer, internship, student } = await createScenario();
    const selectedApplication = await applicationService.submitApplication(
      student.user.id,
      internship.id
    );
    const rejectedStudent = await createStudent('Rejected Student');
    const rejectedApplication = await applicationService.submitApplication(
      rejectedStudent.user.id,
      internship.id
    );
    const withdrawnStudent = await createStudent('Withdrawn Student');
    const withdrawnApplication = await applicationService.submitApplication(
      withdrawnStudent.user.id,
      internship.id
    );

    await applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      selectedApplication.id,
      'Under Review'
    );
    await applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      selectedApplication.id,
      'Shortlisted'
    );
    await applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      selectedApplication.id,
      'Interview Scheduled'
    );
    await applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      selectedApplication.id,
      'Selected'
    );
    await applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      rejectedApplication.id,
      'Rejected'
    );
    await applicationService.changeStatus(
      { id: withdrawnStudent.user.id, role: 'student' },
      withdrawnApplication.id,
      'Withdrawn'
    );

    await expect(applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      selectedApplication.id,
      'Under Review'
    )).rejects.toBeInstanceOf(ValidationError);
    await expect(applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      rejectedApplication.id,
      'Under Review'
    )).rejects.toBeInstanceOf(ValidationError);
    await expect(applicationService.changeStatus(
      { id: withdrawnStudent.user.id, role: 'student' },
      withdrawnApplication.id,
      'Withdrawn'
    )).rejects.toBeInstanceOf(ValidationError);
  });

  test('enforces selection capacity when several applications are selected concurrently', async () => {
    const { employer, internship } = await createScenario({ positions: 2 });
    const applications = [];

    for (let index = 0; index < 5; index += 1) {
      const student = await createStudent(`Capacity Student ${index + 1}`);
      applications.push(await createApplicationAtInterviewScheduled(
        student.user.id,
        internship.id,
        employer.id
      ));
    }

    const results = await Promise.allSettled(applications.map((application) => (
      applicationService.changeStatus(
        { id: employer.id, role: 'employer' },
        application.id,
        'Selected'
      )
    )));
    const successes = results.filter((result) => result.status === 'fulfilled');
    const failures = results.filter((result) => result.status === 'rejected');

    expect(successes).toHaveLength(2);
    expect(failures).toHaveLength(3);
    expect(failures.every((result) => result.reason instanceof ConflictError)).toBe(true);
    await expect(Application.count({
      where: { internship_id: internship.id, status: 'Selected' }
    })).resolves.toBe(2);
  });

  test('appends history entries in order with the correct actors', async () => {
    const { employer, internship, student } = await createScenario();
    const application = await applicationService.submitApplication(
      student.user.id,
      internship.id
    );

    await applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      application.id,
      'Under Review'
    );
    await applicationService.changeStatus(
      { id: employer.id, role: 'employer' },
      application.id,
      'Shortlisted'
    );
    await applicationService.changeStatus(
      { id: student.user.id, role: 'student' },
      application.id,
      'Withdrawn'
    );

    const history = await applicationService.getApplicationHistory(application.id);
    expect(history.map(({ from_status, to_status, actor_id }) => ({
      from_status,
      to_status,
      actor_id
    }))).toEqual([
      { from_status: null, to_status: 'Submitted', actor_id: student.user.id },
      { from_status: 'Submitted', to_status: 'Under Review', actor_id: employer.id },
      { from_status: 'Under Review', to_status: 'Shortlisted', actor_id: employer.id },
      { from_status: 'Shortlisted', to_status: 'Withdrawn', actor_id: student.user.id }
    ]);
    expect(history.every((item, index) => (
      index === 0 || history[index - 1].created_at <= item.created_at
    ))).toBe(true);
  });
});

describe('application snapshot immutability', () => {
  test('profile and CV edits after submission do not change the stored snapshot', async () => {
    const { internship, student } = await createScenario();
    const application = await applicationService.submitApplication(
      student.user.id,
      internship.id
    );
    const originalSnapshot = structuredClone(application.snapshot);
    const copiedCvPath = path.resolve(projectRoot, application.cv_snapshot_path);

    await student.user.update({
      name: 'Updated Student',
      email: `updated-${randomUUID()}@example.test`
    });
    await student.profile.update({
      program: 'Updated Program',
      semester: 8,
      cgpa: 4.0,
      skills: ['Updated skill'],
      phone: '555-0199',
      cv_original_name: 'updated-resume.pdf'
    });
    await fs.writeFile(student.cvFilePath, 'updated CV contents');

    const reloadedApplication = await Application.findByPk(application.id);
    expect(reloadedApplication.snapshot).toEqual(originalSnapshot);
    await expect(fs.readFile(copiedCvPath, 'utf8')).resolves.toBe('original CV contents');
  });
});
