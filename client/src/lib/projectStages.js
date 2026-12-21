
import { currentStageKey, STAGE_KEY_BY_ID } from './projectWorkflow'

const DAY_MS = 24 * 60 * 60 * 1000

// One tab per main stage, followed by Dropped.
export const stageTabs = (stages = []) => [
  ...stages
    .filter((stage) => STAGE_KEY_BY_ID[stage.id])
    .map((stage) => ({
      key: STAGE_KEY_BY_ID[stage.id],
      label: stage.name,
      stageId: stage.id,
    })),
  { key: 'dropped', label: 'Dropped' },
]

export const tabForKey = (tabs, key) =>
  tabs.find((tab) => tab.key === key) ?? tabs[0]

// Main stage is stored in tbl_project.current_stage_id.
export function tabKeyOf(project) {
  if (project.status === 'Dropped') return 'dropped'

  return STAGE_KEY_BY_ID[Number(project.currentStageId)] ?? null
}

const num = (value) =>
  value === null || value === undefined || value === ''
    ? null
    : Number(value)

export function scheduleStatus(project, today = new Date()) {
  const end = project.expectedEndDate
  if (!end) return null

  const due = new Date(`${String(end).slice(0, 10)}T00:00:00`)
  const midnight = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  )

  const late = Math.floor((midnight - due) / DAY_MS)

  if (late > 0 && (num(project.physicalProgress) ?? 0) < 100) {
    return {
      label: `Delayed by ${late} Day${late === 1 ? '' : 's'}`,
      delayed: true,
      days: late,
    }
  }

  return { label: 'On time', delayed: false, days: 0 }
}

export function toListRow(project, stages, dropDecisions = {}) {
  const schedule = scheduleStatus(project)
  const drop = dropDecisions[project.id]
  const cost = num(project.cost)
  const stageKey = currentStageKey(project)

  return {
    ...project,

    tabKey: tabKeyOf(project),

    referenceNumber: project.referenceNumber ?? null,

    estimatedCost: cost,

    awardedCost:
      num(project.awardedCost) ??
      (['implementation', 'completion'].includes(stageKey) ? cost : null),

    closureCost: num(project.closureCost),

    division: project.division ?? null,
    plan: project.plan ?? null,
    fundingCategory: project.fundingCategory ?? null,
    islandGroup: project.islandGroup ?? null,
    island: project.island ?? null,

    estimatedStartDate: project.expectedStartDate ?? null,
    estimatedEndDate: project.expectedEndDate ?? null,

    // Keep the main-stage tracking information.
    currentStageId: project.currentStageId ?? null,
    stageUpdatedDate: project.stageUpdatedDate ?? null,

    scheduleLabel: schedule?.label ?? null,
    scheduleDelayed: schedule?.delayed ?? false,
    delayDays: schedule?.days ?? 0,

    dropReason: drop?.reason ?? project.dropReason ?? null,
    droppedOn: drop?.decidedAt ?? project.droppedOn ?? null,
  }
}
