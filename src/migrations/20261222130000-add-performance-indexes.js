'use strict';

module.exports = {
  async up(queryInterface) {
    await queryInterface.addIndex('internships', ['company_id'], {
      name: 'internships_company_id_idx'
    });
    await queryInterface.addIndex('internships', ['required_skills'], {
      using: 'gin',
      name: 'internships_required_skills_gin_idx'
    });
    await queryInterface.addIndex('status_history', ['application_id'], {
      name: 'status_history_application_id_idx'
    });
    await queryInterface.addIndex('notifications', ['user_id', 'is_read'], {
      name: 'notifications_user_id_is_read_idx'
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('notifications', 'notifications_user_id_is_read_idx');
    await queryInterface.removeIndex('status_history', 'status_history_application_id_idx');
    await queryInterface.removeIndex('internships', 'internships_required_skills_gin_idx');
    await queryInterface.removeIndex('internships', 'internships_company_id_idx');
  }
};
