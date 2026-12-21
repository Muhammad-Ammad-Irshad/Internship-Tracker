jest.mock('../src/services/authService', () => ({
  authenticateUser: jest.fn(),
  registerUser: jest.fn()
}));

jest.mock('../src/services/officerService', () => ({
  approveCompany: jest.fn(),
  approveInternship: jest.fn(),
  getInternshipDetails: jest.fn(),
  getPendingApprovals: jest.fn(),
  getUsers: jest.fn(),
  rejectCompany: jest.fn(),
  rejectInternship: jest.fn(),
  setUserActiveStatus: jest.fn()
}));

jest.mock('../src/services/dashboardService', () => ({
  getOfficerDashboardData: jest.fn(),
  getOfficerReportData: jest.fn()
}));

const session = require('express-session');
const request = require('supertest');
const app = require('../src/app');
const authService = require('../src/services/authService');
const officerService = require('../src/services/officerService');
const dashboardService = require('../src/services/dashboardService');

const reportData = {
  stats: {
    totalStudents: 12,
    totalEmployers: 4,
    approvedPostings: 6,
    totalApplications: 25,
    studentsPlaced: 2
  },
  applicationsPerStatus: { labels: ['Submitted'], values: [3] },
  selectedStudentsPerCompany: { labels: ['Northstar'], values: [2] },
  applicationsPerWeek: { labels: ['2025-01-06'], values: [4] }
};

const pendingApprovals = {
  companies: [{
    id: 2,
    name: 'Northstar',
    website: 'https://northstar.example',
    user: { name: 'Employer', email: 'employer@example.test' }
  }],
  internships: [{
    id: 5,
    title: 'Software Intern',
    positions: 2,
    closes_at: new Date('2030-01-01T00:00:00.000Z'),
    company: { name: 'Northstar', approval_status: 'pending' }
  }]
};

let officerAgent;

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  jest.clearAllMocks();
  authService.authenticateUser.mockResolvedValue({
    id: 9,
    name: 'Placement Officer',
    role: 'officer'
  });
  dashboardService.getOfficerDashboardData.mockResolvedValue({
    stats: reportData.stats,
    applicationsPerStatus: reportData.applicationsPerStatus,
    selectedStudentsPerCompany: reportData.selectedStudentsPerCompany,
    applicationsPerWeek: reportData.applicationsPerWeek,
    pendingCompanies: 1,
    pendingInternships: 2,
    pendingApprovals: 3
  });
  officerService.getPendingApprovals.mockResolvedValue(pendingApprovals);
  officerService.getInternshipDetails.mockResolvedValue({
    ...pendingApprovals.internships[0],
    description: 'Build software with the team.',
    required_skills: ['JavaScript', 'PostgreSQL'],
    location: 'Remote',
    company: {
      name: 'Northstar',
      approval_status: 'approved',
      description: 'A technology company.',
      website: 'https://northstar.example',
      user: { name: 'Employer', email: 'employer@example.test' }
    }
  });
  officerService.getUsers.mockResolvedValue({
    users: [{
      id: 9,
      name: 'Placement Officer',
      email: 'officer@example.test',
      role: 'officer',
      is_active: true,
      created_at: new Date('2025-01-01T00:00:00.000Z')
    }],
    count: 1,
    page: 1,
    pageSize: 10,
    totalPages: 1
  });
  dashboardService.getOfficerReportData.mockResolvedValue(reportData);

  officerAgent = request.agent(app.createApp({
    sessionStore: new session.MemoryStore()
  }));
  await officerAgent
    .post('/login')
    .type('form')
    .send({ email: 'officer@example.test', password: 'valid123' })
    .expect(302);
});

describe('officer routes', () => {
  test('renders the officer dashboard and links to management pages', async () => {
    await officerAgent
      .get('/officer/dashboard')
      .expect(200)
      .expect(/3 items need your attention/)
      .expect(/Total students/)
      .expect(/Applications by status/)
      .expect(/href="\/officer\/approvals"/);
  });

  test('shows meaningful empty states when the officer has no pending approvals or report data', async () => {
    dashboardService.getOfficerDashboardData.mockResolvedValue({
      stats: {
        totalStudents: 0,
        totalEmployers: 0,
        approvedPostings: 0,
        totalApplications: 0,
        studentsPlaced: 0
      },
      pendingCompanies: 0,
      pendingInternships: 0,
      pendingApprovals: 0,
      applicationsPerStatus: { labels: ['Submitted'], values: [0] },
      selectedStudentsPerCompany: { labels: [], values: [] },
      applicationsPerWeek: { labels: [], values: [] }
    });

    await officerAgent
      .get('/officer/dashboard')
      .expect(200)
      .expect(/all caught up/)
      .expect(/No applications yet/)
      .expect(/No placements yet/)
      .expect(/No weekly activity yet/);
  });

  test('renders approval tabs, pending rows, and rejection-reason modal support', async () => {
    await officerAgent
      .get('/officer/approvals?tab=companies')
      .expect(200)
      .expect(/Pending companies/)
      .expect(/Northstar/)
      .expect(/data-confirm-reason="true"/)
      .expect(/data-modal-reason/);

    await officerAgent
      .get('/officer/approvals?tab=internships')
      .expect(200)
      .expect(/Software Intern/)
      .expect(/Company not approved/);
  });

  test('renders posting details', async () => {
    await officerAgent
      .get('/officer/approvals/internships/5')
      .expect(200)
      .expect(/Build software with the team/)
      .expect(/JavaScript/)
      .expect(/Northstar/);
  });

  test('renders users and reports pages', async () => {
    await officerAgent
      .get('/officer/users?search=Placement&role=officer&page=1')
      .expect(200)
      .expect(/Placement Officer/)
      .expect(/Current account/);

    await officerAgent
      .get('/officer/reports')
      .expect(200)
      .expect(/Applications by status/)
      .expect(/Selected students by company/)
      .expect(/chart\.js@4\.4\.7/);

    await officerAgent
      .get('/officer/reports/data')
      .expect(200)
      .expect('Content-Type', /json/)
      .expect(reportData);
  });

  test('shows mutation success messages as toasts after redirect', async () => {
    officerService.approveCompany.mockResolvedValue({});

    await officerAgent
      .post('/officer/companies/2/approve')
      .expect(302)
      .expect('Location', '/officer/approvals');
    expect(officerService.approveCompany).toHaveBeenCalledWith(2);

    await officerAgent
      .get('/officer/approvals')
      .expect(200)
      .expect(/Company approved\./);
  });

  test('passes a validated rejection reason to the service', async () => {
    officerService.rejectCompany.mockResolvedValue({});

    await officerAgent
      .post('/officer/companies/2/reject')
      .type('form')
      .send({ reason: '  Missing documentation  ' })
      .expect(302);

    expect(officerService.rejectCompany).toHaveBeenCalledWith(2, 'Missing documentation');
  });

  test('passes the requested account status and acting officer to the service', async () => {
    officerService.setUserActiveStatus.mockResolvedValue({});

    await officerAgent
      .post('/officer/users/12/status')
      .type('form')
      .send({ isActive: 'false' })
      .expect(302);

    expect(officerService.setUserActiveStatus).toHaveBeenCalledWith(12, 9, false);
  });
});
