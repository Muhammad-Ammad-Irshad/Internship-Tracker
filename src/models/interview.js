module.exports = (sequelize, DataTypes) => sequelize.define('Interview', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  application_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  scheduled_at: {
    type: DataTypes.DATE,
    allowNull: false
  },
  location_or_link: {
    type: DataTypes.STRING,
    allowNull: false
  },
  notes: DataTypes.TEXT
}, {
  tableName: 'interviews',
  underscored: true,
  timestamps: false
});
