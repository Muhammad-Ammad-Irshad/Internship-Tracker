jest.mock('fs/promises', () => ({
  access: jest.fn().mockResolvedValue()
}));

jest.mock('../src/models', () => ({
  Application: { findAll: jest.fn(), findByPk: jest.fn() },
  Company: { findOne: jest.fn() },
  Interview: {},
  Internship: { create: jest.fn(), findAll: jest.fn(), findByPk: jest.fn() },
  StatusHistory: {},
  StudentProfile: {},
  User: {},
  sequelize: { transaction: jest.fn() }
}));

jest.mock('../src/services/applicationService', () => ({
  changeStatus: jest.fn()
}));

const fs = require('fs/promises');
const path = require('path');
const {
  Application,
  Company,
  Internship,
  sequelize
} = require('../src/models');
const applicationService = require('../src/services/applicationService');
const { ForbiddenError } = require('../src/errors/AppError');
const employerService = require('../src/services/employerService');

const transaction = { LOCK: { UPDATE: 'UPDATE' } };
const projectRoot = path.resolve(__dirname, '..');

function createRecord(values) {
  return {
    ...values,
    update: jest.fn(async function update(changes) {
      Object.assign(this, changes);
      return this;
    })
  };
}

function createPosting(values) {
  return {
    get: jest.fn(() => values)
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  sequelize.transaction.mockImplementation(async (callback) => callback(transaction));
});

describe('employerService company and posting operations', () => {
  test('loads the employer company profile', async () => {
    const company = { id: 5, user_id: 7, approval_status: 'approved' };
    Company.findOne.mockResolvedValue(company);

    await expect(employerService.getCompanyProfile(7)).resolves.toBe(company);
  });

  test('updates company details without modifying approval status', async () => {
    const company = createRecord({
      id: 5,
      user_id: 7,
      approval_status: 'approved',
      rejection_reason: null
    });
    Company.findOne.mockResolvedValue(company);

    await employerService.updateCompanyProfile(7, {
      name: 'Updated Company',
      description: 'Updated description',
      website: 'https://company.example'
    });

    expect(company.update).toHaveBeenCalledWith({
      name: 'Updated Company',
      description: 'Updated description',
      website: 'https://company.example'
    }, { transaction });
    expect(company.approval_status).toBe('approved');
  });

  test('loads owned postings and forbids access to another employer posting', async () => {
    const ownedPosting = { id: 11, company: { user_id: 7 } };
    Internship.findByPk.mockResolvedValueOnce(ownedPosting).mockResolvedValueOnce({
      id: 12,
      company: { user_id: 8 }
    });

    await expect(employerService.getOwnedInternship(7, 11)).resolves.toBe(ownedPosting);
    await expect(employerService.getOwnedInternship(7, 12))
      .rejects.toBeInstanceOf(ForbiddenError);
  });

  test('lists postings with applicant and selected counts', async () => {
    Company.findOne.mockResolvedValue({ id: 4, user_id: 7 });
    Internship.findAll.mockResolvedValue([
      createPosting({
        id: 11,
        title: 'Engineer',
        applications: [{ status: 'Submitted' }, { status: 'Selected' }]
      })
    ]);

    await expect(employerService.getPostings(7)).resolves.toEqual([
      expect.objectContaining({ applicantCount: 2, selectedCount: 1 })
    ]);
  });

  test('creates a pending posting only for an approved company', async () => {
    const company = { id: 4, user_id: 7, approval_status: 'approved' };
    const posting = { id: 11, approval_status: 'pending' };
    Company.findOne.mockResolvedValue(company);
    Internship.create.mockResolvedValue(posting);

    await expect(employerService.createPosting(7, {
      title: 'Engineer Intern',
      description: 'Build software.',
      required_skills: ['JavaScript', 'PostgreSQL'],
      location: 'Remote',
      positions: 2,
      closes_at: new Date(Date.now() + 60_000)
    })).resolves.toBe(posting);

    expect(Internship.create).toHaveBeenCalledWith(expect.objectContaining({
      company_id: company.id,
      approval_status: 'pending',
      rejection_reason: null,
      required_skills: ['JavaScript', 'PostgreSQL']
    }), { transaction });
  });

  test('updates an owned posting and returns it to pending approval', async () => {
    const posting = createRecord({
      id: 11,
      company: { user_id: 7 },
      approval_status: 'approved'
    });
    Internship.findByPk.mockResolvedValue(posting);

    await employerService.updatePosting(7, 11, {
      title: 'Updated title',
      description: 'Updated description',
      required_skills: ['Node.js'],
      location: 'Remote',
      positions: 1,
      closes_at: new Date(Date.now() + 60_000)
    });

    expect(posting.update).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Updated title',
      approval_status: 'pending',
      rejection_reason: null
    }), { transaction });
  });
});

