const { DataTypes, Sequelize } = require('sequelize');
const sequelize = require('../config/db');

const User = require('./user')(sequelize, DataTypes);
const StudentProfile = require('./studentProfile')(sequelize, DataTypes);
const Company = require('./company')(sequelize, DataTypes);
const Internship = require('./internship')(sequelize, DataTypes);
const Application = require('./application')(sequelize, DataTypes);
const StatusHistory = require('./statusHistory')(sequelize, DataTypes);
const Interview = require('./interview')(sequelize, DataTypes);
const Notification = require('./notification')(sequelize, DataTypes);

User.hasOne(StudentProfile, { foreignKey: 'user_id', as: 'studentProfile' });
StudentProfile.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasOne(Company, { foreignKey: 'user_id', as: 'company' });
Company.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Company.hasMany(Internship, { foreignKey: 'company_id', as: 'internships' });
Internship.belongsTo(Company, { foreignKey: 'company_id', as: 'company' });

User.hasMany(Application, { foreignKey: 'student_id', as: 'applications' });
Application.belongsTo(User, { foreignKey: 'student_id', as: 'student' });
Internship.hasMany(Application, { foreignKey: 'internship_id', as: 'applications' });
Application.belongsTo(Internship, { foreignKey: 'internship_id', as: 'internship' });

Application.hasMany(StatusHistory, { foreignKey: 'application_id', as: 'statusHistory' });
StatusHistory.belongsTo(Application, { foreignKey: 'application_id', as: 'application' });
User.hasMany(StatusHistory, { foreignKey: 'actor_id', as: 'statusChanges' });
StatusHistory.belongsTo(User, { foreignKey: 'actor_id', as: 'actor' });

Application.hasMany(Interview, { foreignKey: 'application_id', as: 'interviews' });
Interview.belongsTo(Application, { foreignKey: 'application_id', as: 'application' });

User.hasMany(Notification, { foreignKey: 'user_id', as: 'notifications' });
Notification.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

module.exports = {
  Application,
  Company,
  Interview,
  Internship,
  Notification,
  Sequelize,
  StatusHistory,
  StudentProfile,
  User,
  sequelize
};
