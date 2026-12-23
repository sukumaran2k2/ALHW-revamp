const { MASTERS, MmtProjectStage, MmtProjectSubstage, MmtUserRole } = require('../models')
const { badRequest } = require('../utils/httpError')

// Checks that each given value is an in-use row of its master table.
// checks: [[value, mastersKey, label], ...]; empty values are skipped.
async function checkMasterValues(checks) {
  for (const [value, key, label] of checks) {
    if (value === undefined || value === null || value === '') continue
    const found = await MASTERS[key].findOne({ where: { name: value, status: true }, attributes: ['id'] })
    if (!found) throw badRequest(`${label} "${value}" is not one of the listed choices`)
  }
}

// The workflow stages, in order
const activeStages = () => MmtProjectStage.findAll({ where: { status: true }, order: [['id', 'ASC']] })

// The stage whose value a project stores, e.g. "Under Tendering"; null when unknown
const findStageByValue = (projectStage) => MmtProjectStage.findOne({ where: { projectStage, status: true } })

// // The stage with this key; null when it is missing or switched off
// const findStageByKey = (key) => MmtProjectStage.findOne({ where: { key, status: true } })


// The stage with this id; null when it is missing or switched off
const findStageById = (id) => MmtProjectStage.findOne({ where: { id, status: true } })


// The sub-stages with their stage, in order
// The sub-stages, in order (stageId is already a column, so no join is needed)
const activeSubstages = () =>
  MmtProjectSubstage.findAll({ where: { status: true }, order: [['stageId', 'ASC'], ['sortOrder', 'ASC'], ['id', 'ASC']] })

async function activeRoleNames() {
  const rows = await MmtUserRole.findAll({ where: { status: true }, attributes: ['name'], order: [['sortOrder', 'ASC'], ['name', 'ASC']] })
  return rows.map((r) => r.name)
}

module.exports = { checkMasterValues, activeStages, findStageByValue, findStageById, activeSubstages, activeRoleNames }