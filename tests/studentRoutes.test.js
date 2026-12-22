jest.mock('../src/services/authService', () => ({
  authenticateUser: jest.fn()
}));

const fs = require('fs/promises');
const path = require('path');
const session = require('express-session');
const request = require('supertest');
const app = require('../src/app');
const authService = require('../src/services/authService');
const {
  Application,
  Company,
  Internship,
  StudentProfile,
  User,
  sequelize
} = require('../src/models');
const { assertSafeDatabaseConnection } = require('../src/utils/databaseSafety');

const projectRoot = path.resolve(__dirname, '..');
let student;
let otherStudent;
let employer;
let company;
let internship;
let agent;

async function removeStoredFiles() {
  const [profiles, applications] = await Promise.all([
    StudentProfile.findAll({ attributes: ['cv_path'] }),
    Application.findAll({ attributes: ['cv_snapshot_path'] })
  ]);
  const allowedRoots = [
    path.resolve(projectRoot, 'uploads', 'cvs'),
    path.resolve(projectRoot, 'uploads', 'snapshots')
  ];
  const storedPaths = [
    ...profiles.map((profile) => profile.cv_path),
    ...applications.map((application) => application.cv_snapshot_path)
  ];
  for (const storedPath of storedPaths) {
    if (!storedPath) {
      continue;
    }
    const filePath = path.resolve(projectRoot, storedPath);
    const safeRoot = allowedRoots.find((root) => {
      const relativePath = path.relative(root, filePath);
      return relativePath && !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
    });
    if (safeRoot) {
      await fs.unlink(filePath).catch((error) => {
        if (error.code !== 'ENOENT') {
          throw error;
        }
      });
    }
  }
}

async function clearTestData() {
  await assertSafeDatabaseConnection(sequelize, 'student route test cleanup');
  await removeStoredFiles();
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
  const userAgent = request.agent(app.createApp({
    sessionStore: new session.MemoryStore()
  }));
  await userAgent
    .post('/login')
    .type('form')
    .send({ email: user.email, password: 'valid123' })
    .expect(302);
  return userAgent;
}

async function createInternship(companyId, data = {}) {
  return Internship.create({
    company_id: companyId,
    title: data.title || 'Software Intern',
    description: data.description || 'Build software with the engineering team.',
    required_skills: data.required_skills || ['Node.js', 'SQL'],
    location: data.location || 'Remote',
    positions: data.positions || 2,
    closes_at: data.closes_at || new Date(Date.now() + 24 * 60 * 60 * 1000),
    approval_status: data.approval_status || 'approved'
  });
}

async function uploadProfileCv(userAgent, filename = 'resume.pdf') {
  await userAgent
    .post('/student/profile')
    .field('program', 'Computer Science')
    .field('semester', '5')
    .field('cgpa', '3.50')
    .field('skills', 'Node.js, SQL')
    .field('phone', '555-0100')
    .attach('cv', Buffer.from('%PDF-1.7\nstudent resume'), {
      filename,
      contentType: 'application/pdf'
    })
    .expect(302)
    .expect('Location', '/student/profile');
}

beforeAll(async () => {
  await sequelize.authenticate();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await clearTestData();

  student = await User.create({
    name: 'Student One',
    email: 'student-one@example.test',
    password_hash: 'test-hash',
    role: 'student'
  });
  otherStudent = await User.create({
    name: 'Student Two',
    email: 'student-two@example.test',
    password_hash: 'test-hash',
    role: 'student'
  });
  employer = await User.create({
    name: 'Employer One',
    email: 'employer-one@example.test',
    password_hash: 'test-hash',
    role: 'employer'
  });
  await StudentProfile.create({ user_id: student.id });
  await StudentProfile.create({ user_id: otherStudent.id });
  company = await Company.create({
    user_id: employer.id,
    name: 'Northstar',
    description: 'A software company.',
    website: 'https://northstar.example.edu',
    approval_status: 'approved'
  });
  internship = await createInternship(company.id);
  agent = await loginAs(student);
});

afterAll(async () => {
  await clearTestData();
  await app.close();
});

