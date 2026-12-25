
const FULL = 100
const SCALE = 100
const NAME_MAX = 500

export { FULL, NAME_MAX }

export const DATE_KEYS = [
  'targetStart',
  'targetEnd',
  'actualStart',
  'actualEnd',
]

export const num = (value) => {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export const pct = (value) => {
  const n = num(value)
  return n === null ? '-' : n.toFixed(2)
}

export const toHundredths = (value) => {
  const n = num(value)
  return n === null ? 0 : Math.round(n * SCALE)
}

export const fromHundredths = (value) => {
  return Number((Number(value || 0) / SCALE).toFixed(2))
}

export const near = (a, b) => {
  return Math.abs(toHundredths(a) - toHundredths(b)) <= 1
}

export const daysBetween = (start, end) => {
  if (!start || !end) return 0

  const a = new Date(`${start}T00:00:00`)
  const b = new Date(`${end}T00:00:00`)

  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0

  return Math.round((b - a) / 86400000)
}

export const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `milestone-${Date.now()}-${Math.random().toString(36).slice(2)}`

export const parseWeightage = (value) => {
  const n = num(value)
  if (n === null || n < 0 || n > FULL) return null
  return fromHundredths(toHundredths(n))
}

export const validateItem = (item) => {
  if (!String(item?.name ?? '').trim()) {
    return 'Please enter a name.'
  }

  const weight = num(item?.weightage)

  if (weight === null || weight < 0 || weight > FULL) {
    return 'Enter a valid weightage between 0 and 100.'
  }

  return null
}

const totalWeight = (items = []) =>
  items.reduce((sum, item) => sum + toHundredths(item.weightage), 0)

export const milestoneRange = (milestones = [], exclude = null) => {
  const used = totalWeight(
    milestones.filter((m) => m.id !== exclude?.id)
  )

  return {
    used,
    max: Math.max(0, toHundredths(FULL) - used),
    remaining: Math.max(0, toHundredths(FULL) - used),
  }
}

export const stageRange = (milestone, exclude = null) => {
  const stages = (milestone?.stages || []).filter(
    (stage) => stage.id !== exclude?.id
  )

  const used = totalWeight(stages)
  const parentWeight = toHundredths(milestone?.weightage)

  return {
    used,
    max: Math.max(0, parentWeight - used),
    remaining: Math.max(0, parentWeight - used),
  }
}

export const canAdd = (range) => (range?.max ?? 0) > 0

export const statusOf = (item, today) => {
  if (item?.actualEnd) {
    return { key: 'completed', delay: 0 }
  }

  if (item?.actualStart) {
    return { key: 'progress', delay: 0 }
  }

  if (item?.targetEnd && today) {
    const delay = daysBetween(item.targetEnd, today)

    if (delay > 0) {
      return { key: 'delayed', delay }
    }
  }

  return { key: 'notStarted', delay: 0 }
}

export const rollUp = (milestone) => {
  const stages = Array.isArray(milestone?.stages)
    ? milestone.stages
    : []

  const stageWeight = fromHundredths(totalWeight(stages))

  const earned = fromHundredths(
    stages.reduce(
      (sum, stage) =>
        sum + (stage.actualEnd ? toHundredths(stage.weightage) : 0),
      0
    )
  )

  const progress =
    stageWeight > 0
      ? Math.min(100, (earned / stageWeight) * 100)
      : stages.length === 0 && milestone.actualEnd
        ? 100
        : 0

  const allCompleted =
    stages.length > 0 && stages.every((s) => Boolean(s.actualEnd))

  const anyProgress = stages.some((s) => Boolean(s.actualStart))
  const anyDelayed = stages.some((s) => s.status?.key === 'delayed')

  let status = milestone.status

  if (stages.length > 0) {
    status = allCompleted
      ? { key: 'completed', delay: 0 }
      : anyProgress
        ? { key: 'progress', delay: 0 }
        : anyDelayed
          ? stages.find((s) => s.status?.key === 'delayed').status
          : { key: 'notStarted', delay: 0 }
  }

  const completedWeightage = earned
  const totalStageWeight = stageWeight

  return {
    ...milestone,
    earned,
    stageWeight,
    completedWeightage,
    totalStageWeight,
    progress,
    doneCount: stages.filter((s) => Boolean(s.actualEnd)).length,
    stageCount: stages.length,
    status: status || { key: 'notStarted', delay: 0 },
  }
}

const makeMilestone = (values = {}) => ({
  id: values.id || newId(),
  name: String(values.name ?? '').trim(),
  weightage: num(values.weightage) ?? 0,
  targetStart: values.targetStart || null,
  targetEnd: values.targetEnd || null,
  actualStart: values.actualStart || null,
  actualEnd: values.actualEnd || null,
  stages: Array.isArray(values.stages) ? values.stages : [],
})

const makeStage = (values = {}) => ({
  id: values.id || newId(),
  name: String(values.name ?? '').trim(),
  weightage: num(values.weightage) ?? 0,
  targetStart: values.targetStart || null,
  targetEnd: values.targetEnd || null,
  actualStart: values.actualStart || null,
  actualEnd: values.actualEnd || null,
})

export const scheduleReducer = (state, action) => {
  switch (action.type) {
    case 'addMilestone':
      return [...state, makeMilestone(action.values)]

    case 'updateMilestone':
      return state.map((m) =>
        m.id === action.id
          ? { ...m, ...action.values }
          : m
      )

    case 'removeMilestone':
      return state.filter((m) => m.id !== action.id)

    case 'addStage':
      return state.map((m) =>
        m.id === action.milestoneId
          ? {
              ...m,
              stages: [...(m.stages || []), makeStage(action.values)],
            }
          : m
      )

    case 'updateStage':
      return state.map((m) =>
        m.id === action.milestoneId
          ? {
              ...m,
              stages: (m.stages || []).map((s) =>
                s.id === action.id
                  ? { ...s, ...action.values }
                  : s
              ),
            }
          : m
      )

    case 'removeStage':
      return state.map((m) =>
        m.id === action.milestoneId
          ? {
              ...m,
              stages: (m.stages || []).filter((s) => s.id !== action.id),
            }
          : m
      )

    case 'replaceAll':
      return Array.isArray(action.milestones)
        ? action.milestones
        : []

    default:
      return state
  }
}

const storageKey = (projectId) =>
  `alhw:milestone-schedule:${projectId ?? 'new'}`

export const loadSchedule = (projectId) => {
  if (typeof window === 'undefined') return []

  try {
    const stored = window.localStorage.getItem(storageKey(projectId))
    if (!stored) return []

    const parsed = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export const saveSchedule = (projectId, milestones) => {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(
      storageKey(projectId),
      JSON.stringify(milestones || [])
    )
  } catch (error) {
    console.error('Unable to save milestone schedule:', error)
  }
}
