module.exports = (sequelize, DataTypes) => sequelize.define('Internship', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  company_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  required_skills: {
    type: DataTypes.ARRAY(DataTypes.STRING),
    allowNull: false,
    defaultValue: []
  },
  location: {
    type: DataTypes.STRING,
    allowNull: false
  },
  positions: {
    type: DataTypes.INTEGER,
    allowNull: false,
    validate: {
      min: 1
    }
  },
  closes_at: {
    type: DataTypes.DATE,
    allowNull: false
  },
  approval_status: {
    type: DataTypes.ENUM('pending', 'approved', 'rejected'),
    allowNull: false,
    defaultValue: 'pending'
  },
  rejection_reason: DataTypes.TEXT
}, {
  tableName: 'internships',
  underscored: true,
  timestamps: false,
  indexes: [{
    fields: ['company_id']
  }, {
    fields: ['required_skills'],
    using: 'gin'
  }]
});
