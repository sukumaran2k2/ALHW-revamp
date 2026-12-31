const { Project, DropRequest } = require('../models')
// const { PROJECT_STATUS, DROP_REQUEST_STATUS, STAGE_KEYS } = require('../constants/projects')
const { DROP_DECIDER_ROLES } = require('../constants/roles')
const { badRequest, conflict, notFound } = require('../utils/httpError')
const {
   pick,
  parseId,
  requireString,
  requireNumber,
  requireDate,
  optionalDate,
  optionalNumber,
  optionalText,
  checkOrder,
  notFuture,
} = require('../utils/validate')
const { userSummary, pendingRequest, findProject, isDropped, assertEditable, findEditableProject, createWithNextCode, toResponse } = require('../services/project.service')
// const { checkMasterValues, findStageByKey, findStageByValue } = require('../services/master.service')
// const { updateCurrentStage } = require('../services/currentStage.service') 
const { PROJECT_STATUS, DROP_REQUEST_STATUS } = require('../constants/projects')
const { checkMasterValues, activeSubstages } = require('../services/master.service')
const { updateCurrentStage, CURRENT_STAGE } = require('../services/currentStage.service')


// Optional text columns of the Project Details form, with their length limits
const TEXT_FIELDS = {
  remarks: ['Remarks', 1000],
  referenceNumber: ['Project Reference Number', 100],
  brief: ['Project Brief', 2000],
  fundingCategory: ['Funding Agency Category', 100],
  fundingAgency: ['Funding Agency', 200],
  plan: ['Plan', 50],
  division: ['Division', 100],
  department: ['Department', 100],
  islandGroup: ['Island Group', 50],
  island: ['Island', 100],
}

const NUMBER_FIELDS = {
  // physicalProgress: ['Physical Progress', { min: 0, max: 100 }],
  // financialProgress: ['Financial Progress', { min: 0, max: 100 }],
  latitude: ['Latitude', { min: -90, max: 90 }],
  longitude: ['Longitude', { min: -180, max: 180 }],
  techSanctionCost: ['Tech. Sanction Cost', { min: 0 }],
  awardedCost: ['Awarded Cost', { min: 0 }],
  closureCost: ['Closure Cost', { min: 0 }],
}

const DATE_FIELDS = {
  expectedStartDate: 'Expected Start Date',
  expectedEndDate: 'Expected End Date',
  actualCompletionDate: 'Actual Completion Date',
}

// What a new project must have: the required fields of the Project Details form
const REQUIRED_ON_CREATE = {
  name: 'Project name',
  cost: 'Project Cost',
  referenceNumber: 'Project Reference Number',
  brief: 'Project Brief',
  criticality: 'Criticality',
  fundingCategory: 'Funding Agency Category',
  plan: 'Plan',
  division: 'Division',
  department: 'Department',
  islandGroup: 'Island Group',
  island: 'Island',
  latitude: 'Latitude',
  longitude: 'Longitude',
  expectedStartDate: 'Expected Start Date',
  expectedEndDate: 'Expected End Date',
}

// All a new project may be given. Progress, stage, award and completion are
// entered later, in their own stages.
const CREATE_FIELDS = [...Object.keys(REQUIRED_ON_CREATE), 'remarks', 'fundingAgency']

// The changes a request may make, cleaned and checked. Keys that are absent
// stay as they are; an empty value clears an optional field.
function cleanChanges(body = {}) {
  const changes = {}
  if (body.name !== undefined) changes.name = optionalText(requireString(body.name, 'Project name'), 'Project name', 500)
  if (body.cost !== undefined && body.cost !== '' && body.cost !== null) {
    changes.cost = optionalNumber(body.cost, 'Project Cost', { min: 0 })
  }
  // for (const key of ['stage', 'criticality']) {
  //   if (body[key] !== undefined) changes[key] = requireString(body[key], key === 'stage' ? 'Stage' : 'Criticality')
  // }

  if (body.criticality !== undefined) changes.criticality = requireString(body.criticality, 'Criticality')

  for (const [key, [label, max]] of Object.entries(TEXT_FIELDS)) {
    const value = optionalText(body[key], label, max)
    if (value !== undefined) changes[key] = value
  }
  for (const [key, [label, limits]] of Object.entries(NUMBER_FIELDS)) {
    const value = optionalNumber(body[key], label, limits)
    if (value !== undefined) changes[key] = value
  }
  
  for (const [key, label] of Object.entries(DATE_FIELDS)) {
    const value = optionalDate(body[key], label)
    if (value !== undefined) changes[key] = value
  }
  notFuture(changes.actualCompletionDate, 'Actual Completion Date')
  return changes
}

