jest.mock('../src/services/authService', () => ({
  authenticateUser: jest.fn()
}));

const session = require('express-session');
const request = require('supertest');
const app = require('../src/app');
const authService = require('../src/services/authService');
const {
  Application,
  Company,
  Interview,
  Internship,
  Notification,
  StatusHistory,
  User,
  sequelize
} = require('../src/models');
const { assertSafeDatabaseConnection } = require('../src/utils/databaseSafety');

let employer;
let otherEmployer;
let student;
let company;
let internship;
let agent;

async function clearTestData() {
  await assertSafeDatabaseConnection(sequelize, 'employer route test cleanup');
  await sequelize.query(
    'TRUNCATE TABLE notifications, interviews, status_history, applications, '
      + 'student_profiles, internships, companies, users RESTART IDENTITY CASCADE'
  );
}

async function loginAs(user) {
  authService.authenticateUser.mockResolvedValue({
    id: user.id,
    name: user.name,
    role: user.role
  });
  const employerAgent = request.agent(app.createApp({
    sessionStore: new session.MemoryStore()
  }));
  await employerAgent
    .post('/login')
    .type('form')
    .send({ email: user.email, password: 'valid123' })
    .expect(302);
  return employerAgent;
}

async function createApplication(status) {
  return Application.create({
    student_id: student.id,
    internship_id: internship.id,
    status,
    snapshot: {
      student_name: student.name,
      email: student.email,
      program: 'Computer Science',
      semester: 6,
      cgpa: 3.7,
      skills: ['Node.js'],
      phone: '555-0100',
      cv_original_name: 'resume.pdf',
      submitted_at: new Date().toISOString()
    }
  });
}

beforeAll(async () => {
  await sequelize.authenticate();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await clearTestData();

  employer = await User.create({
    name: 'Employer One',
    email: 'employer-one@example.test',
    password_hash: 'test-hash',
    role: 'employer'
  });
  otherEmployer = await User.create({
    name: 'Employer Two',
    email: 'employer-two@example.test',
    password_hash: 'test-hash',
    role: 'employer'
  });
  student = await User.create({
    name: 'Student One',
    email: 'student-one@example.test',
    password_hash: 'test-hash',
    role: 'student'
  });
  company = await Company.create({
    user_id: employer.id,
    name: 'Example Company',
    approval_status: 'approved'
  });
  internship = await Internship.create({
    company_id: company.id,
    title: 'Software Intern',
    description: 'Help build software.',
    required_skills: ['Node.js'],
    location: 'Remote',
    positions: 2,
    closes_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
    approval_status: 'approved'
  });
  agent = await loginAs(employer);
});

afterAll(async () => {
  await clearTestData();
  await app.close();
});

