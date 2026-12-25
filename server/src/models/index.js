const sequelize = require('../config/database')
const User = require('./User')
const UserSession = require('./UserSession')
const PasswordResetToken = require('./PasswordResetToken')
const Project = require('./Project')
const DropRequest = require('./DropRequest')
const records = require('./projectRecords')
const masters = require('./masters')

// const {
//   ProjectCostRevision,
//   ProjectDateRevision,
//   ProjectSubstage,
//   ProjectActivity,
//   ProjectExpenditure,
//   ProjectOutcome,
//   ProjectFile,
// } = records
const {
  ProjectCostRevision,
  ProjectDateRevision,
  ProjectSubstage,
  ProjectActivity,
  ProjectExpenditure,
  ProjectFile,
  ProjectMilestone,
  ProjectMilestoneStage,
} = records

// Associations without database-level cascades: SQL Server refuses multiple
// cascade paths, and rows here are never hard-deleted anyway.
const noCascade = { onDelete: 'NO ACTION', onUpdate: 'NO ACTION' }

User.hasMany(UserSession, { foreignKey: 'userId', ...noCascade })
UserSession.belongsTo(User, { foreignKey: 'userId', ...noCascade })

User.hasMany(PasswordResetToken, { foreignKey: 'userId', ...noCascade })
PasswordResetToken.belongsTo(User, { foreignKey: 'userId', ...noCascade })

Project.hasMany(DropRequest, { foreignKey: 'projectId', as: 'dropRequests', ...noCascade })
DropRequest.belongsTo(Project, { foreignKey: 'projectId', as: 'project', ...noCascade })
DropRequest.belongsTo(User, { foreignKey: 'requestedBy', as: 'requester', ...noCascade })
DropRequest.belongsTo(User, { foreignKey: 'decidedBy', as: 'decider', ...noCascade })
Project.belongsTo(User, { foreignKey: 'updatedBy', as: 'editor', ...noCascade })

// Project records: rows belong to one project; the user columns say who made them
for (const [Model, as, userKey] of [
  [ProjectCostRevision, 'costRevisions', 'revisedBy'],
  [ProjectDateRevision, 'dateRevisions', 'revisedBy'],
  [ProjectSubstage, 'substages', 'updatedBy'],
  [ProjectActivity, 'activities', 'updatedBy'],
  [ProjectExpenditure, 'expenditures', 'updatedBy'],
  [ProjectFile, 'files', 'uploadedBy'],
]) {
  Project.hasMany(Model, { foreignKey: 'projectId', as, ...noCascade })
  Model.belongsTo(Project, { foreignKey: 'projectId', ...noCascade })
  Model.belongsTo(User, { foreignKey: userKey, as: 'user', ...noCascade })
}

// Project Milestone associations
Project.hasMany(ProjectMilestone, {
  foreignKey: 'projectId',
  as: 'milestones',
  ...noCascade,
})

ProjectMilestone.belongsTo(Project, {
  foreignKey: 'projectId',
  as: 'project',
  ...noCascade,
})

ProjectMilestone.hasMany(ProjectMilestoneStage, {
  foreignKey: 'milestoneId',
  as: 'stages',
  ...noCascade,
})

ProjectMilestoneStage.belongsTo(ProjectMilestone, {
  foreignKey: 'milestoneId',
  as: 'milestone',
  ...noCascade,
})

ProjectMilestone.belongsTo(User, {
  foreignKey: 'updatedBy',
  as: 'user',
  ...noCascade,
})

ProjectMilestoneStage.belongsTo(User, {
  foreignKey: 'updatedBy',
  as: 'user',
  ...noCascade,
})

// Master tables
masters.MmtIsland.belongsTo(masters.MmtIslandGroup, { foreignKey: 'islandGroupId', as: 'islandGroup', ...noCascade })
masters.MmtProjectSubstage.belongsTo(masters.MmtProjectStage, { foreignKey: 'stageId', as: 'stage', ...noCascade })
ProjectSubstage.belongsTo(masters.MmtProjectSubstage, { foreignKey: 'substageId', as: 'master', ...noCascade })
ProjectDateRevision.belongsTo(masters.MmtProjectSubstage, { foreignKey: 'substageId', as: 'master', ...noCascade })
ProjectFile.belongsTo(masters.MmtProjectSubstage, { foreignKey: 'substageId', as: 'master', ...noCascade })

const { MASTERS, ...masterModels } = masters

// module.exports = { sequelize, User, UserSession, PasswordResetToken, Project, DropRequest, ...records, ...masterModels, MASTERS }
module.exports = {
  sequelize,
  User,
  UserSession,
  PasswordResetToken,
  Project,
  DropRequest,
  ...records,
  ...masterModels,
  MASTERS,
}
