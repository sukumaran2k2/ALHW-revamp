const { DataTypes } = require('sequelize')
const sequelize = require('../config/database')

// Transaction tables (tbl_) for the records kept per project by the stage workbench: cost revisions, sub-stage
// dates, implementation activities, expenditure,
// outcomes and uploaded files. Index names are given so the SQL Server
// scripts in database/ can create the same ones.

// Factories, not shared objects: Sequelize writes into each attribute
// definition (its field name), so one object must never serve two attributes
const id = () => ({ type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true })
const projectId = () => ({ type: DataTypes.INTEGER, allowNull: false })
const userRef = () => ({ type: DataTypes.INTEGER, allowNull: true })
const date = (allowNull = true) => ({ type: DataTypes.DATEONLY, allowNull })

// DECIMAL comes back as a string on some drivers: hand out a number
const decimal = (name, precision, scale, allowNull = false) => ({
  type: DataTypes.DECIMAL(precision, scale),
  allowNull,
  get() {
    const value = this.getDataValue(name)
    return value === null || value === undefined ? value : Number(value)
  },
})

const options = (tableName, indexes, extra = {}) => ({ tableName, underscored: true, timestamps: true, indexes, ...extra })
// History rows are written once and never changed
const appendOnly = { updatedAt: false }

// Every change of the approved project cost, with the reason
const ProjectCostRevision = sequelize.define(
  'ProjectCostRevision',
  {
    id: id(),
    projectId: projectId(),
    previousCost: decimal('previousCost', 12, 2),
    revisedCost: decimal('revisedCost', 12, 2),
    remarks: { type: DataTypes.STRING(300), allowNull: false },
    revisedBy: userRef(),
  },
  options('tbl_project_cost_revision', [{ name: 'tbl_project_cost_revision_project_id', fields: ['project_id'] }], appendOnly)
)

// Every change of a sub-stage's planned dates, with the reason. The latest
// dates are in ProjectSubstage. (The table is not named after
// tbl_project_substage_revision, which db/upgrade.js drops.)
const ProjectDateRevision = sequelize.define(
  'ProjectDateRevision',
  {
    id: id(),
    projectId: projectId(),
    // Row of mmt_project_sub_stage
    substageId: { type: DataTypes.INTEGER, allowNull: false },
    previousStart: date(),
    previousEnd: date(),
    revisedStart: date(),
    revisedEnd: date(),
    remarks: { type: DataTypes.STRING(300), allowNull: false },
    revisedBy: userRef(),
  },
  options('tbl_project_date_revision', [{ name: 'tbl_project_date_revision_project_id', fields: ['project_id'] }], appendOnly)
)

// One row of the Prefeasibility / DPR and Tendering / Award date tables
const ProjectSubstage = sequelize.define(
  'ProjectSubstage',
  {
    id: id(),
    projectId: projectId(),
    // Row of mmt_project_sub_stage
    substageId: { type: DataTypes.INTEGER, allowNull: false },
    plannedStart: date(),
    plannedEnd: date(),
    actualStart: date(),
    actualEnd: date(),
    notApplicable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    createdBy: userRef(),
    updatedBy: userRef(),
  },
  options('tbl_project_substage', [{ name: 'tbl_project_substage_project_substage_id', unique: true, fields: ['project_id', 'substage_id'] }])
)

// Main milestone created by the user
const ProjectMilestone = sequelize.define(
  'ProjectMilestone',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      field: 'milestone_id',
    },
    projectId: projectId(),

    milestoneName: {
      type: DataTypes.STRING(1000),
      allowNull: false,
    },

    // Original allocated weightage; never overwritten by progress
    weightage: decimal('weightage', 10, 2),

    sortOrder: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },

    status: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },

    createdBy: userRef(),
    updatedBy: userRef(),
  },
  options('tbl_project_milestone', [
    {
      name: 'tbl_project_milestone_project_id',
      fields: ['project_id'],
    },
  ])
)

