module.exports = (sequelize, DataTypes) => sequelize.define('StatusHistory', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  application_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  from_status: {
    type: DataTypes.ENUM(
      'Submitted',
      'Under Review',
      'Shortlisted',
      'Interview Scheduled',
      'Selected',
      'Rejected',
      'Withdrawn'
    )
  },
  to_status: {
    type: DataTypes.ENUM(
      'Submitted',
      'Under Review',
      'Shortlisted',
      'Interview Scheduled',
      'Selected',
      'Rejected',
      'Withdrawn'
    ),
    allowNull: false
  },
  actor_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  }
}, {
  tableName: 'status_history',
  underscored: true,
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false,
  indexes: [{
    fields: ['application_id']
  }]
});
