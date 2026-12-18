const { Project, ProjectSubstage } = require('../models')
const { activeSubstages } = require('./master.service')

const CURRENT_STAGE = { PLANNING: 1, TENDERING: 2, IMPLEMENTATION: 3, COMPLETION: 4 }

// current_stage_id = the stage now in progress
async function updateCurrentStage(projectId, userId, transaction) {
  const project = await Project.findByPk(projectId, { transaction })
  const masters = await activeSubstages()
  const rows = await ProjectSubstage.findAll({ where: { projectId }, transaction })
  const saved = new Map(rows.map((r) => [r.substageId, r]))

  const stageDone = (stageKey) => {
    const subs = masters.filter((m) => m.stage.key === stageKey)
    return (
      subs.length > 0 &&
      subs.every((m) => {
        const row = saved.get(m.id)
        return Boolean(row && (row.notApplicable || (row.actualStart && row.actualEnd)))
      })
    )
  }

  // A completed project stays completed
  const completed =
    project.currentStageId === CURRENT_STAGE.COMPLETION ||
    (Boolean(project.actualCompletionDate) && Number(project.closureCost) > 0)
  // Old projects already in implementation have no sub-stage dates
  const oldImplementation = rows.length === 0 && project.currentStageId === CURRENT_STAGE.IMPLEMENTATION

  let currentStageId = CURRENT_STAGE.IMPLEMENTATION
  if (completed) currentStageId = CURRENT_STAGE.COMPLETION
  else if (oldImplementation) currentStageId = CURRENT_STAGE.IMPLEMENTATION
  else if (!stageDone('planning')) currentStageId = CURRENT_STAGE.PLANNING
  else if (!stageDone('tendering') || !(Number(project.awardedCost) > 0)) currentStageId = CURRENT_STAGE.TENDERING

  const stageChanged = currentStageId !== project.currentStageId
  await project.update(
    { currentStageId, ...(stageChanged && { stageUpdatedDate: new Date() }), updatedBy: userId },
    { transaction }
  )
}

module.exports = { updateCurrentStage, CURRENT_STAGE }