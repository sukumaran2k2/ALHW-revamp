// Milestone schedule of a project: pure data logic, no React.
//
//   Milestone (Item)              name, weightage in % of the contract price
//     Stage for Payment (sub)     name, weightage, target and actual dates
//
// Weightage rules (checked in hundredths of a percent, so 0.1 + 0.2 adds up):
//   - all milestones together add up to at most 100 %
//   - the stages of a milestone add up to at most that milestone's weightage
//   - a milestone cannot go below the total of its stages
// A milestone with stages takes its dates from them; one without stages
// carries its own dates.

import { SAMPLE_SCHEDULE } from './milestoneSample'

export const FULL = 10000 // 100 % in hundredths
export const NAME_MAX = 1000
export const DATE_KEYS = ['targetStart', 'targetEnd', 'actualStart', 'actualEnd']
export const BLANK_DATES = { targetStart: '', targetEnd: '', actualStart: '', actualEnd: '' }

// ── Numbers and dates ─────────────────────────────────────────

export const num = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
export const pct = (v) => (v === null || v === undefined ? '-' : `${Number(v).toFixed(2)}`)
export const toHundredths = (v) => Math.round((num(v) ?? 0) * 100)
export const fromHundredths = (h) => h / 100
export const near = (a, b) => Math.abs(a - b) < 0.005

const DAY = 86400000
const toTime = (iso) => new Date(`${iso}T00:00:00`).getTime()
export const daysBetween = (a, b) => Math.round((toTime(b) - toTime(a)) / DAY)
const minDate = (list) => list.filter(Boolean).sort()[0] ?? ''
const maxDate = (list) => list.filter(Boolean).sort().at(-1) ?? ''
const sumHundredths = (list) => list.reduce((s, x) => s + toHundredths(x.weightage), 0)

export const newId = (prefix) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`}`

// ── Status and roll-up ────────────────────────────────────────

// { key, delay } from the dates as of today; delay in days past the target end
export function statusOf({ targetEnd, actualStart, actualEnd }, today) {
  if (actualEnd) return { key: 'completed', delay: 0 }
  if (targetEnd && today > targetEnd) return { key: 'delayed', delay: daysBetween(targetEnd, today) }
  if (actualStart) return { key: 'progress', delay: 0 }
  return { key: 'notStarted', delay: 0 }
}

// Dates, status and progress of a milestone, from its stages when it has any.
// Progress counts only completed stages: their weightage over all its stages'.
export function rollUp(m, today) {
  const stages = m.stages ?? []
  if (!stages.length) {
    const status = statusOf(m, today)
    const weight = num(m.weightage) ?? 0
    const done = status.key === 'completed'
    return { ...m, status, stageWeight: weight, earned: done ? weight : 0, progress: done ? 100 : 0, doneCount: done ? 1 : 0 }
  }
  const stageWeight = stages.reduce((s, x) => s + (num(x.weightage) ?? 0), 0)
  const done = stages.filter((x) => x.status.key === 'completed')
  const earned = done.reduce((s, x) => s + (num(x.weightage) ?? 0), 0)
  const r = {
    ...m,
    stageWeight,
    earned,
    doneCount: done.length,
    progress: stageWeight > 0 ? (earned / stageWeight) * 100 : 0,
    targetStart: minDate(stages.map((x) => x.targetStart)),
    targetEnd: maxDate(stages.map((x) => x.targetEnd)),
    actualStart: minDate(stages.map((x) => x.actualStart)),
    actualEnd: done.length === stages.length ? maxDate(stages.map((x) => x.actualEnd)) : '',
  }
  // A milestone with any delayed stage is delayed
  const late = stages.filter((x) => x.status.key === 'delayed')
  const status = late.length ? { key: 'delayed', delay: Math.max(...late.map((x) => x.status.delay)) } : statusOf(r, today)
  return { ...r, status }
}

// ── Weightage limits ──────────────────────────────────────────

// Allowed weightage, in hundredths, for a milestone (new when `milestone` is null)
export function milestoneRange(milestones, milestone = null) {
  const others = sumHundredths(milestones.filter((m) => m.id !== milestone?.id))
  return {
    min: Math.max(1, milestone ? sumHundredths(milestone.stages ?? []) : 0),
    max: FULL - others,
    others,
    total: FULL,
  }
}

// Allowed weightage, in hundredths, for a stage of `parent` (new when `stage` is null)
export function stageRange(parent, stage = null) {
  const total = toHundredths(parent.weightage)
  const others = sumHundredths((parent.stages ?? []).filter((s) => s.id !== stage?.id))
  return { min: 1, max: total - others, others, total }
}

export const canAdd = (range) => range.max >= range.min

// ── Validation ────────────────────────────────────────────────

// Parses a weightage typed by the user into hundredths; null when not a number
// with at most two decimals
export function parseWeightage(text) {
  const s = String(text ?? '').trim()
  if (!/^\d+(\.\d{1,2})?$|^\.\d{1,2}$/.test(s)) return null
  return Math.round(Number(s) * 100)
}

