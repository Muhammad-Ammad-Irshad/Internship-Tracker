'use strict';

const bcrypt = require('bcrypt');
const {
  Company,
  Internship,
  StudentProfile,
  User,
  sequelize
} = require('../models');
const { assertSafeDatabaseConnection } = require('../utils/databaseSafety');

const passwordByRole = {
  officer: 'Officer@123',
  employer: 'Employer@123',
  student: 'Student@123'
};

const companies = [
  {
    name: 'Northstar Software',
    description: 'Builds cloud platforms and software for local organizations.',
    website: 'https://northstar.example.edu'
  },
  {
    name: 'Greenfield Analytics',
    description: 'Provides data analysis and business intelligence services.',
    website: 'https://greenfield.example.edu'
  },
  {
    name: 'Crescent Digital',
    description: 'Creates accessible web and mobile products.',
    website: 'https://crescent.example.edu'
  }
];

const internships = [
  {
    companyIndex: 0,
    title: 'Backend Engineering Intern',
    description: 'Help implement and test services for a cloud-based platform.',
    required_skills: ['JavaScript', 'Node.js', 'SQL'],
    location: 'Lahore',
    positions: 2
  },
  {
    companyIndex: 0,
    title: 'Frontend Engineering Intern',
    description: 'Build responsive interfaces and improve product usability.',
    required_skills: ['JavaScript', 'HTML', 'CSS'],
    location: 'Lahore',
    positions: 1
  },
  {
    companyIndex: 0,
    title: 'Quality Assurance Intern',
    description: 'Create test cases and support release quality checks.',
    required_skills: ['Testing', 'JavaScript', 'Communication'],
    location: 'Remote',
    positions: 2
  },
  {
    companyIndex: 0,
    title: 'Cloud Operations Intern',
    description: 'Assist with monitoring and maintaining cloud services.',
    required_skills: ['Linux', 'Git', 'Networking'],
    location: 'Islamabad',
    positions: 1
  },
  {
    companyIndex: 1,
    title: 'Data Analytics Intern',
    description: 'Prepare datasets and summarize findings for client projects.',
    required_skills: ['Python', 'SQL', 'Excel'],
    location: 'Karachi',
    positions: 2
  },
  {
    companyIndex: 1,
    title: 'Business Intelligence Intern',
    description: 'Develop reports and dashboards for operational teams.',
    required_skills: ['SQL', 'Data visualization', 'Excel'],
    location: 'Karachi',
    positions: 1
  },
  {
    companyIndex: 1,
    title: 'Data Engineering Intern',
    description: 'Support reliable data pipelines and warehouse workflows.',
    required_skills: ['Python', 'SQL', 'ETL'],
    location: 'Remote',
    positions: 1
  },
  {
    companyIndex: 2,
    title: 'Mobile App Development Intern',
    description: 'Help implement and test features for mobile applications.',
    required_skills: ['JavaScript', 'React Native', 'Git'],
    location: 'Islamabad',
    positions: 2
  },
  {
    companyIndex: 2,
    title: 'UX Design Intern',
    description: 'Assist with user research, wireframes, and interface design.',
    required_skills: ['Figma', 'Prototyping', 'Communication'],
    location: 'Lahore',
    positions: 1
  },
  {
    companyIndex: 2,
    title: 'Web Development Intern',
    description: 'Contribute to accessible and maintainable web applications.',
    required_skills: ['HTML', 'CSS', 'JavaScript'],
    location: 'Remote',
    positions: 2
  }
];

const students = [
  { name: 'Ayesha Khan', email: 'ayesha.khan@student.university.edu', program: 'Computer Science', semester: 6, cgpa: 3.72, skills: ['JavaScript', 'Node.js', 'PostgreSQL'] },
  { name: 'Bilal Ahmed', email: 'bilal.ahmed@student.university.edu', program: 'Software Engineering', semester: 5, cgpa: 3.48, skills: ['Java', 'SQL', 'Git'] },
  { name: 'Hira Malik', email: 'hira.malik@student.university.edu', program: 'Data Science', semester: 7, cgpa: 3.85, skills: ['Python', 'Pandas', 'SQL'] },
  { name: 'Hamza Raza', email: 'hamza.raza@student.university.edu', program: 'Computer Science', semester: 4, cgpa: 3.31, skills: ['HTML', 'CSS', 'JavaScript'] },
  { name: 'Maham Siddiqui', email: 'maham.siddiqui@student.university.edu', program: 'Information Technology', semester: 6, cgpa: 3.66, skills: ['Networking', 'Linux', 'Python'] },
  { name: 'Usman Tariq', email: 'usman.tariq@student.university.edu', program: 'Software Engineering', semester: 8, cgpa: 3.57, skills: ['React', 'Node.js', 'MongoDB'] },
  { name: 'Zara Hussain', email: 'zara.hussain@student.university.edu', program: 'Data Science', semester: 5, cgpa: 3.91, skills: ['Python', 'Machine Learning', 'Excel'] },
  { name: 'Daniyal Shah', email: 'daniyal.shah@student.university.edu', program: 'Computer Science', semester: 7, cgpa: 3.42, skills: ['C++', 'Algorithms', 'Git'] },
  { name: 'Noor Fatima', email: 'noor.fatima@student.university.edu', program: 'Information Technology', semester: 6, cgpa: 3.78, skills: ['Figma', 'HTML', 'CSS'] },
  { name: 'Saad Iqbal', email: 'saad.iqbal@student.university.edu', program: 'Software Engineering', semester: 4, cgpa: 3.26, skills: ['JavaScript', 'React Native', 'Git'] },
  { name: 'Maddy Student', email: 'maddy@student.university.edu', program: 'Computer Science', semester: 6, cgpa: 3.5, skills: ['JavaScript', 'Node.js', 'PostgreSQL'] }
];