describe('student routes', () => {
  test('validates the student application page query', async () => {
    await agent
      .get('/student/applications?page=0')
      .expect(302)
      .expect('Location', '/student/applications');
  });

  test('requires the student role for student pages', async () => {
    const employerAgent = await loginAs(employer);
    await employerAgent.get('/student/profile').expect(403);
  });

  test('renders the student dashboard and profile completion form', async () => {
    await agent
      .get('/student/dashboard')
      .expect(200)
      .expect(/Applications by status/)
      .expect(/Closing soon/)
      .expect(/No applications yet/)
      .expect(/No upcoming interviews/)
      .expect(/Software Intern/);
    await agent
      .get('/student/profile')
      .expect(200)
      .expect(/Profile completeness/)
      .expect(/PDF only, up to 2 MB/);
    await agent
      .get(`/student/internships/${internship.id}`)
      .expect(200)
      .expect(/Complete your program and semester/)
      .expect(/Upload a PDF CV/);
  });

  test('browse search excludes unapproved and expired postings and applies filters', async () => {
    const secondEmployer = await User.create({
      name: 'Employer Two',
      email: 'employer-two@example.test',
      password_hash: 'test-hash',
      role: 'employer'
    });
    const pendingCompany = await Company.create({
      user_id: secondEmployer.id,
      name: 'Pending Company',
      approval_status: 'pending'
    });
    await createInternship(company.id, {
      title: 'Unapproved Internship',
      approval_status: 'pending'
    });
    const expiredInternship = await createInternship(company.id, {
      title: 'Expired Internship',
      closes_at: new Date(Date.now() - 60_000)
    });
    await createInternship(pendingCompany.id, { title: 'Unapproved Company Role' });
    await createInternship(company.id, {
      title: 'Design Internship',
      required_skills: ['Figma'],
      location: 'On-site'
    });

    await agent
      .get('/student/internships/search?q=Northstar&location=Remote&skill=Node.js&sort=closing&page=1')
      .expect(200)
      .expect('Content-Type', /json/)
      .expect((response) => {
        expect(response.body.total).toBe(1);
        expect(response.body.internships.map((item) => item.title)).toEqual(['Software Intern']);
      });
    await agent
      .get('/student/internships?q=Northstar&location=Remote&skill=Node.js&sort=closing&page=1')
      .expect(200)
      .expect(/Software Intern/)
      .expect(/Any location/)
      .expect(/Closing soon/);
    await agent
      .get(`/student/internships/${expiredInternship.id}`)
      .expect(200)
      .expect(/application deadline has passed/);
    await agent
      .get('/student/internships/search?q=Unapproved%20Company%20Role')
      .expect(200)
      .expect((response) => {
        expect(response.body.total).toBe(0);
      });
  });

  test('rejects CV uploads with a non-PDF extension or size over 2 MB', async () => {
    await agent
      .post('/student/profile')
      .attach('cv', Buffer.from('not a PDF'), {
        filename: 'resume.txt',
        contentType: 'text/plain'
      })
      .redirects(1)
      .expect(200)
      .expect(/Upload a PDF file/);

    await agent
      .post('/student/profile')
      .attach('cv', Buffer.from('not a PDF document'), {
        filename: 'spoofed.pdf',
        contentType: 'application/pdf'
      })
      .redirects(1)
      .expect(200)
      .expect(/not a valid PDF/);

    await agent
      .post('/student/profile')
      .attach('cv', Buffer.alloc((2 * 1024 * 1024) + 1, 65), {
        filename: 'large.pdf',
        contentType: 'application/pdf'
      })
      .redirects(1)
      .expect(200)
      .expect(/no larger than 2 MB/);
  });

  test('a student cannot open another student application', async () => {
    const application = await Application.create({
      student_id: otherStudent.id,
      internship_id: internship.id,
      status: 'Submitted',
      snapshot: { student_name: otherStudent.name, submitted_at: new Date().toISOString() }
    });

    await agent.get(`/student/applications/${application.id}`).expect(404);
  });

  test('supports applying, tracking status history, and withdrawing', async () => {
    await uploadProfileCv(agent);
    await agent
      .get('/student/profile')
      .expect(200)
      .expect(/resume\.pdf/)
      .expect(/student\/profile\/cv/);
    await agent
      .get('/student/profile/cv')
      .expect(200)
      .expect('Content-Type', /application\/pdf/);
    const firstProfile = await StudentProfile.findOne({ where: { user_id: student.id } });
    const firstCvPath = path.resolve(projectRoot, firstProfile.cv_path);
    await uploadProfileCv(agent, 'replacement-resume.pdf');
    await expect(fs.access(firstCvPath)).rejects.toMatchObject({ code: 'ENOENT' });
    const updatedProfile = await StudentProfile.findOne({ where: { user_id: student.id } });
    expect(updatedProfile.cv_original_name).toBe('replacement-resume.pdf');

    await agent
      .get(`/student/internships/${internship.id}`)
      .expect(200)
      .expect(/Apply now/);

    await agent
      .post(`/student/internships/${internship.id}/apply`)
      .expect(302)
      .expect('Location', '/student/applications');
    let application = await Application.findOne({
      where: { student_id: student.id, internship_id: internship.id }
    });
    expect(application.status).toBe('Submitted');
    expect(application.cv_snapshot_path).toMatch(/^uploads\/snapshots\//);
    expect(application.snapshot).toMatchObject({
      student_name: student.name,
      program: 'Computer Science',
      semester: 5,
      skills: ['Node.js', 'SQL'],
      cv_original_name: 'replacement-resume.pdf'
    });
    await agent
      .get(`/student/internships/${internship.id}`)
      .expect(200)
      .expect(/already applied to this internship/);

    await agent
      .get('/student/applications')
      .expect(200)
      .expect(/Software Intern/)
      .expect(/Application submitted/)
      .expect(/Student One/);

    await agent
      .post(`/student/applications/${application.id}/withdraw`)
      .expect(302)
      .expect('Location', '/student/applications');
    application = await Application.findByPk(application.id);
    expect(application.status).toBe('Withdrawn');
    await agent
      .get(`/student/applications/${application.id}`)
      .expect(200)
      .expect(/Withdrawn/)
      .expect(/Status timeline/);
  });
});
