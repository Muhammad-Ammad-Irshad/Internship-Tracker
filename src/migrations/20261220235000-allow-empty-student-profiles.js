'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('student_profiles', 'program', {
      type: Sequelize.STRING,
      allowNull: true
    });
    await queryInterface.changeColumn('student_profiles', 'semester', {
      type: Sequelize.INTEGER,
      allowNull: true
    });
    await queryInterface.changeColumn('student_profiles', 'cgpa', {
      type: Sequelize.DECIMAL(3, 2),
      allowNull: true
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn('student_profiles', 'program', {
      type: Sequelize.STRING,
      allowNull: false
    });
    await queryInterface.changeColumn('student_profiles', 'semester', {
      type: Sequelize.INTEGER,
      allowNull: false
    });
    await queryInterface.changeColumn('student_profiles', 'cgpa', {
      type: Sequelize.DECIMAL(3, 2),
      allowNull: false
    });
  }
};
