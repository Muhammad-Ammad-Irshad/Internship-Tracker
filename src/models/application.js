module.exports = (sequelize, DataTypes) => sequelize.define('Application', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  student_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  internship_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  status: {
    type: DataTypes.ENUM(
      'Submitted',
      'Under Review',
      'Shortlisted',
      'Interview Scheduled',
      'Selected',
      'Rejected',
      'Withdrawn'
    ),
    allowNull: false,
    defaultValue: 'Submitted'
  },
  snapshot: {
    type: DataTypes.JSONB,
    allowNull: false
  },
  cv_snapshot_path: DataTypes.STRING
}, {
  tableName: 'applications',
  underscored: true,
  timestamps: false,
  indexes: [{
    unique: true,
    fields: ['student_id', 'internship_id']
  }, {
    fields: ['internship_id', 'status']
  }]
});