// User-created sub-stages under each milestone
const ProjectMilestoneStage = sequelize.define(
  'ProjectMilestoneStage',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      field: 'milestone_sub_stage_id',
    },
    milestoneId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },

    milestoneSubStageName: {
      type: DataTypes.STRING(1000),
      allowNull: false,
    },

    weightage: decimal('weightage', 10, 2),

    targetStart: date(),
    targetEnd: date(),
    actualStart: date(),
    actualEnd: date(),

    sortOrder: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },

    status: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },

    createdBy: userRef(),
    updatedBy: userRef(),
  },
  options('tbl_project_milestone_stage', [
    {
      name: 'tbl_project_milestone_stage_milestone_id',
      fields: ['milestone_id'],
    },
  ])
)

// Milestone & Delay: activities of the work and their progress
const ProjectActivity = sequelize.define(
  'ProjectActivity',
  {
    id: id(),
    projectId: projectId(),
    activity: { type: DataTypes.STRING(500), allowNull: false },
    startDate: date(false),
    endDate: date(false),
    revisedStartDate: date(),
    revisedEndDate: date(),
    progress: { type: DataTypes.INTEGER, allowNull: true },
    updatedBy: userRef(),
  },
  options('tbl_project_activity', [{ name: 'tbl_project_activity_project_id', fields: ['project_id'] }])
)

// Expenditure booked per financial year and quarter (rupees crore)
const ProjectExpenditure = sequelize.define(
  'ProjectExpenditure',
  {
    id: id(),
    projectId: projectId(),

    amount: decimal('amount', 12, 2),

    financialYear: {
      type: DataTypes.STRING(9),
      allowNull: false,
    },

    // Calendar year and month (1-12) of the expenditure; the controller always sets
    // both. Nullable in the table so they can be added to one that already has rows.
    year: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },

    month: {
      type: DataTypes.TINYINT,
      allowNull: true,
      validate: { min: 1, max: 12 },
    },

    quarter: {
      type: DataTypes.STRING(2),
      allowNull: false,
    },

    createdBy: userRef(),
    updatedBy: userRef(),
  },
  options('tbl_project_expenditure', [
    {
      name: 'tbl_project_expenditure_project_year_month',
      unique: true,
      fields: ['project_id', 'financial_year', 'month'],
    },
  ])
)

// An uploaded file. The bytes are on disk (UPLOAD_DIR) under storedName.
const ProjectFile = sequelize.define(
  'ProjectFile',
  {
    id: id(),
    projectId: projectId(),
    // document | image | substage | completion_certificate
    category: { type: DataTypes.STRING(30), allowNull: false },
    // The sub-stage a substage file belongs to: row of mmt_project_sub_stage
    substageId: { type: DataTypes.INTEGER, allowNull: true },
    // Document Name, for documents
    title: { type: DataTypes.STRING(200), allowNull: true },
    originalName: { type: DataTypes.STRING(255), allowNull: false },
    storedName: { type: DataTypes.STRING(100), allowNull: false },
    mimeType: { type: DataTypes.STRING(100), allowNull: false },
    sizeBytes: { type: DataTypes.INTEGER, allowNull: false },
    uploadedBy: userRef(),
    // Kept for the spec; files are replaced, not edited, so these stay empty for now.
    // A plain column, not a Sequelize timestamp, so existing rows may leave it empty.
    updatedBy: userRef(),
    updatedAt: { type: DataTypes.DATE, allowNull: true, field: 'updated_at' },
    // 1 = active (the spec's document status)
    status: {
      type: sequelize.getDialect() === 'mssql' ? DataTypes.TINYINT : DataTypes.SMALLINT,
      allowNull: false,
      defaultValue: 1,
    },
  },
  options('tbl_project_file', [{ name: 'tbl_project_file_project_category', fields: ['project_id', 'category'] }], appendOnly)
)

module.exports = {
  ProjectCostRevision,
  ProjectDateRevision,
  ProjectSubstage,
  ProjectActivity,
  ProjectExpenditure,
  ProjectFile,
  ProjectMilestone,
  ProjectMilestoneStage,
}
