
const { Project, ProjectSubstage } = require('../models')
const { STAGE_KEY_BY_ID } = require('../constants/stages')
const { badRequest } = require('../utils/httpError')

const CURRENT_STAGE = {
  PLANNING: 1,
  TENDERING: 2,
  IMPLEMENTATION: 3,
  COMPLETION: 4,
}

// Recalculate the current stage independently for each project.

async function updateCurrentStage(projectId, userId, transaction, targetStageId, masters) {
  const project = await Project.findByPk(projectId, { transaction })

  if (!project) {
    throw new Error(`Project ${projectId} not found`)
  }

  const rows = await ProjectSubstage.findAll({
    where: { projectId },
    transaction,
  })

  const saved = new Map(
    rows.map((r) => [Number(r.substageId), r])
  )

  const stageDone = (stageKey) => {
    const substages = masters.filter(
      (m) => STAGE_KEY_BY_ID[m.stageId] === stageKey
    )

    return (
      substages.length > 0 &&
      substages.every((m) => {
        const row = saved.get(Number(m.id))
        return Boolean(
          row && (row.notApplicable || (row.actualStart && row.actualEnd))
        )
      })
    )
  }

  const current = Number(project.currentStageId)

  // Only allow moving to the immediately next stage.
  if (targetStageId !== current + 1) {
    throw badRequest('Invalid stage transition')
  }

  if (targetStageId === CURRENT_STAGE.TENDERING) {
    if (!stageDone('planning')) {
      throw badRequest('Complete all Project Planning actual dates before submitting')
    }
  }

  if (targetStageId === CURRENT_STAGE.IMPLEMENTATION) {
    const key = (n) => String(n ?? '').replace(/\s+/g, '').toLowerCase()
    const awardDone = ['Work Awarded / LOA Issued', 'Award of Contract', 'Contract Agreement Signed']
      .every((name) => {
        const m = masters.find((x) => key(x.name) === key(name))
        const row = m && saved.get(Number(m.id))
        return Boolean(row && !row.notApplicable && row.actualStart && row.actualEnd)
      })
    if (!awardDone) throw badRequest('Enter the actual dates of all award sub-stages')

    if (!(Number(project.techSanctionCost) > 0)) {
      throw badRequest('Enter Tech. Sanction Cost before moving to Implementation')
    }

    if (!(Number(project.awardedCost) > 0)) {
      throw badRequest('Enter Awarded Cost before moving to Implementation')
    }
  }

  if (targetStageId === CURRENT_STAGE.COMPLETION) {
    if (!project.actualCompletionDate) {
      throw badRequest('Enter Actual Completion Date before completing the project')
    }

    if (!(Number(project.closureCost) > 0)) {
      throw badRequest('Enter Closure Cost before completing the project')
    }
  }

  await project.update(
    {
      currentStageId: targetStageId,
      stageUpdatedDate: new Date(),
      updatedBy: userId,
    },
    { transaction }
  )

  return targetStageId
}


module.exports = {
  updateCurrentStage,
  CURRENT_STAGE,
}