// First problem with the form, or '' when it can be saved.
// kind: 'milestone' | 'stage'; range from milestoneRange / stageRange;
// siblingNames: names of the other milestones, or of the other stages of the same milestone
export function validateItem({ form, kind, range, siblingNames, withDates, today }) {
  const label = kind === 'milestone' ? 'Milestone' : 'Stage'
  const name = form.name.trim()
  if (!name) return `Enter the ${label.toLowerCase()} name.`
  if (name.length > NAME_MAX) return `The name can be at most ${NAME_MAX} characters.`
  if (siblingNames.some((n) => n.trim().toLowerCase() === name.toLowerCase()))
    return kind === 'milestone' ? 'Another milestone already has this name.' : 'Another stage of this milestone already has this name.'

  if (String(form.weightage).trim() === '') return 'Enter the weightage.'
  const w = parseWeightage(form.weightage)
  if (w === null) return 'Weightage must be a number with at most two decimals, e.g. 12.5 or 0.35.'
  if (w < 1) return 'Weightage must be greater than 0.'
  if (w > range.max) {
    const left = pct(fromHundredths(Math.max(0, range.max)))
    return kind === 'milestone'
      ? `Milestones can add up to 100% at most. Other milestones already take ${pct(fromHundredths(range.others))}%, which leaves ${left}%.`
      : `Stages can add up to the milestone's ${pct(fromHundredths(range.total))}% at most. Other stages already take ${pct(fromHundredths(range.others))}%, which leaves ${left}%.`
  }
  if (w < range.min)
    return `Its stages already add up to ${pct(fromHundredths(range.min))}%. Lower or remove stages before going below that.`

  if (withDates) {
    const { targetStart, targetEnd, actualStart, actualEnd } = form
    if (targetStart && targetEnd && targetEnd < targetStart) return 'Target end date cannot be before target start date.'
    if (actualEnd && !actualStart) return 'Enter the actual start date before the actual end date.'
    if (actualStart && actualEnd && actualEnd < actualStart) return 'Actual end date cannot be before actual start date.'
    if ((actualStart && actualStart > today) || (actualEnd && actualEnd > today)) return 'Actual dates cannot be in the future.'
  }
  return ''
}

// ── Changes to the schedule ───────────────────────────────────

const pickDates = (o) => Object.fromEntries(DATE_KEYS.map((k) => [k, o?.[k] ?? '']))

export function scheduleReducer(milestones, action) {
  const mapMilestone = (id, fn) => milestones.map((m) => (m.id === id ? fn(m) : m))
  switch (action.type) {
    case 'addMilestone':
      return [...milestones, { ...BLANK_DATES, ...action.values, id: newId('m'), stages: [] }]
    case 'updateMilestone':
      return mapMilestone(action.id, (m) => ({ ...m, ...action.values }))
    case 'removeMilestone':
      return milestones.filter((m) => m.id !== action.id)
    case 'addStage':
      // The milestone's own dates give way to its stages' dates
      return mapMilestone(action.milestoneId, (m) => ({
        ...m,
        ...BLANK_DATES,
        stages: [...m.stages, { ...BLANK_DATES, ...action.values, id: newId('s') }],
      }))
    case 'updateStage':
      return mapMilestone(action.milestoneId, (m) => ({
        ...m,
        stages: m.stages.map((s) => (s.id === action.id ? { ...s, ...action.values } : s)),
      }))
    case 'removeStage':
      return mapMilestone(action.milestoneId, (m) => ({ ...m, stages: m.stages.filter((s) => s.id !== action.id) }))
    default:
      throw new Error(`Unknown schedule action: ${action.type}`)
  }
}

// ── Browser storage (until the schedule lives in the database) ──

const storageKey = (projectId) => `alhw:milestones:${projectId ?? 'new'}`
// Dates-only store of the first preview: carried over once when present
const legacyKey = (projectId) => `alhw:milestone-dates:${projectId ?? 'new'}`

const cleanItem = (o, prefix) => ({
  id: typeof o?.id === 'string' && o.id ? o.id : newId(prefix),
  name: typeof o?.name === 'string' ? o.name : '',
  weightage: num(o?.weightage) ?? 0,
  ...pickDates(o),
})

const readJson = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

export function loadSchedule(projectId) {
  const saved = readJson(storageKey(projectId))
  if (Array.isArray(saved)) {
    return saved.map((m) => ({ ...cleanItem(m, 'm'), stages: (Array.isArray(m?.stages) ? m.stages : []).map((s) => cleanItem(s, 's')) }))
  }
  const dates = readJson(legacyKey(projectId))
  const legacy = dates && typeof dates === 'object' && !Array.isArray(dates) ? dates : {}
  return SAMPLE_SCHEDULE.map((m) => ({
    ...m,
    ...(legacy[m.id] ? pickDates(legacy[m.id]) : {}),
    stages: m.stages.map((s) => ({ ...s, ...(legacy[s.id] ? pickDates(legacy[s.id]) : {}) })),
  }))
}

export function saveSchedule(projectId, milestones) {
  localStorage.setItem(storageKey(projectId), JSON.stringify(milestones))
}