// Fields that hold a choice from a master table
const checkMasterFields = (values) =>
  checkMasterValues([
    [values.fundingCategory, 'fundingCategories', 'Funding Agency Category'],
    [values.plan, 'plans', 'Plan'],
    [values.division, 'divisions', 'Division'],
    [values.department, 'departments', 'Department'],
    [values.islandGroup, 'islandGroups', 'Island Group'],
    [values.island, 'islands', 'Island'],
    [values.criticality, 'criticalities', 'Criticality'],
  ])

const checkExpectedDates = ({ expectedStartDate, expectedEndDate }) =>
  checkOrder(expectedStartDate, expectedEndDate, 'Expected End Date cannot be before the Expected Start Date')

// What a stage needs before a project may enter it
// async function checkStageEntry(project, merged) {
//   if (merged.stage === project.stage) return
//   const stage = await findStageByValue(merged.stage)
//   if (!stage) throw badRequest('Unknown project stage')
//   if (stage.key === STAGE_KEYS.IMPLEMENTATION && !(merged.awardedCost > 0)) {
//     throw badRequest('Enter the awarded cost before moving the project to implementation')
//   }
//   if (stage.key === STAGE_KEYS.COMPLETION && (!merged.actualCompletionDate || !(merged.closureCost > 0))) {
//     throw badRequest('Enter the actual completion date and the closure cost before completing the project')
//   }
// }
// async function checkStageEntry(project, merged) {
//   if (merged.stage === project.stage) return
//   const stage = await findStageByValue(merged.stage)
//   if (!stage) throw badRequest('Unknown project stage')
//   if (stage.key === STAGE_KEYS.IMPLEMENTATION && !(merged.awardedCost > 0)) {
//     throw badRequest('Enter the awarded cost before moving the project to implementation')
//   }
//   if (stage.key === STAGE_KEYS.COMPLETION && (!merged.actualCompletionDate || !(merged.closureCost > 0))) {
//     throw badRequest('Enter the actual completion date and the closure cost before completing the project')
//   }
// }

exports.listProjects = async (req, res) => {
  const projects = await Project.findAll({
    include: [pendingRequest],
    order: [['id', 'ASC']],
  })
  res.json(projects.map(toResponse))
}

// Every project from every stage, dropped ones included
exports.exportProjects = async (req, res) => {
  const projects = await Project.findAll({
    attributes: [
      'id','projectCode', 'name', 'referenceNumber', 'cost', 'expectedStartDate', 'expectedEndDate',
      'criticality', 'brief', 'fundingCategory','fundingAgency', 'plan', 'division',
      'department', 'islandGroup', 'island', 'latitude', 'longitude', 'actualCompletionDate', 'closureCost','awardedCost','techSanctionCost','currentStageId',
    ],
    order: [['id', 'ASC']],
  })

   const [dates] = await Project.sequelize.query(`
    SELECT ps.project_id, ps.substage_id, ss.sub_stage_name,
           MIN(ps.actual_start) AS actual_start,
           MAX(ps.actual_end) AS actual_end
    FROM tbl_project_substage ps
    LEFT JOIN mmt_project_sub_stage ss ON ss.sub_stage_id = ps.substage_id
    GROUP BY ps.project_id, ps.substage_id, ss.sub_stage_name
  `)

  const byProject = {}
  for (const d of dates) {
    byProject[d.project_id] ??= {}
    byProject[d.project_id][d.substage_id] = {
      name: d.sub_stage_name ?? `Substage ${d.substage_id}`,
      start: d.actual_start,
      end: d.actual_end,
    }
  }

    const [spent] = await Project.sequelize.query(`
    SELECT project_id, SUM(amount) AS total
    FROM tbl_project_expenditure
    GROUP BY project_id
  `)
  const spentByProject = new Map(spent.map((s) => [s.project_id, Number(s.total)]))
  const [stageRows] = await Project.sequelize.query(`
  SELECT stage_id, stage_name
  FROM mmt_project_stage
`)
const stageNames = new Map(stageRows.map((s) => [Number(s.stage_id), s.stage_name]))

  const [physical] = await Project.sequelize.query(`
    SELECT t.project_id, AVG(t.progress) AS progress
    FROM (
      SELECT m.project_id, m.milestone_id,
             COALESCE(
               SUM(CASE WHEN s.actual_end IS NOT NULL THEN s.weightage ELSE 0 END) * 100.0
                 / NULLIF(SUM(s.weightage), 0),
               0
             ) AS progress
      FROM tbl_project_milestone m
      LEFT JOIN tbl_project_milestone_stage s ON s.milestone_id = m.milestone_id
      GROUP BY m.project_id, m.milestone_id
    ) t
    GROUP BY t.project_id
  `)
  const physicalByProject = new Map(
    physical.map((r) => [r.project_id, Math.round(Number(r.progress) * 100) / 100])
  )

   res.json(
    projects.map((p) => {
      const data = p.get({ plain: true })
      const spentTotal = spentByProject.get(p.id) ?? null
      const awarded = Number(data.awardedCost)

      return {
      ...data,
      stageName: stageNames.get(Number(data.currentStageId)) ?? null, // add this
      substages: byProject[p.id] ?? {},
      expenditureTillDate: spentTotal,
      // No awarded cost means there is nothing to divide by
      physicalProgress: physicalByProject.get(p.id) ?? null,
      financialProgress: awarded > 0 ? Math.round(((spentTotal ?? 0) / awarded) * 10000) / 100 : null,
    }
  })
)
} 
exports.getProject = async (req, res) => {
  res.json(toResponse(await findProject(req.params.id)))
}

