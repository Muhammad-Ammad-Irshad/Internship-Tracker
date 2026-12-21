jest.mock('../src/models', () => ({
  Application: {
    count: jest.fn(),
    findAll: jest.fn()
  },
  Company: {
    count: jest.fn(),
    findAll: jest.fn(),
    findByPk: jest.fn()
  },
  Internship: {
    count: jest.fn(),
    findAll: jest.fn(),
    findByPk: jest.fn()
  },
  Notification: { create: jest.fn() },
  Sequelize: { col: jest.fn((column) => column), fn: jest.fn((...args) => args) },
  User: {
    count: jest.fn(),
    findAndCountAll: jest.fn(),
    findByPk: jest.fn()
  },
  sequelize: { transaction: jest.fn() }
}));

const {
  Application,
  Company,
  Internship,
  Notification,
  sequelize,
  User
} = require('../src/models');
const {
  ConflictError,
  ForbiddenError,
  ValidationError
} = require('../src/errors/AppError');
const officerService = require('../src/services/officerService');

const transaction = {
  LOCK: { UPDATE: 'UPDATE' },
  afterCommit: jest.fn((callback) => callback())
};

function createRecord(values) {
  return {
    ...values,
    update: jest.fn(async function update(changes) {
      Object.assign(this, changes);
      return this;
    })
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  sequelize.transaction.mockImplementation(async (callback) => callback(transaction));
  Notification.create.mockResolvedValue({});
});

describe('officerService approval actions', () => {
  test('approves a company and notifies its employer in one transaction', async () => {
    const company = createRecord({
      id: 8,
      name: 'Acme',
      user_id: 14,
      approval_status: 'pending'
    });
    Company.findByPk.mockResolvedValue(company);

    await expect(officerService.approveCompany(8)).resolves.toBe(company);

    expect(company.update).toHaveBeenCalledWith({
      approval_status: 'approved',
      rejection_reason: null
    }, { transaction });
    expect(Notification.create).toHaveBeenCalledWith({
      user_id: 14,
      message: 'Your company approval request has been approved.',
      link: '/employer/dashboard'
    }, { transaction });
  });

  test('rejects a company with a trimmed reason and notifies its employer', async () => {
    const company = createRecord({
      id: 8,
      name: 'Acme',
      user_id: 14,
      approval_status: 'pending'
    });
    Company.findByPk.mockResolvedValue(company);

    await expect(officerService.rejectCompany(8, '  Missing details  ')).resolves.toBe(company);

    expect(company.update).toHaveBeenCalledWith({
      approval_status: 'rejected',
      rejection_reason: 'Missing details'
    }, { transaction });
    expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({
      user_id: 14,
      message: 'Your company approval request was rejected.'
    }), { transaction });
  });

  test('rejects company decisions without a reason', async () => {
    await expect(officerService.rejectCompany(8, '  '))
      .rejects.toBeInstanceOf(ValidationError);
    expect(sequelize.transaction).not.toHaveBeenCalled();
  });

  test('blocks posting approval while its company is not approved', async () => {
    const internship = createRecord({
      id: 11,
      title: 'Developer Intern',
      approval_status: 'pending',
      company: { approval_status: 'pending', user_id: 14 }
    });
    Internship.findByPk.mockResolvedValue(internship);

    await expect(officerService.approveInternship(11))
      .rejects.toBeInstanceOf(ValidationError);
    expect(internship.update).not.toHaveBeenCalled();
    expect(Notification.create).not.toHaveBeenCalled();
  });

  test('approves an eligible posting and notifies the employer', async () => {
    const internship = createRecord({
      id: 11,
      title: 'Developer Intern',
      approval_status: 'pending',
      company: { approval_status: 'approved', user_id: 14 }
    });
    Internship.findByPk.mockResolvedValue(internship);

    await expect(officerService.approveInternship(11)).resolves.toBe(internship);

    expect(internship.update).toHaveBeenCalledWith({
      approval_status: 'approved',
      rejection_reason: null
    }, { transaction });
    expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({
      user_id: 14,
      message: 'Your internship posting has been approved.'
    }), { transaction });
  });

  test('rejects an internship with a reason and notifies its employer', async () => {
    const internship = createRecord({
      id: 11,
      title: 'Developer Intern',
      approval_status: 'pending',
      company: { user_id: 14 }
    });
    Internship.findByPk.mockResolvedValue(internship);

    await officerService.rejectInternship(11, 'Insufficient details');

    expect(internship.update).toHaveBeenCalledWith({
      approval_status: 'rejected',
      rejection_reason: 'Insufficient details'
    }, { transaction });
    expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({
      user_id: 14,
      message: 'Your internship posting was rejected.'
    }), { transaction });
  });

  test('loads pending approvals and posting details', async () => {
    const companies = [{ id: 1 }];
    const internships = [{ id: 2 }];
    Company.findAll.mockResolvedValue(companies);
    Internship.findAll.mockResolvedValue(internships);
    Internship.findByPk.mockResolvedValue(internships[0]);

    await expect(officerService.getPendingApprovals())
      .resolves.toEqual({ companies, internships });
    await expect(officerService.getInternshipDetails(2)).resolves.toBe(internships[0]);
  });
});

