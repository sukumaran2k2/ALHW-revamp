// Helpers for the stages of the project form. The stages and sub-stages come
// from the database (useMasters().stages / .substages). Their keys say which
// screen and rules they have: details, planning, tendering, implementation, completion.

export const stageIndex = (stages, key) => stages.findIndex((s) => STAGE_KEY_BY_ID[s.id] === key)

export const STAGE_KEY_BY_ID = { 1: 'planning', 2: 'tendering', 3: 'implementation', 4: 'completion' }

export const projectStageOf = (stages, key) => stages.find((s) => STAGE_KEY_BY_ID[s.id] === key)?.projectStage
// export const projectStageOf = (stages = [], key) =>
//   stages.find((s) => Number(s.id) === Number(
//     Object.keys(STAGE_KEY_BY_ID).find(
//       (id) => STAGE_KEY_BY_ID[id] === key
//     )
//   ))?.projectStage

// The key of the stage a project is in, from current_stage_id
export function currentStageKey(project) {
  const id = Number(
    project?.currentStageId ?? project?.current_stage_id
  )

  return STAGE_KEY_BY_ID[id] ?? 'planning'
}

// "2026-27" style financial years from 2015-16 to next year
export function financialYears(today = new Date()) {
  const lastStart = today.getMonth() >= 3 ? today.getFullYear() + 1 : today.getFullYear()
  const years = []
  for (let y = lastStart; y >= 2015; y--) years.push(`${y}-${String((y + 1) % 100).padStart(2, '0')}`)
  return years
}


export const todayIso = () => new Date().toISOString().slice(0, 10)