describe('employer routes', () => {
  test('validates the applicant page query', async () => {
    await agent
      .get(`/employer/postings/${internship.id}/applicants?page=0`)
      .expect(302)
      .expect('Location', `/employer/postings/${internship.id}/applicants`);
  });

  test('renders company, dashboard, posting, applicant, and application pages', async () => {
    await agent
      .get('/employer/company')
      .expect(200)
      .expect(/Company status: Approved/);
    await agent
      .get('/employer/dashboard')
      .expect(200)
      .expect(/Applicants per posting/)
      .expect(/Software Intern/)
      .expect(/Recent applicants/)
      .expect(/No applicants yet/);
    await agent
      .get('/employer/postings')
      .expect(200)
      .expect(/Software Intern/)
      .expect(/Applicants/);
    await agent
      .get('/employer/postings/new')
      .expect(200)
      .expect(/Submit for approval/);

    const application = await createApplication('Submitted');
    await agent
      .get(`/employer/postings/${internship.id}/applicants`)
      .expect(200)
      .expect(/Student One/)
      .expect(/Computer Science/);
    await agent
      .get(`/employer/applications/${application.id}`)
      .expect(200)
      .expect(/Submitted profile snapshot/)
      .expect(/Student One/);
  });

  test('another employer receives 403 for a posting edit and its applicants', async () => {
    const otherAgent = await loginAs(otherEmployer);

    await otherAgent.get(`/employer/postings/${internship.id}/edit`).expect(403);
    await otherAgent.get(`/employer/postings/${internship.id}/applicants`).expect(403);
  });

  test('rejects interviews scheduled in the past', async () => {
    const application = await createApplication('Shortlisted');
    const scheduledAt = new Date(Date.now() - 60_000).toISOString();

    await agent
      .post(`/employer/applications/${application.id}/interview`)
      .type('form')
      .send({ scheduledAt, locationOrLink: 'Online meeting', notes: '' })
      .expect(302)
      .expect('Location', `/employer/applications/${application.id}`);

    await agent
      .get(`/employer/applications/${application.id}`)
      .expect(200)
      .expect(/interview date and time must be in the future/i);
    await expect(Interview.count({ where: { application_id: application.id } })).resolves.toBe(0);
    await expect(Application.findByPk(application.id).then((record) => record.status))
      .resolves.toBe('Shortlisted');
  });

  test('requires a shortlisted application before scheduling an interview', async () => {
    const application = await createApplication('Submitted');
    const scheduledAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    await agent
      .post(`/employer/applications/${application.id}/interview`)
      .type('form')
      .send({ scheduledAt, locationOrLink: 'Online meeting', notes: '' })
      .expect(302);

    await agent
      .get(`/employer/applications/${application.id}`)
      .expect(200)
      .expect(/only be scheduled for a shortlisted application/i);
    await expect(Interview.count({ where: { application_id: application.id } })).resolves.toBe(0);
    await expect(Application.findByPk(application.id).then((record) => record.status))
      .resolves.toBe('Submitted');
  });

  test('schedules and reschedules an interview in the same status/history flow', async () => {
    const application = await createApplication('Shortlisted');
    const firstScheduledAt = new Date(Date.now() + 60 * 60 * 1000);

    await agent
      .post(`/employer/applications/${application.id}/interview`)
      .type('form')
      .send({
        scheduledAt: firstScheduledAt.toISOString(),
        locationOrLink: 'Online meeting',
        notes: 'Bring a portfolio.'
      })
      .expect(302);

    const savedApplication = await Application.findByPk(application.id);
    expect(savedApplication.status).toBe('Interview Scheduled');
    const firstInterview = await Interview.findOne({
      where: { application_id: application.id }
    });
    expect(firstInterview.scheduled_at.toISOString()).toBe(firstScheduledAt.toISOString());
    expect(firstInterview.location_or_link).toBe('Online meeting');

    const historyAfterSchedule = await StatusHistory.findAll({
      where: { application_id: application.id },
      order: [['created_at', 'ASC']]
    });
    expect(historyAfterSchedule).toHaveLength(1);
    expect(historyAfterSchedule[0]).toMatchObject({
      from_status: 'Shortlisted',
      to_status: 'Interview Scheduled',
      actor_id: employer.id
    });
    await expect(Notification.count({ where: { user_id: student.id } })).resolves.toBe(1);

    const rescheduledAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await agent
      .post(`/employer/applications/${application.id}/interview`)
      .type('form')
      .send({
        scheduledAt: rescheduledAt.toISOString(),
        locationOrLink: 'Office, Room 4',
        notes: 'Rescheduled.'
      })
      .expect(302);

    const rescheduledInterview = await Interview.findOne({
      where: { application_id: application.id }
    });
    expect(rescheduledInterview.id).toBe(firstInterview.id);
    expect(rescheduledInterview.scheduled_at.toISOString()).toBe(rescheduledAt.toISOString());
    expect(rescheduledInterview.location_or_link).toBe('Office, Room 4');
    await expect(StatusHistory.count({ where: { application_id: application.id } }))
      .resolves.toBe(1);
    await expect(Notification.count({ where: { user_id: student.id } })).resolves.toBe(2);
  });
});