describe('officerService user management', () => {
  test('searches and paginates users while excluding password hashes', async () => {
    const rows = [{ id: 1, name: 'Student', role: 'student' }];
    User.findAndCountAll.mockResolvedValue({ rows, count: 21 });

    await expect(officerService.getUsers({
      search: 'student',
      role: 'student',
      page: 2
    })).resolves.toEqual({
      users: rows,
      count: 21,
      page: 2,
      pageSize: 10,
      totalPages: 3
    });

    const options = User.findAndCountAll.mock.calls[0][0];
    expect(options.where.role).toBe('student');
    expect(options.limit).toBe(10);
    expect(options.offset).toBe(10);
    expect(options.attributes).not.toContain('password_hash');
  });

  test('prevents an officer from deactivating their own account', async () => {
    await expect(officerService.setUserActiveStatus(7, 7, false))
      .rejects.toBeInstanceOf(ForbiddenError);
    expect(User.findByPk).not.toHaveBeenCalled();
  });

  test('updates another user status inside a transaction', async () => {
    const user = createRecord({ id: 9, is_active: true });
    User.findByPk.mockResolvedValue(user);

    await expect(officerService.setUserActiveStatus(9, 7, false)).resolves.toBe(user);
    expect(user.update).toHaveBeenCalledWith({ is_active: false }, { transaction });
  });
});

describe('officerService reports', () => {
  beforeEach(() => {
    User.count.mockImplementation(async ({ where }) => (
      where.role === 'student' ? 12 : 4
    ));
    Internship.count.mockImplementation(async ({ where }) => (
      where.approval_status === 'approved' ? 6 : 3
    ));
    Company.count.mockResolvedValue(3);
    Application.count.mockImplementation(async (options = {}) => (
      options.distinct ? 2 : 25
    ));
  });

  test('returns dashboard statistics and pending approval counts', async () => {
    await expect(officerService.getDashboardData()).resolves.toEqual({
      totalStudents: 12,
      totalEmployers: 4,
      approvedPostings: 6,
      totalApplications: 25,
      studentsPlaced: 2,
      pendingCompanies: 3,
      pendingInternships: 3,
      pendingApprovals: 6
    });
  });

  test('returns chart series for status, company placements, and weekly applications', async () => {
    Application.findAll.mockImplementation(async (options) => {
      if (options.group) {
        return [{ status: 'Submitted', count: '3' }, { status: 'Selected', count: '2' }];
      }
      if (options.where) {
        return [
          { student_id: 1, internship: { company: { id: 3, name: 'Northstar' } } },
          { student_id: 1, internship: { company: { id: 3, name: 'Northstar' } } },
          { student_id: 2, internship: { company: { id: 3, name: 'Northstar' } } }
        ];
      }
      return [
        { snapshot: { submitted_at: '2025-01-08T12:00:00.000Z' } },
        { snapshot: { submitted_at: '2025-01-09T12:00:00.000Z' } }
      ];
    });

    const report = await officerService.getReportData();
    expect(report.applicationsPerStatus.labels).toContain('Submitted');
    expect(report.applicationsPerStatus.values[0]).toBe(3);
    expect(report.selectedStudentsPerCompany).toEqual({
      labels: ['Northstar'],
      values: [2]
    });
    expect(report.applicationsPerWeek).toEqual({
      labels: ['2025-01-06'],
      values: [2]
    });
  });
});
