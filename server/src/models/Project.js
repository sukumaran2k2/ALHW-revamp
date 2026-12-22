const { DataTypes } = require('sequelize')
const sequelize = require('../config/database')
const { PROJECT_STATUS } = require('../constants/projects')

// DECIMAL comes back as a string on some drivers: hand out a number
const decimal = (name, precision, scale, extra = {}) => ({
  type: DataTypes.DECIMAL(precision, scale),
  allowNull: true,
  ...extra,
  get() {
    const value = this.getDataValue(name)
    return value === null || value === undefined ? value : Number(value)
  },
})

const optionalText = (length, extra = {}) => ({ type: DataTypes.STRING(length), allowNull: true, ...extra })
const optionalDate = () => ({ type: DataTypes.DATEONLY, allowNull: true })

const percent = (field) => ({
  type: DataTypes.INTEGER,
  allowNull: true,
  field,
  validate: { min: 0, max: 100 },
})

const Project = sequelize.define(
  'Project',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    projectCode: {
      type: DataTypes.STRING(20),
      allowNull: false,
      unique: true,
      field: 'project_code',
    },
    name: {
      type: DataTypes.STRING(500),
      allowNull: false,
      validate: { notEmpty: { msg: 'Project name is required' } },
    },
    // Rupees crore
    cost: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      validate: { min: { args: [0], msg: 'Cost cannot be negative' } },
      get() {
        const value = this.getDataValue('cost')
        return value === null || value === undefined ? value : Number(value)
      },
    },
    // Stage and criticality are checked against their master tables by the controller
     criticality: {
      type: DataTypes.STRING(40),
      allowNull: false,
      defaultValue: 'Not Available',
    },
    location: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },
    physicalProgress: percent('physical_progress'),
    financialProgress: percent('financial_progress'),
    targetCompletionDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
      field: 'target_completion_date',
    },
    remarks: {
      type: DataTypes.STRING(1000),
      allowNull: true,
    },

    // Project Details form of the old portal
    referenceNumber: optionalText(100),
    brief: optionalText(2000),
    fundingCategory: optionalText(100),
    fundingAgency: optionalText(200),
    // PLAN is a reserved word in SQL Server
    plan: optionalText(50, { field: 'plan_type' }),
    division: optionalText(100),
    department: optionalText(100),
    islandGroup: optionalText(50),
    island: optionalText(100),
    latitude: decimal('latitude', 9, 6),
    longitude: decimal('longitude', 9, 6),
    expectedStartDate: optionalDate(),
    expectedEndDate: optionalDate(),

    // Tendering / award and completion (rupees crore)
    awardedCost: decimal('awardedCost', 12, 2),
    actualCompletionDate: optionalDate(),
    closureCost: decimal('closureCost', 12, 2),
    // 1 = active, 0 = dropped (PROJECT_STATUS)
    status: {
      type: DataTypes.TINYINT,
      allowNull: false,
      defaultValue: PROJECT_STATUS.ACTIVE,
      validate: { isIn: [Object.values(PROJECT_STATUS)] },
    },
    // When the project last moved to another stage
    stageUpdatedDate: { type: DataTypes.DATE, allowNull: false, field: 'stage_updated_date' },
    
    // Last stage whose sub-stages are completed: 1 = Prefeasibility / DPR, 2 = Tendering / Award
    // currentStageId: { type: DataTypes.INTEGER, allowNull: true, field: 'current_stage_id' },
    currentStageId: { type: DataTypes.INTEGER, allowNull: true, defaultValue: 1, field: 'current_stage_id' },

    createdBy: { type: DataTypes.INTEGER, allowNull: false, field: 'created_by' },
    updatedBy: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: 'updated_by',
    },
  },
  {
    tableName: 'tbl_project',
    underscored: true,
    timestamps: true,
  }
)

module.exports = Project
