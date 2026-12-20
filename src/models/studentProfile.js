module.exports = (sequelize, DataTypes) => sequelize.define('StudentProfile', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    unique: true
  },
  program: {
    type: DataTypes.STRING,
    allowNull: false
  },
  semester: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  cgpa: {
    type: DataTypes.DECIMAL(3, 2),
    allowNull: false
  },
  skills: {
    type: DataTypes.ARRAY(DataTypes.STRING),
    allowNull: false,
    defaultValue: []
  },
  phone: DataTypes.STRING,
  cv_path: DataTypes.STRING,
  cv_original_name: DataTypes.STRING
}, {
  tableName: 'student_profiles',
  underscored: true,
  timestamps: false
});