module.exports = {
  async up(queryInterface) {
    const queryDatabase = await assertSafeDatabaseConnection(
      queryInterface.sequelize,
      'demo seeder'
    );
    const modelDatabase = await assertSafeDatabaseConnection(sequelize, 'demo seeder models');
    if (modelDatabase !== queryDatabase) {
      throw new Error('Refusing demo seeder: model and seeder database connections do not match.');
    }
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const officer = await User.create({
        name: 'University Officer',
        email: 'officer@university.edu',
        password_hash: await bcrypt.hash(passwordByRole.officer, 12),
        role: 'officer'
      }, { transaction });

      const companyRecords = [];
      for (let index = 0; index < companies.length; index += 1) {
        const companyData = companies[index];
        const employer = await User.create({
          name: `${companyData.name} Employer`,
          email: `employer${index + 1}@${['northstar', 'greenfield', 'crescent'][index]}.example.edu`,
          password_hash: await bcrypt.hash(passwordByRole.employer, 12),
          role: 'employer'
        }, { transaction });

        companyRecords.push(await Company.create({
          user_id: employer.id,
          name: companyData.name,
          description: companyData.description,
          website: companyData.website,
          approval_status: 'approved'
        }, { transaction }));
      }

      for (let index = 0; index < internships.length; index += 1) {
        const internship = internships[index];
        await Internship.create({
          company_id: companyRecords[internship.companyIndex].id,
          title: internship.title,
          description: internship.description,
          required_skills: internship.required_skills,
          location: internship.location,
          positions: internship.positions,
          closes_at: new Date(Date.now() + (60 + index * 7) * 24 * 60 * 60 * 1000),
          approval_status: 'approved'
        }, { transaction });
      }

      for (let index = 0; index < students.length; index += 1) {
        const studentData = students[index];
        const student = await User.create({
          name: studentData.name,
          email: studentData.email,
          password_hash: await bcrypt.hash(
            studentData.email === 'maddy@student.university.edu'
              ? 'maddy123'
              : passwordByRole.student,
            12
          ),
          role: 'student'
        }, { transaction });

        await StudentProfile.create({
          user_id: student.id,
          program: studentData.program,
          semester: studentData.semester,
          cgpa: studentData.cgpa,
          skills: studentData.skills
        }, { transaction });
      }

      await transaction.commit();
      console.log(`Seeded officer ${officer.email}, ${companyRecords.length} companies, ${internships.length} internships, and ${students.length} students.`);
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const queryDatabase = await assertSafeDatabaseConnection(
      queryInterface.sequelize,
      'demo seeder rollback'
    );
    const modelDatabase = await assertSafeDatabaseConnection(sequelize, 'demo seeder rollback models');
    if (modelDatabase !== queryDatabase) {
      throw new Error('Refusing demo seeder rollback: database connections do not match.');
    }
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const seededEmails = [
        'officer@university.edu',
        ...['northstar', 'greenfield', 'crescent'].map(
          (company, index) => `employer${index + 1}@${company}.example.edu`
        ),
        ...students.map((student) => student.email)
      ];
      const seededUsers = await User.findAll({
        attributes: ['id'],
        where: { email: seededEmails },
        transaction
      });
      const userIds = seededUsers.map((user) => user.id);

      await StudentProfile.destroy({ where: { user_id: userIds }, transaction });
      await Internship.destroy({
        where: { company_id: companyRecordsForRollback(queryInterface) },
        transaction
      });
      await Company.destroy({ where: { user_id: userIds }, transaction });
      await User.destroy({ where: { id: userIds }, transaction });
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
};

function companyRecordsForRollback(queryInterface) {
  return queryInterface.sequelize.literal(
    '(SELECT id FROM companies WHERE user_id IN ('
      + 'SELECT id FROM users WHERE email IN ('
      + '\'employer1@northstar.example.edu\', '
      + '\'employer2@greenfield.example.edu\', '
      + '\'employer3@crescent.example.edu\')))'
  );
}