describe('employerService applicant and application operations', () => {
  test('loads applicants with a status and student-name filter', async () => {
    Internship.findByPk.mockResolvedValue({ id: 11, company: { user_id: 7 } });
    const applications = [{ id: 21 }];
    Application.findAll.mockResolvedValue(applications);

    await expect(employerService.getApplicants(7, 11, {
      status: 'Shortlisted',
      search: 'Taylor'
    })).resolves.toBe(applications);

    expect(Application.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: { internship_id: 11, status: 'Shortlisted' },
      include: [expect.objectContaining({
        as: 'student',
        required: true,
        where: { name: { [require('sequelize').Op.iLike]: '%Taylor%' } }
      })]
    }));
  });

  test('returns an application and only employer-available transitions', async () => {
    const application = {
      id: 21,
      status: 'Submitted',
      internship: { company: { user_id: 7 } }
    };
    Application.findByPk.mockResolvedValue(application);

    await expect(employerService.getApplicationDetails(7, 21)).resolves.toEqual({
      application,
      validNextStatuses: ['Under Review', 'Rejected']
    });
  });

  test('resolves an owned CV snapshot to a safe download path', async () => {
    Application.findByPk.mockResolvedValue({
      id: 21,
      cv_snapshot_path: 'uploads/snapshots/21-resume.pdf',
      snapshot: { cv_original_name: 'resume.pdf' },
      internship: { company: { user_id: 7 } }
    });

    await expect(employerService.getApplicationCv(7, 21)).resolves.toEqual({
      filePath: path.join(projectRoot, 'uploads', 'snapshots', '21-resume.pdf'),
      downloadName: 'resume.pdf'
    });
    expect(fs.access).toHaveBeenCalledWith(
      path.join(projectRoot, 'uploads', 'snapshots', '21-resume.pdf')
    );
  });

  test('delegates applicant status changes to applicationService', async () => {
    const updatedApplication = { id: 21, status: 'Under Review' };
    applicationService.changeStatus.mockResolvedValue(updatedApplication);

    await expect(employerService.changeApplicantStatus(7, 21, 'Under Review'))
      .resolves.toBe(updatedApplication);
    expect(applicationService.changeStatus).toHaveBeenCalledWith(
      { id: 7, role: 'employer' },
      21,
      'Under Review'
    );
  });
});

describe('employerService dashboard', () => {
  test('returns posting, applicant, and position statistics', async () => {
    Company.findOne.mockResolvedValue({ id: 4, user_id: 7 });
    Internship.findAll.mockResolvedValue([
      createPosting({
        id: 11,
        title: 'Engineer',
        approval_status: 'approved',
        closes_at: new Date(Date.now() + 60_000),
        positions: 3,
        applications: [{ status: 'Shortlisted' }, { status: 'Selected' }]
      }),
      createPosting({
        id: 12,
        title: 'Designer',
        approval_status: 'pending',
        closes_at: new Date(Date.now() + 60_000),
        positions: 2,
        applications: [{ status: 'Submitted' }]
      })
    ]);

    await expect(employerService.getDashboardData(7)).resolves.toEqual({
      activePostings: 1,
      totalApplicants: 3,
      shortlisted: 1,
      selected: 1,
      positionsFilled: 1,
      positionsTotal: 3,
      positionsAvailable: 2,
      applicantsPerPosting: {
        labels: ['Engineer', 'Designer'],
        values: [2, 1]
      }
    });
  });
});
