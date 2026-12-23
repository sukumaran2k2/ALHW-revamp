// Starting rows of the lookup and master tables the code relies on. Each table
// is filled once, when empty; after that the database is the only source, so
// change the rows there and not here. Also sets password_status for users who changed their password before the
// column existed. Safe to run on every start.
const { Op } = require('sequelize')
const {
  MmtProjectStage,
  MmtProjectSubstage,
  MmtUserRole,
  MmtCriticality,
  MmtQuarter,
  MmtTitle,
  User,
} = require('../models')
const { ROLES } = require('../constants/roles')

// Ids and names as the spec gives them

const PROJECT_STAGES = [
  { id: 1, name: 'Project Planning', status: true },
  { id: 2, name: 'Under Tendering', status: true },
  { id: 3, name: 'Under Implementation', status: true },
  { id: 4, name: 'Completed', status: true },
]


const PROJECT_SUBSTAGES = [
  { id: 1, key: 'prefeasibility', name: 'Pre-feasibility Survey', stageId: 1, sortOrder: 1 },
  { id: 2, key: 'dpr', name: 'DPR Preparation', stageId: 1, sortOrder: 2, notApplicableLabel: 'DPR Not Applicable' },
  { id: 5, name: 'Tech. Sanction obtained', stageId: 2, sortOrder: 1 },
  { id: 6, name: 'Tender Document approved', stageId: 2, sortOrder: 2, notApplicableLabel: 'Not Applicable' },
  { id: 7, name: 'Tender Notice Issued', stageId: 2, sortOrder: 3, notApplicableLabel: 'Not Applicable' },
  { id: 8, name: 'Technical Evaluation completed', stageId: 2, sortOrder: 4, notApplicableLabel: 'Not Applicable' },
  { id: 9, name: 'Financial Evaluation completed', stageId: 2, sortOrder: 5, notApplicableLabel: 'Not Applicable' },
  { id: 10, name: 'Sanction of Competent Authority obtained for Award', stageId: 2, sortOrder: 6, notApplicableLabel: 'Not Applicable' },
  { id: 3, key: 'tendering', name: 'Work Awarded / LOA Issued', stageId: 2, sortOrder: 7 },
  { id: 4, key: 'award', name: 'Award of Contract', stageId: 2, sortOrder: 8 },
  { id: 11, name: 'Contract Agreement Signed', stageId: 2, sortOrder: 9 },
]

const NAME_LISTS = [
  [MmtCriticality, ['High Critical', 'Medium Critical', 'Low Critical', 'Not Available', 'Project Completed']],
  [MmtQuarter, ['Q1', 'Q2', 'Q3', 'Q4']],
  [MmtTitle, ['Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Er.']],
]

const USER_ROLES = [
  [ROLES.SUPER_ADMIN, 'SA'],
  [ROLES.ADMIN, 'ADMIN'],
  [ROLES.NODAL_OFFICER, 'NO'],
]

// async function seedStages() {
//   if (!(await MmtProjectStage.count())) {
//     await MmtProjectStage.bulkCreate(PROJECT_STAGES)
//     console.log('[db] filled mmt_project_stage')
//   }
//   // Rows from before these columns existed
//   for (const { id, key, projectStage, stepLabel, stepHint } of PROJECT_STAGES) {
//     await MmtProjectStage.update({ key, projectStage, stepLabel, stepHint }, { where: { id, key: null } })
//   }
//   // Databases filled before this stage was relabelled; a label edited by hand is left alone
//   const planning = PROJECT_STAGES.find((s) => s.key === 'planning')
//   const [relabelled] = await MmtProjectStage.update(
//     { stepLabel: planning.stepLabel },
//     { where: { key: 'planning', stepLabel: 'Prefeasibility / DPR' } }
//   )
//   if (relabelled) console.log(`[db] mmt_project_stage: relabelled the planning stage "${planning.stepLabel}"`)
//   const [rehinted] = await MmtProjectStage.update(
//     { stepHint: planning.stepHint },
//     { where: { key: 'planning', stepHint: 'Survey & DPR preparation' } }
//   )
//   if (rehinted) console.log(`[db] mmt_project_stage: changed the planning stage hint to "${planning.stepHint}"`)
//   const tendering = PROJECT_STAGES.find((s) => s.key === 'tendering')
//   const [renamed] = await MmtProjectStage.update(
//     { stepLabel: tendering.stepLabel },
//     { where: { key: 'tendering', stepLabel: 'Tendering / Award' } }
//   )
//   if (renamed) console.log(`[db] mmt_project_stage: relabelled the tendering stage "${tendering.stepLabel}"`)
//   if (!(await MmtProjectSubstage.count())) {
//     await MmtProjectSubstage.bulkCreate(PROJECT_SUBSTAGES)
//     console.log('[db] filled mmt_project_sub_stage')
//   }
// }


async function seedStages() {
  if (!(await MmtProjectStage.count())) {
    await MmtProjectStage.bulkCreate(PROJECT_STAGES)
    console.log('[db] filled mmt_project_stage')
  }

  if (!(await MmtProjectSubstage.count())) {
    await MmtProjectSubstage.bulkCreate(PROJECT_SUBSTAGES)
    console.log('[db] filled mmt_project_sub_stage')
  }
}


async function seedLookups() {
  await seedStages()
  for (const [Model, names] of NAME_LISTS) {
    if (await Model.count()) continue
    await Model.bulkCreate(names.map((name, i) => ({ name, sortOrder: i + 1 })))
    console.log(`[db] filled ${Model.getTableName()}`)
  }
  if (!(await MmtUserRole.count())) {
    // One at a time so the model's hooks run; created_by is required (0 = loaded by the system)
    for (const [name, roleCode] of USER_ROLES) {
      await MmtUserRole.create({ name, roleCode, createdBy: 0 })
    }
    console.log('[db] filled mmt_user_role')
  }
  // The permission rules compare role names exactly; some databases were
  // filled with "SUPER ADMIN"
  for (const row of await MmtUserRole.findAll()) {
    const name = Object.values(ROLES).find((r) => r.toLowerCase() === row.name.toLowerCase())
    if (name && name !== row.name) {
      await MmtUserRole.update({ name }, { where: { id: row.id } })
      console.log(`[db] mmt_user_role: renamed "${row.name}" to "${name}"`)
    }
  }

  const [marked] = await User.update(
    { passwordStatus: true },
    { where: { passwordStatus: false, passwordChangedAt: { [Op.ne]: null } }, hooks: false }
  )
  if (marked) console.log(`[db] set password_status for ${marked} user(s) who had changed their password`)
}

module.exports = { seedLookups, seedStages }
