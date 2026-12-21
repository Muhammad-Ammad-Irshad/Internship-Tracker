jest.mock('fs/promises', () => ({
  access: jest.fn().mockResolvedValue(),
  open: jest.fn(),
  unlink: jest.fn().mockResolvedValue()
}));

jest.mock('../src/models', () => ({
  Application: {
    findAll: jest.fn(),
    findByPk: jest.fn()
  },
  Company: {},
  Interview: {},
  Internship: { findAll: jest.fn() },
  StatusHistory: {},
  StudentProfile: { findOne: jest.fn() },
  User: {},
  sequelize: { transaction: jest.fn() }
}));

jest.mock('../src/services/applicationService', () => ({
  changeStatus: jest.fn(),
  submitApplication: jest.fn()
}));

const fs = require('fs/promises');
const path = require('path');
const { Application, Internship, StudentProfile, sequelize } = require('../src/models');
const applicationService = require('../src/services/applicationService');
const { NotFoundError, ValidationError } = require('../src/errors/AppError');
const studentService = require('../src/services/studentService');

const transaction = { LOCK: { UPDATE: 'UPDATE' } };
const projectRoot = path.resolve(__dirname, '..');

function applicationRecord(values) {
  return {
    ...values,
    get: jest.fn(() => values)
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  sequelize.transaction.mockImplementation(async (callback) => callback(transaction));
});

test('getProfile returns a profile with completion progress', async () => {
  const profile = {
    program: 'Computer Science',
    semester: 5,
    cgpa: '3.50',
    skills: ['Node.js'],
    phone: '555-0100',
    cv_path: 'uploads/cvs/student.pdf'
  };
  StudentProfile.findOne.mockResolvedValue(profile);

  await expect(studentService.getProfile(12)).resolves.toEqual({
    profile,
    completion: { percent: 100, completed: 6, total: 6 }
  });
});

test('updateProfile saves normalized profile values in a transaction', async () => {
  const profile = {
    program: null,
    semester: null,
    cgpa: null,
    skills: [],
    phone: null,
    update: jest.fn(async function update(values) {
      Object.assign(this, values);
      return this;
    })
  };
  StudentProfile.findOne.mockResolvedValue(profile);

  const result = await studentService.updateProfile(12, {
    program: '  Computer Science ',
    semester: '5',
    cgpa: '0',
    skills: 'Node.js, SQL, Node.js',
    phone: ' 555-0100 '
  });

  expect(profile.update).toHaveBeenCalledWith({
    program: 'Computer Science',
    semester: 5,
    cgpa: 0,
    skills: ['Node.js', 'SQL'],
    phone: '555-0100'
  }, { transaction });
  expect(result.completion).toEqual({ percent: 83, completed: 5, total: 6 });
});

test('updateProfile rejects CGPA outside the supported range and removes a new upload', async () => {
  const uploadedFile = {
    path: path.join(projectRoot, 'uploads', 'cvs', 'rejected.pdf')
  };

  await expect(studentService.updateProfile(12, { cgpa: '4.1' }, uploadedFile))
    .rejects.toBeInstanceOf(ValidationError);
  expect(fs.unlink).toHaveBeenCalledWith(uploadedFile.path);
});

test('getCvDownload resolves the student-owned CV under uploads/cvs', async () => {
  StudentProfile.findOne.mockResolvedValue({
    program: 'Computer Science',
    semester: 5,
    cgpa: 3.5,
    skills: [],
    phone: null,
    cv_path: 'uploads/cvs/student.pdf',
    cv_original_name: 'my-resume.pdf'
  });

  await expect(studentService.getCvDownload(12)).resolves.toEqual({
    filePath: path.join(projectRoot, 'uploads', 'cvs', 'student.pdf'),
    downloadName: 'my-resume.pdf'
  });
});

test('getApplications returns application history and withdrawal availability', async () => {
  Application.findAll.mockResolvedValue([
    applicationRecord({ id: 2, status: 'Submitted', statusHistory: [], interviews: [] }),
    applicationRecord({ id: 1, status: 'Selected', statusHistory: [], interviews: [] })
  ]);

  await expect(studentService.getApplications(12)).resolves.toEqual([
    expect.objectContaining({ id: 2, canWithdraw: true }),
    expect.objectContaining({ id: 1, canWithdraw: false })
  ]);
});

test('getApplicationDetails conceals another student application', async () => {
  Application.findByPk.mockResolvedValue({ id: 5, student_id: 99 });

  await expect(studentService.getApplicationDetails(12, 5))
    .rejects.toBeInstanceOf(NotFoundError);
});

test('getDashboardData calculates statistics and includes upcoming interviews', async () => {
  Application.findAll.mockResolvedValue([
    applicationRecord({
      id: 4,
      status: 'Interview Scheduled',
      statusHistory: [],
      interviews: [{
        scheduled_at: new Date(Date.now() + 60_000),
        location_or_link: 'Online',
        application_id: 4
      }],
      internship: { title: 'Engineer Intern' }
    }),
    applicationRecord({
      id: 3,
      status: 'Selected',
      statusHistory: [],
      interviews: []
    })
  ]);
  Internship.findAll.mockResolvedValue([{ id: 8, title: 'Analyst Intern' }]);

  await expect(studentService.getDashboardData(12)).resolves.toMatchObject({
    totalApplications: 2,
    activeApplications: 1,
    shortlisted: 0,
    interviews: 1,
    selected: 1,
    applicationsByStatus: expect.objectContaining({ values: expect.any(Array) }),
    closingSoon: [{ id: 8, title: 'Analyst Intern' }]
  });
});

test('submitApplication delegates to the shared application service', async () => {
  const application = { id: 9 };
  applicationService.submitApplication.mockResolvedValue(application);

  await expect(studentService.submitApplication(12, 8)).resolves.toBe(application);
  expect(applicationService.submitApplication).toHaveBeenCalledWith(12, 8);
});

test('withdrawApplication delegates the shared Withdrawn transition', async () => {
  const application = { id: 9, status: 'Withdrawn' };
  applicationService.changeStatus.mockResolvedValue(application);

  await expect(studentService.withdrawApplication(12, 9)).resolves.toBe(application);
  expect(applicationService.changeStatus).toHaveBeenCalledWith(
    { id: 12, role: 'student' },
    9,
    'Withdrawn'
  );
});
