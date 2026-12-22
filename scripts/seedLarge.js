require('dotenv').config({ quiet: true });

const bcrypt = require('bcrypt');
const { Sequelize } = require('sequelize');
const configurations = require('../src/config/config');
const {
  assertSafeDatabaseConnection,
  assertSafeDatabaseName
} = require('../src/utils/databaseSafety');

const databaseName = process.env.DB_NAME_PERF || 'internship_perf';
const protectedDatabases = [
  process.env.DB_NAME,
  process.env.DB_NAME_TEST || 'internship_test'
].filter(Boolean);
const statuses = [
  'Submitted',
  'Under Review',
  'Shortlisted',
  'Interview Scheduled',
  'Selected',
  'Rejected',
  'Withdrawn'
];
const skills = [
  ['JavaScript', 'Node.js', 'PostgreSQL'],
  ['Python', 'SQL', 'Data analysis'],
  ['React', 'CSS', 'Accessibility'],
  ['Java', 'Git', 'Testing'],
  ['AWS', 'Linux', 'Docker']
];
const locations = ['Lahore', 'Karachi', 'Islamabad', 'Remote'];
const passwordByRole = {
  officer: 'PerfOfficer@123',
  employer: 'PerfEmployer@123',
  student: 'PerfStudent@123'
};

function assertSafeDatabaseTarget() {
  assertSafeDatabaseName(databaseName, 'large performance seed');
  if (!databaseName || protectedDatabases.includes(databaseName)) {
    throw new Error(
      'Refusing to seed: DB_NAME_PERF must differ from the development and test databases.'
    );
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed while NODE_ENV=production.');
  }
}

async function insertRows(sequelize, transaction, table, columns, rows, casts = {}) {
  const batchSize = 250;
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    const bind = [];
    const valueGroups = batch.map((row, rowIndex) => {
      const placeholders = columns.map((column, columnIndex) => {
        bind.push(row[column]);
        const parameter = `$${rowIndex * columns.length + columnIndex + 1}`;
        return `${parameter}${casts[column] || ''}`;
      });
      return `(${placeholders.join(', ')})`;
    });
    const columnList = columns.map((column) => `"${column}"`).join(', ');
    await sequelize.query(
      `INSERT INTO "${table}" (${columnList}) VALUES ${valueGroups.join(', ')}`,
      { bind, transaction }
    );
  }
}

function buildUsers(now, passwordHashes) {
  const users = [{
    id: 1,
    name: 'Performance Placement Officer',
    email: 'perf-officer@performance.example.edu',
    password_hash: passwordHashes.officer,
    role: 'officer',
    is_active: true,
    created_at: now,
    updated_at: now
  }];
  for (let index = 0; index < 20; index += 1) {
    const number = String(index + 1).padStart(2, '0');
    users.push({
      id: index + 2,
      name: `Performance Employer ${number}`,
      email: `perf-employer-${number}@performance.example.edu`,
      password_hash: passwordHashes.employer,
      role: 'employer',
      is_active: true,
      created_at: now,
      updated_at: now
    });
  }
  for (let index = 0; index < 300; index += 1) {
    const number = String(index + 1).padStart(3, '0');
    users.push({
      id: index + 22,
      name: `Performance Student ${number}`,
      email: `perf-student-${number}@performance.example.edu`,
      password_hash: passwordHashes.student,
      role: 'student',
      is_active: true,
      created_at: now,
      updated_at: now
    });
  }
  return users;
}

function buildProfiles() {
  return Array.from({ length: 300 }, (_, index) => ({
    id: index + 1,
    user_id: index + 22,
    program: ['Computer Science', 'Software Engineering', 'Data Science'][index % 3],
    semester: (index % 8) + 1,
    cgpa: (3 + ((index % 100) / 100)).toFixed(2),
    skills: skills[index % skills.length],
    phone: `+1-555-${String(index).padStart(4, '0')}`,
    cv_path: 'uploads/cvs/performance-resume.pdf',
    cv_original_name: 'performance-resume.pdf'
  }));
}

function buildCompanies() {
  return Array.from({ length: 20 }, (_, index) => ({
    id: index + 1,
    user_id: index + 2,
    name: `Performance Company ${String(index + 1).padStart(2, '0')}`,
    description: 'Company record for repeatable performance testing.',
    website: `https://company-${index + 1}.performance.example.edu`,
    approval_status: 'approved',
    rejection_reason: null
  }));
}

function buildInternships(now) {
  return Array.from({ length: 300 }, (_, index) => ({
    id: index + 1,
    company_id: (index % 20) + 1,
    title: `Software Internship ${String(index + 1).padStart(3, '0')}`,
    description: 'Work with software, JavaScript, and data engineering teams.',
    required_skills: skills[index % skills.length],
    location: locations[index % locations.length],
    positions: 3,
    closes_at: new Date(now.getTime() + (30 + (index % 90)) * 24 * 60 * 60 * 1000),
    approval_status: 'approved',
    rejection_reason: null
  }));
}