// Adds a project from its Project Details
exports.createProject = async (req, res) => {
  const details = cleanChanges(pick(req.body, CREATE_FIELDS))

  for (const [key, label] of Object.entries(REQUIRED_ON_CREATE)) {
    if (details[key] === undefined || details[key] === null) {
      throw badRequest(`${label} is required`)
    }
  }

  if (!(details.cost > 0)) {
    throw badRequest('Project Cost must be more than 0')
  }

  checkExpectedDates(details)
  await checkMasterFields(details)

  const project = await createWithNextCode({
    ...details,

    currentStageId: CURRENT_STAGE.PLANNING,
    stageUpdatedDate: new Date(),
    status: PROJECT_STATUS.ACTIVE,

    createdBy: req.user.id,
    updatedBy: req.user.id,
  })

  res.status(201).json(
    toResponse(await findProject(project.id))
  )
}

exports.updateProject = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const submitMove = req.body?.submitMove === true
  const changes = cleanChanges(req.body)

  await checkMasterFields(
    Object.fromEntries(
      Object.entries(changes).filter(
        ([key, value]) => value !== project[key]
      )
    )
  )

  const merged = {
    ...project.get({ plain: true }),
    ...changes,
  }

  checkExpectedDates(merged)

  const masters = submitMove ? await activeSubstages() : null

  await Project.sequelize.transaction(async (transaction) => {
        // Lock the project row until this transaction ends (SQL Server)
  await Project.sequelize.query(
      'SELECT id FROM tbl_project WITH (UPDLOCK, HOLDLOCK) WHERE id = :id',
      { replacements: { id: project.id }, transaction }
    )

    const lockedProject = await Project.findByPk(project.id, { transaction })
    if (!lockedProject) throw notFound('Project not found')

    // It may have been completed or dropped since it was first read
    assertEditable(lockedProject)

    // Fix 7: the cost changes only through Revise Cost
    if (changes.cost !== undefined && changes.cost !== lockedProject.cost) {
      throw badRequest('Use Revise Cost to change the project cost')
    }

    // Fix 7: a new awarded cost cannot be below the amount spent
    if (changes.awardedCost !== undefined && changes.awardedCost !== lockedProject.awardedCost) {
      const [[row]] = await Project.sequelize.query(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM tbl_project_expenditure WHERE project_id = :id',
        { replacements: { id: project.id }, transaction }
      )
      if (Number(changes.awardedCost ?? 0) < Number(row.total)) {
        throw badRequest('Awarded cost cannot be less than the amount already spent')
      }
    }

    // Save the submitted form values first.
    await lockedProject.update(
      {
        ...changes,
        updatedBy: req.user.id,
      },
      { transaction }
    )

    // Only Submit & Move sends submitMove: true.
    // A normal Save never changes the stage.
    if (submitMove) {
      const targetStageId = Number(lockedProject.currentStageId) + 1

      if (targetStageId > CURRENT_STAGE.COMPLETION) {
        throw conflict('This project has already completed all stages')
      }

      await updateCurrentStage(lockedProject.id, req.user.id, transaction, targetStageId, masters)
    }
  })

  res.json(toResponse(await findProject(project.id)))
}


