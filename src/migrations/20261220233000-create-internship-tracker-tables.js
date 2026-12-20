'use strict';

const applicationStatuses = [
  'Submitted',
  'Under Review',
  'Shortlisted',
  'Interview Scheduled',
  'Selected',
  'Rejected',
  'Withdrawn'
];

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('users', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      name: { type: Sequelize.STRING, allowNull: false },
      email: { type: Sequelize.STRING, allowNull: false, unique: true },
      password_hash: { type: Sequelize.STRING, allowNull: false },
      role: {
        type: Sequelize.ENUM('student', 'employer', 'officer'),
        allowNull: false
      },
      is_active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });

    await queryInterface.createTable('student_profiles', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        unique: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      program: { type: Sequelize.STRING, allowNull: false },
      semester: { type: Sequelize.INTEGER, allowNull: false },
      cgpa: { type: Sequelize.DECIMAL(3, 2), allowNull: false },
      skills: { type: Sequelize.ARRAY(Sequelize.STRING), allowNull: false, defaultValue: [] },
      phone: Sequelize.STRING,
      cv_path: Sequelize.STRING,
      cv_original_name: Sequelize.STRING
    });

    await queryInterface.createTable('companies', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        unique: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      name: { type: Sequelize.STRING, allowNull: false },
      description: Sequelize.TEXT,
      website: Sequelize.STRING,
      approval_status: {
        type: Sequelize.ENUM('pending', 'approved', 'rejected'),
        allowNull: false,
        defaultValue: 'pending'
      },
      rejection_reason: Sequelize.TEXT
    });

    await queryInterface.createTable('internships', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      company_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'companies', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT'
      },
      title: { type: Sequelize.STRING, allowNull: false },
      description: { type: Sequelize.TEXT, allowNull: false },
      required_skills: {
        type: Sequelize.ARRAY(Sequelize.STRING),
        allowNull: false,
        defaultValue: []
      },
      location: { type: Sequelize.STRING, allowNull: false },
      positions: { type: Sequelize.INTEGER, allowNull: false },
      closes_at: { type: Sequelize.DATE, allowNull: false },
      approval_status: {
        type: Sequelize.ENUM('pending', 'approved', 'rejected'),
        allowNull: false,
        defaultValue: 'pending'
      },
      rejection_reason: Sequelize.TEXT
    });

    await queryInterface.addConstraint('internships', {
      fields: ['positions'],
      type: 'check',
      where: { positions: { [Sequelize.Op.gte]: 1 } },
      name: 'internships_positions_min_check'
    });
    await queryInterface.addIndex('internships', ['approval_status', 'closes_at'], {
      name: 'internships_approval_status_closes_at_idx'
    });

    await queryInterface.createTable('applications', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      student_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT'
      },
      internship_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'internships', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT'
      },
      status: {
        type: Sequelize.ENUM(...applicationStatuses),
        allowNull: false,
        defaultValue: 'Submitted'
      },
      snapshot: { type: Sequelize.JSONB, allowNull: false },
      cv_snapshot_path: Sequelize.STRING
    });
    await queryInterface.addIndex('applications', ['student_id', 'internship_id'], {
      unique: true,
      name: 'applications_student_internship_unique'
    });
    await queryInterface.addIndex('applications', ['internship_id', 'status'], {
      name: 'applications_internship_status_idx'
    });

    await queryInterface.createTable('status_history', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      application_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'applications', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      from_status: {
        type: Sequelize.ENUM(...applicationStatuses),
        allowNull: true
      },
      to_status: {
        type: Sequelize.ENUM(...applicationStatuses),
        allowNull: false
      },
      actor_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT'
      },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });

    await queryInterface.createTable('interviews', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      application_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'applications', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      scheduled_at: { type: Sequelize.DATE, allowNull: false },
      location_or_link: { type: Sequelize.STRING, allowNull: false },
      notes: Sequelize.TEXT
    });

    await queryInterface.createTable('notifications', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      message: { type: Sequelize.STRING, allowNull: false },
      link: Sequelize.STRING,
      is_read: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('notifications');
    await queryInterface.dropTable('interviews');
    await queryInterface.dropTable('status_history');
    await queryInterface.dropTable('applications');
    await queryInterface.dropTable('internships');
    await queryInterface.dropTable('companies');
    await queryInterface.dropTable('student_profiles');
    await queryInterface.dropTable('users');

    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_status_history_to_status";'
      + ' DROP TYPE IF EXISTS "enum_status_history_from_status";'
      + ' DROP TYPE IF EXISTS "enum_applications_status";'
      + ' DROP TYPE IF EXISTS "enum_internships_approval_status";'
      + ' DROP TYPE IF EXISTS "enum_companies_approval_status";'
      + ' DROP TYPE IF EXISTS "enum_users_role";'
    );
  }
};
