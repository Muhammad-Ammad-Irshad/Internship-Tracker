jest.mock('fs/promises', () => ({
  access: jest.fn().mockResolvedValue()
}));

jest.mock('../src/models', () => ({
  Application: { findOne: jest.fn() },
  Company: {},
  Internship: {
    findAll: jest.fn(),
    findAndCountAll: jest.fn(),
    findOne: jest.fn()
  },
  StudentProfile: { findOne: jest.fn() }
}));

const { Application, Internship, StudentProfile } = require('../src/models');
const internshipService = require('../src/services/internshipService');

function posting(values) {
  return {
    ...values,
    get: jest.fn(() => values)
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('internshipService.searchInternships', () => {
  test('searches approved open postings and applies location, skill, and sort filters', async () => {
    const resultPosting = posting({
      id: 8,
      title: 'Backend Intern',
      description: 'Build APIs',
      location: 'Remote',
      required_skills: ['Node.js'],
      closes_at: new Date(Date.now() + 60_000),
      company: { name: 'Example Co', approval_status: 'approved' }
    });
    Internship.findAll.mockResolvedValue([
      { location: 'Remote', required_skills: ['Node.js'] }
    ]);
    Internship.findAndCountAll.mockResolvedValue({ count: 1, rows: [resultPosting] });

    const result = await internshipService.searchInternships({
      q: 'Backend',
      location: 'Remote',
      skill: 'Node.js',
      sort: 'newest',
      page: 1
    });

    expect(result).toMatchObject({
      total: 1,
      page: 1,
      locations: ['Remote'],
      skills: ['Node.js'],
      filters: { q: 'Backend', location: 'Remote', skill: 'Node.js', sort: 'newest' }
    });
    const query = Internship.findAndCountAll.mock.calls[0][0];
    expect(query.where.approval_status).toBe('approved');
    expect(query.where.location).toBeDefined();
    expect(query.where.required_skills).toBeDefined();
    expect(query.where[require('sequelize').Op.or]).toHaveLength(3);
    expect(query.include[0]).toMatchObject({
      as: 'company',
      required: true,
      where: { approval_status: 'approved' }
    });
  });
});

describe('internshipService.getInternshipDetails', () => {
  test('returns apply eligibility and blockers from profile, deadline, and application state', async () => {
    Internship.findOne.mockResolvedValue({
      id: 8,
      closes_at: new Date(Date.now() + 60_000),
      company: { name: 'Example Co', approval_status: 'approved' }
    });
    StudentProfile.findOne.mockResolvedValue({
      program: 'Computer Science',
      semester: 5,
      cv_path: 'uploads/cvs/student.pdf'
    });
    Application.findOne.mockResolvedValue(null);

    await expect(internshipService.getInternshipDetails(12, 8)).resolves.toMatchObject({
      hasApplied: false,
      canApply: true,
      profileIncomplete: false,
      missingCv: false,
      applyBlockers: []
    });
    expect(Internship.findOne).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 8, approval_status: 'approved' }),
      include: [expect.objectContaining({
        as: 'company',
        required: true,
        where: { approval_status: 'approved' }
      })]
    }));
  });
});