// ── Drop requests ─────────────────────────────────────────────

const requestIncludes = [
  { model: Project, as: 'project', attributes: ['id', 'projectCode', 'name', 'cost', 'currentStageId', 'status'] },
  { ...userSummary, as: 'requester' },
  { ...userSummary, as: 'decider' },
]


exports.createDropRequest = async (req, res) => {
  const project = await findProject(req.params.id)

  if (isDropped(project)) {
    throw conflict('This project has already been dropped')
  }

  if (project.currentStageId === CURRENT_STAGE.COMPLETION) {
    throw conflict('A completed project cannot be dropped')
  }

  if (project.dropRequests?.length) {
    throw conflict('A drop request for this project is already awaiting a decision')
  }

  const reason = requireString(req.body?.reason, 'Reason')

  const request = await DropRequest.create({
    projectId: project.id,
    requestedBy: req.user.id,
    reason,
  })

  res.status(201).json(
    await DropRequest.findByPk(request.id, {
      include: requestIncludes,
    })
  )
}

// Those who decide requests see all of them; others only the ones they raised
exports.listDropRequests = async (req, res) => {
  const where = {}
  if (!DROP_DECIDER_ROLES.includes(req.user.role)) where.requestedBy = req.user.id
  if (req.query.status && Object.values(DROP_REQUEST_STATUS).includes(req.query.status)) {
    where.status = req.query.status
  }
  const projectId = req.query.projectId ? parseId(req.query.projectId, 'project id') : null
  if (projectId) where.projectId = projectId

  const requests = await DropRequest.findAll({ where, include: requestIncludes, order: [['createdAt', 'DESC']] })
  res.json(requests)
}

exports.decideDropRequest = async (req, res) => {
const { decision, remarks } = req.body ?? {}
      if (decision === 'approve') {
      // Lock the project so it cannot be completed while we check it
      await Project.sequelize.query(
        'SELECT id FROM tbl_project WITH (UPDLOCK, HOLDLOCK) WHERE id = :id',
        { replacements: { id: request.projectId }, transaction }
      )
      const target = await Project.findByPk(request.projectId, { transaction })
      if (target?.currentStageId === CURRENT_STAGE.COMPLETION) {
        throw conflict('A completed project cannot be dropped')
      }
      await Project.update(
        { status: PROJECT_STATUS.DROPPED, updatedBy: req.user.id },
        { where: { id: request.projectId }, transaction }
      )
    }
const trimmedRemarks = typeof remarks === 'string' ? remarks.trim() : ''
  if (decision === 'reject' && !trimmedRemarks) throw badRequest('Give a reason for rejecting the request')

const request = await DropRequest.findByPk(parseId(req.params.requestId, 'request id'))
if (!request) throw notFound('Drop request not found')

if (Number(request.requestedBy) === Number(req.user.id)) {
  throw conflict('You cannot decide your own drop request')
}

await DropRequest.sequelize.transaction(async (transaction) => {
    // Only a still-pending request changes, so two Admins deciding at the
    // same moment cannot both succeed
    const [changed] = await DropRequest.update(
      {
        status: decision === 'approve' ? DROP_REQUEST_STATUS.APPROVED : DROP_REQUEST_STATUS.REJECTED,
        decidedBy: req.user.id,
        decidedAt: new Date(),
        decisionRemarks: trimmedRemarks || null,
      },
      { where: { id: request.id, status: DROP_REQUEST_STATUS.PENDING }, transaction }
    )
    if (changed === 0) throw conflict('This request has already been decided')
    // Only the approval drops the project; a rejected one stays active
    if (decision === 'approve') {
      await Project.update(
        { status: PROJECT_STATUS.DROPPED, updatedBy: req.user.id },
        { where: { id: request.projectId }, transaction }
      )
    }
  })

  res.json(await DropRequest.findByPk(request.id, { include: requestIncludes }))
}