function buildApplications(now) {
  const applications = [];
  const history = [];
  for (let studentIndex = 0; studentIndex < 300; studentIndex += 1) {
    for (let applicationIndex = 0; applicationIndex < 10; applicationIndex += 1) {
      const id = studentIndex * 10 + applicationIndex + 1;
      const studentId = studentIndex + 22;
      const internshipId = ((studentIndex * 10 + applicationIndex) % 300) + 1;
      const status = statuses[(id - 1) % statuses.length];
      const submittedAt = new Date(now.getTime() - (id % 60) * 24 * 60 * 60 * 1000);
      const number = String(studentIndex + 1).padStart(3, '0');
      applications.push({
        id,
        student_id: studentId,
        internship_id: internshipId,
        status,
        snapshot: JSON.stringify({
          student_name: `Performance Student ${number}`,
          email: `perf-student-${number}@performance.example.edu`,
          program: ['Computer Science', 'Software Engineering', 'Data Science'][studentIndex % 3],
          semester: (studentIndex % 8) + 1,
          cgpa: (3 + ((studentIndex % 100) / 100)).toFixed(2),
          skills: skills[studentIndex % skills.length],
          phone: `+1-555-${String(studentIndex).padStart(4, '0')}`,
          cv_original_name: 'performance-resume.pdf',
          submitted_at: submittedAt.toISOString()
        }),
        cv_snapshot_path: null
      });
      history.push({
        id,
        application_id: id,
        from_status: null,
        to_status: status,
        actor_id: 1,
        created_at: submittedAt
      });
    }
  }
  return { applications, history };
}

async function seedLargeDatabase() {
  assertSafeDatabaseTarget();
  const config = configurations.performance;
  if (config.database !== databaseName) {
    throw new Error('Performance database configuration does not match DB_NAME_PERF.');
  }
  const sequelize = new Sequelize(config);

  try {
    const connectedDatabase = await assertSafeDatabaseConnection(
      sequelize,
      'large performance seed'
    );
    if (protectedDatabases.includes(connectedDatabase)) {
      throw new Error('Connected database matches a protected development or test database.');
    }

    const now = new Date();
    const passwordHashes = {
      officer: await bcrypt.hash(passwordByRole.officer, 10),
      employer: await bcrypt.hash(passwordByRole.employer, 10),
      student: await bcrypt.hash(passwordByRole.student, 10)
    };
    const users = buildUsers(now, passwordHashes);
    const profiles = buildProfiles();
    const companies = buildCompanies();
    const internships = buildInternships(now);
    const { applications, history } = buildApplications(now);

    await sequelize.transaction(async (transaction) => {
      await sequelize.query(
        'TRUNCATE TABLE "notifications", "interviews", "status_history", '
          + '"applications", "internships", "companies", "student_profiles", "users" '
          + 'RESTART IDENTITY CASCADE',
        { transaction }
      );
      await insertRows(sequelize, transaction, 'users', [
        'id', 'name', 'email', 'password_hash', 'role', 'is_active', 'created_at', 'updated_at'
      ], users);
      await insertRows(sequelize, transaction, 'student_profiles', [
        'id', 'user_id', 'program', 'semester', 'cgpa', 'skills', 'phone', 'cv_path',
        'cv_original_name'
      ], profiles, { skills: '::text[]' });
      await insertRows(sequelize, transaction, 'companies', [
        'id', 'user_id', 'name', 'description', 'website', 'approval_status', 'rejection_reason'
      ], companies);
      await insertRows(sequelize, transaction, 'internships', [
        'id', 'company_id', 'title', 'description', 'required_skills', 'location', 'positions',
        'closes_at', 'approval_status', 'rejection_reason'
      ], internships, { required_skills: '::text[]' });
      await insertRows(sequelize, transaction, 'applications', [
        'id', 'student_id', 'internship_id', 'status', 'snapshot', 'cv_snapshot_path'
      ], applications, { snapshot: '::jsonb' });
      await insertRows(sequelize, transaction, 'status_history', [
        'id', 'application_id', 'from_status', 'to_status', 'actor_id', 'created_at'
      ], history);

      for (const table of [
        'users',
        'student_profiles',
        'companies',
        'internships',
        'applications',
        'status_history'
      ]) {
        await sequelize.query(
          `SELECT setval(pg_get_serial_sequence('${table}', 'id'), `
            + `(SELECT MAX(id) FROM "${table}"), true)`,
          { transaction }
        );
      }
    });

    console.log(
      `Seeded ${databaseName}: 20 employers/companies, 300 approved internships, `
        + '300 students with profiles, 3,000 applications, and 3,000 status-history rows.'
    );
  } finally {
    await sequelize.close();
  }
}

seedLargeDatabase().catch((error) => {
  console.error(`Large performance seed failed: ${error.message}`);
  process.exitCode = 1;
});
