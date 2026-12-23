const { DataTypes } = require('sequelize')
const sequelize = require('../config/database')

// Master tables (mmt_): the choices of the project form, kept in the
// database so they can be changed without a release. Laid out as in the
// Sagarmanthan Portal: <key>_id, <key>_name and status (1 = in use).
//
// Projects store the chosen name (not the id), so a project keeps its value
// if a master row is later renamed or switched off.

function defineMaster(modelName, tableName, key, extra = {}) {
  return sequelize.define(
    modelName,
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: `${key}_id` },
      name: { type: DataTypes.STRING(200), allowNull: false, unique: true, field: `${key}_name` },
      sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      status: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      createdBy: { type: DataTypes.INTEGER, allowNull: true },
      updatedBy: { type: DataTypes.INTEGER, allowNull: true },
      ...extra,
    },
    { tableName, underscored: true, timestamps: true }
  )
}

// Move this ABOVE all models using lookupOptions
const lookupOptions = (tableName) => ({
  tableName,
  underscored: true,
  timestamps: true,
  createdAt: 'created_date',
  updatedAt: 'updated_date',
})

// Short code of a master row, as in the master table spec. Optional until
// codes are agreed for the existing rows.
const code = (field) => ({ code: { type: DataTypes.STRING(10), allowNull: true, field } })

const MmtFundingCategory = defineMaster('MmtFundingCategory', 'mmt_funding_category', 'funding_category')
const MmtFundingAgency = defineMaster('MmtFundingAgency', 'mmt_funding_agency', 'funding_agency', {
  fundingCategoryId: { type: DataTypes.INTEGER, allowNull: false },
})
const MmtPlan = defineMaster('MmtPlan', 'mmt_plan', 'plan')
const MmtDivision = defineMaster('MmtDivision', 'mmt_division', 'division', code('division_code'))
const MmtDepartment = defineMaster('MmtDepartment', 'mmt_department', 'department', code('department_code'))
const MmtIslandGroup = defineMaster('MmtIslandGroup', 'mmt_island_group', 'island_group', code('group_code'))
// The old portal did not tie islands to a group, so island_group_id may be empty
const MmtIsland = defineMaster('MmtIsland', 'mmt_island', 'island', {
  islandGroupId: { type: DataTypes.INTEGER, allowNull: true },
  ...code('island_code'),
})
const MmtCriticality = defineMaster('MmtCriticality', 'mmt_criticality', 'criticality')
const MmtQuarter = defineMaster('MmtQuarter', 'mmt_quarter', 'quarter')
// Mr., Mrs. ... of a user
const MmtTitle = defineMaster('MmtTitle', 'mmt_title', 'title')

// Rows of the sub-stage date tables. The code and the API name a sub-stage by
// its key, which must not change; tbl_project_substage stores the id.
const MmtProjectSubstage = sequelize.define(
  'MmtProjectSubstage',
  {
    // Not an identity column: the ids are fixed and saved on project rows
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: false,
      field: 'sub_stage_id',
    },
    stageId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: 'stage_id',
    },
    name: {
      type: DataTypes.STRING(150),
      allowNull: false,
      field: 'sub_stage_name',
    },
    // Order of the rows within their stage
    sortOrder: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      field: 'sort_order',
    },
    // Text of the "Not Applicable" checkbox; empty = the sub-stage has none
    notApplicableLabel: {
      type: DataTypes.STRING(100),
      allowNull: true,
      field: 'not_applicable_label',
    },
    status: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    updatedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },  
  lookupOptions('mmt_project_sub_stage')
)

const MmtProjectStage = sequelize.define(
  'MmtProjectStage',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'stage_id' },
    name: { type: DataTypes.STRING(100), allowNull: false, field: 'stage_name' },
    status: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    createdBy: { type: DataTypes.INTEGER, allowNull: true },
    updatedBy: { type: DataTypes.INTEGER, allowNull: true },
  },
  lookupOptions('mmt_project_stage')
)

// Managed on the Master Management page, like the lists above
const MmtUserRole = defineMaster('MmtUserRole', 'mmt_user_role', 'user_role', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'role_id' },
  name: { type: DataTypes.STRING(100), allowNull: false, unique: true, field: 'role_name' },
  roleCode: { type: DataTypes.STRING(50), allowNull: false, field: 'role_code' },
  createdBy: { type: DataTypes.INTEGER, allowNull: false, field: 'created_by' },
  updatedBy: { type: DataTypes.INTEGER, allowNull: true, field: 'updated_by' },
  createdAt: { type: DataTypes.DATE, field: 'created_date' },
  updatedAt: { type: DataTypes.DATE, field: 'updated_date' },
})

// role_code is required by the table, but the page only asks for a name:
// derive it, e.g. "Nodal Officer" -> NODAL_OFFICER
MmtUserRole.beforeSave((row) => {
  const now = sequelize.literal('SYSDATETIME()')
  row.setDataValue('updatedAt', now)
  if (row.isNewRecord) row.setDataValue('createdAt', now)
})
MmtUserRole.beforeValidate((row) => {
  if (!row.roleCode && row.name) {
    row.roleCode = row.name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 50)
  }
})

// Response key → model: the plain name lists of GET /api/masters
const MASTERS = {
  fundingCategories: MmtFundingCategory,
  fundingAgencies: MmtFundingAgency,
  plans: MmtPlan,
  divisions: MmtDivision,
  departments: MmtDepartment,
  islandGroups: MmtIslandGroup,
  islands: MmtIsland,
  criticalities: MmtCriticality,
  quarters: MmtQuarter,
  titles: MmtTitle,
  userRoles: MmtUserRole,
}

module.exports = {
  MASTERS,
  MmtFundingCategory,
  MmtPlan,
  MmtDivision,
  MmtDepartment,
  MmtIslandGroup,
  MmtIsland,
  MmtCriticality,
  MmtQuarter,
  MmtTitle,
  MmtProjectSubstage,
  MmtProjectStage,
  MmtUserRole,
  MmtFundingAgency
}
