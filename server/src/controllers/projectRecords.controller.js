const {
  Project,
  DropRequest,
  ProjectCostRevision,
  ProjectDateRevision,
  ProjectSubstage,
  ProjectActivity,
  ProjectExpenditure,
  ProjectFile,
  ProjectMilestone,
  ProjectMilestoneStage,
  sequelize,
} = require('../models')
const { Op } = require('sequelize')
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
const { checkMasterValues, activeSubstages } = require('../services/master.service')
const {
  userSummary,
  pendingRequest,
  findProject,
  fileIncludes,
  fileToResponse,
  findEditableProject,
  createWithNextCode,
  toResponse,
} = require('../services/project.service')

const {
  PROJECT_STATUS,
  DROP_REQUEST_STATUS,
} = require('../constants/projects')

const { CURRENT_STAGE } = require('../services/currentStage.service')


const byUser = { association: 'user', attributes: ['id', 'userName'] }

// ── Everything the workbench shows besides the project itself ─

async function loadSubstages(projectId) {
  const rows = await ProjectSubstage.findAll({
    where: { projectId },
    include: [{ association: 'master', attributes: ['id', 'name'] }],
  })

  return Object.fromEntries(
    rows
      .filter((row) => row.master?.id != null)
      .map((row) => {
        const { master, ...values } = row.get({ plain: true })
        return [String(master.id), values]
      })
  )
}


const loadCostRevisions = (projectId) =>
  ProjectCostRevision.findAll({ where: { projectId }, include: [byUser], order: [['id', 'ASC']] })

// substage: the key of the sub-stage each revision belongs to

// Return date revisions with their database substage IDs.
async function loadDateRevisions(projectId) {
  const rows = await ProjectDateRevision.findAll({
    where: { projectId },
    include: [
      byUser,
      { association: 'master', attributes: ['id', 'name'] },
    ],
    order: [['id', 'ASC']],
  })

  return rows.map((row) => {
    const { master, ...values } = row.get({ plain: true })

    return {
      ...values,
      substageId: master?.id ?? values.substageId,
      substageName: master?.name ?? null,
    }
  })
}


exports.getRecords = async (req, res) => {
  const project = await findProject(req.params.id)
  const where = { projectId: project.id }

  const [
    substages,
    costRevisions,
    dateRevisions,
    activities,
    expenditures,
    files,
    milestones,
  ] = await Promise.all([
    loadSubstages(project.id),
    loadCostRevisions(project.id),
    loadDateRevisions(project.id),
    ProjectActivity.findAll({ where, order: [['id', 'ASC']] }),
    ProjectExpenditure.findAll({ where, order: [['id', 'ASC']] }),
    ProjectFile.findAll({
      where,
      include: fileIncludes,
      order: [['id', 'ASC']],
    }),
    loadMilestones(project.id),
  ])

  res.json({
    substages,
    costRevisions,
    dateRevisions,
    activities,
    expenditures,
    files: files.map(fileToResponse),
    milestones,
  })
}

function requireRemarks(body) {
  const remarks = requireString(body?.remarks, 'Remarks')
  if (remarks.length > 300) throw badRequest('Remarks must be at most 300 characters')
  return remarks
}

// ── Cost revision ─────────────────────────────────────────────

exports.reviseCost = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const revisedCost = requireNumber(req.body?.cost, 'Revised Cost', { min: 0 })
  if (!(revisedCost > 0)) throw badRequest('Revised Cost must be more than 0')
  const remarks = requireRemarks(req.body)

  await sequelize.transaction(async (transaction) => {
    await ProjectCostRevision.create(
      { projectId: project.id, previousCost: project.cost, revisedCost, remarks, revisedBy: req.user.id },
      { transaction }
    )
    await Project.update({ cost: revisedCost, updatedBy: req.user.id }, { where: { id: project.id }, transaction })
  })

  res.status(201).json({
    project: toResponse(await findProject(project.id)),
    costRevisions: await loadCostRevisions(project.id),
  })
}

// ── Sub-stage dates (Prefeasibility / DPR, Tendering / Award) ─

// Sub-stages that can be marked "Not Applicable"
const CAN_BE_NOT_APPLICABLE = [
  'DPR Preparation',
  'Tender Document approved',
  'Tender Notice Issued',
  'Technical Evaluation completed',
  'Financial Evaluation completed',
  'Sanction of Competent Authority obtained for Award',
]

// master: the sub-stage's row of mmt_project_sub_stage
function cleanSubstage(master, input) {
  const label = master.name
  const notApplicable = input.notApplicable === undefined ? undefined : Boolean(input.notApplicable)
  if (notApplicable && !CAN_BE_NOT_APPLICABLE.includes(label)) throw badRequest(`${label} cannot be marked not applicable`)

  // Not applicable: no dates are needed, so they are cleared
  if (notApplicable) {
    return { notApplicable: true, plannedStart: null, plannedEnd: null, actualStart: null, actualEnd: null }
  }

  const row = {
    plannedStart: optionalDate(input.plannedStart, `${label}: planned start date`),
    plannedEnd: optionalDate(input.plannedEnd, `${label}: planned end date`),
    actualStart: notFuture(optionalDate(input.actualStart, `${label}: actual start date`), `${label}: actual start date`),
    actualEnd: notFuture(optionalDate(input.actualEnd, `${label}: actual end date`), `${label}: actual end date`),
    notApplicable,
  }
  checkOrder(row.plannedStart, row.plannedEnd, `${label}: the planned end date cannot be before the start date`)
  checkOrder(row.actualStart, row.actualEnd, `${label}: the actual end date cannot be before the start date`)
  if (row.actualEnd && !row.actualStart) throw badRequest(`${label}: enter the actual start date with the end date`)
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined))
}
// A planned date is entered once; after that it changes only with a revision,
// so that every change is in the history
function checkPlannedDates(label, existing, values) {
  for (const field of ['plannedStart', 'plannedEnd']) {
    if (existing[field] && values[field] !== undefined && values[field] !== existing[field]) {
      throw conflict(`${label}: the planned dates are already saved. Reload the page and use Revise to change them`)
    }
  }
  checkOrder(
    values.plannedStart ?? existing.plannedStart,
    values.plannedEnd ?? existing.plannedEnd,
    `${label}: the planned end date cannot be before the start date`
  )
}

// Body: { substages: { prefeasibility: { plannedStart, ... }, dpr: {...} } }
// A field that is left out keeps its value.

exports.saveSubstages = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const input = req.body?.substages

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw badRequest('substages must be an object')
  }

  // Get sub-stages dynamically from master table
  const masters = await activeSubstages()

  const masterById = new Map(
    masters.map((master) => [String(master.id), master])
  )

  const cleaned = Object.entries(input).map(([id, value]) => {
    const master = masterById.get(String(id))

    if (!master) {
      throw badRequest(`Invalid sub-stage ID: ${id}`)
    }

    return {
      master,
      values: cleanSubstage(master, value ?? {}),
    }
  })

  await sequelize.transaction(async (transaction) => {
    for (const { master, values } of cleaned) {
      const substageId = master.id

      const existing = await ProjectSubstage.findOne({
        where: {
          projectId: project.id,
          substageId,
        },
        transaction,
      })

      if (existing) {
        if (!values.notApplicable) {
          checkPlannedDates(master.name, existing, values)
        }

        await existing.update(
          {
            ...values,
            updatedBy: req.user.id,
          },
          { transaction }
        )
      } else {
        await ProjectSubstage.create(
          {
            projectId: project.id,
            substageId,
            ...values,
            createdBy: req.user.id,
            updatedBy: req.user.id,
          },
          { transaction }
        )
      }
    }
  })

  res.json({
    substages: await loadSubstages(project.id),
  })
}


// Body: { plannedStart, plannedEnd, remarks }. Either date or both: one left
// out stays as it is. The new dates replace the planned dates; the old ones
// are kept in the history.
exports.reviseSubstageDates = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const substageId = parseId(req.params.substageId, 'Sub-stage ID')
  const master = (await activeSubstages()).find((m) => Number(m.id) === substageId)
  if (!master) throw notFound('Sub-stage not found')
  const revisedStart = optionalDate(req.body?.plannedStart, 'Revised Start Date')
  const revisedEnd = optionalDate(req.body?.plannedEnd, 'Revised End Date')
  if (!revisedStart && !revisedEnd) throw badRequest('Give a revised start date or end date')
  const remarks = requireRemarks(req.body)

  await sequelize.transaction(async (transaction) => {
    const row = await ProjectSubstage.findOne({
      where: { projectId: project.id, substageId: master.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!row?.plannedStart && !row?.plannedEnd) throw badRequest(`${master.name}: save the planned dates before revising them`)
    if (row.notApplicable) throw badRequest(`${master.name} is marked not applicable`)
    const plannedStart = revisedStart || row.plannedStart
    const plannedEnd = revisedEnd || row.plannedEnd
    checkOrder(plannedStart, plannedEnd, 'The planned end date cannot be before the start date')
    if (row.plannedStart === plannedStart && row.plannedEnd === plannedEnd) throw badRequest('The revised dates are the same as the current ones')

    await ProjectDateRevision.create(
      {
        projectId: project.id,
        substageId: master.id,
        previousStart: row.plannedStart,
        previousEnd: row.plannedEnd,
        revisedStart: plannedStart,
        revisedEnd: plannedEnd,
        remarks,
        revisedBy: req.user.id,
      },
      { transaction }
    )
    await row.update({ plannedStart, plannedEnd, updatedBy: req.user.id }, { transaction })
  })

  const [substages, dateRevisions] = await Promise.all([loadSubstages(project.id), loadDateRevisions(project.id)])
  res.status(201).json({ substages, dateRevisions })
}

// ── Lists of the Under Implementation tabs ────────────────────

function cleanActivity(body = {}) {
  const row = {
    activity: requireString(body.activity, 'Activity'),
    startDate: requireDate(body.startDate, 'Start Date'),
    endDate: requireDate(body.endDate, 'End Date'),
    revisedStartDate: optionalDate(body.revisedStartDate, 'Revised Start Date') ?? null,
    revisedEndDate: optionalDate(body.revisedEndDate, 'Revised End Date') ?? null,
    progress: optionalNumber(body.progress, 'Progress', { min: 0, max: 100 }) ?? null,
  }
  if (row.activity.length > 500) throw badRequest('Activity must be at most 500 characters')
  checkOrder(row.startDate, row.endDate, 'The end date cannot be before the start date')
  checkOrder(row.revisedStartDate, row.revisedEndDate, 'The revised end date cannot be before the revised start date')
  if (row.progress !== null) row.progress = Math.round(row.progress)
  return row
}

const FINANCIAL_YEAR = /^(\d{4})-(\d{2})$/

function cleanExpenditure(body = {}) {
  const amount = requireNumber(
    body.amount,
    'Expenditure',
    { min: 0 }
  )

  if (!(amount > 0)) {
    throw badRequest('Expenditure must be more than 0')
  }

  const financialYear = requireString(
    body.financialYear,
    'Financial Year'
  )

  // Supports both 2023-2024 and 2023-24
  const match = /^(\d{4})-(\d{2}|\d{4})$/.exec(financialYear)

  if (!match) {
    throw badRequest('Invalid Financial Year')
  }

  const startYear = Number(match[1])
  const endYear = match[2].length === 2
    ? Number(`20${match[2]}`)
    : Number(match[2])

  if (endYear !== startYear + 1) {
    throw badRequest('Invalid Financial Year')
  }

  const month = requireNumber(
    body.month,
    'Month',
    { min: 1, max: 12, integer: true }
  )

  // April–December = starting year
  // January–March = ending year
  const year = month >= 4 ? startYear : endYear

  return {
    amount,
    financialYear,
    month,
    year,
    quarter: getQuarter(month),
  }
}

function getQuarter(month) {
  if (month >= 4 && month <= 6) return 'Q1'
  if (month >= 7 && month <= 9) return 'Q2'
  if (month >= 10 && month <= 12) return 'Q3'
  return 'Q4'
}

function cleanOutcome(body = {}) {
  return {
    outcomeType: optionalText(requireString(body.outcomeType, 'Outcome Type'), 'Outcome Type', 200),
    year: requireNumber(body.year, 'Year', { min: 2000, max: 2100, integer: true }),
    unit: optionalText(requireString(body.unit, 'Outcome Unit'), 'Outcome Unit', 50),
    expectedValue: requireNumber(body.expectedValue, 'Expected Outcome Value', { min: 0 }),
    actualValue: optionalNumber(body.actualValue, 'Actual Outcome Value', { min: 0 }) ?? null,
  }
}

function getAwardedCost(project) {
  const attributes = Project.getAttributes()

  const awardedField = Object.keys(attributes).find((key) =>
    ['awardedCost', 'awardProjectCost'].includes(key) ||
    ['awarded_cost', 'award_project_cost'].includes(attributes[key].field)
  )

  if (!awardedField) {
    throw new Error(
      'Awarded Cost field was not found in the Project model'
    )
  }

  return Number(project.get(awardedField) || 0)
}

async function checkExpenditure(project, row, exceptId, transaction) {
  const clash = await ProjectExpenditure.findOne({
    where: {
      projectId: project.id,
      financialYear: row.financialYear,
      month: row.month,
    },
    transaction,
  })

  if (clash && clash.id !== exceptId) {
    throw conflict(
      `Expenditure for ${row.financialYear}, ${row.month} is already entered`
    )
  }

  const where = { projectId: project.id }

  if (exceptId) {
    where.id = { [Op.ne]: exceptId }
  }

  const existingTotal = Number(
    await ProjectExpenditure.sum('amount', {
      where,
      transaction,
    }) || 0
  )

  const total = existingTotal + row.amount
  const awardedCost = getAwardedCost(project)

  if (awardedCost <= 0) {
    throw badRequest('Please enter Awarded Cost before adding expenditure')
  }

  if (total > awardedCost) {
    throw badRequest(
      `Total expenditure cannot exceed Awarded Cost (₹ ${awardedCost} Cr)`
    )
  }
}

async function updateFinancialProgress(project, userId, transaction) {
  const totalExpenditure = Number(
    await ProjectExpenditure.sum('amount', {
      where: { projectId: project.id },
      transaction,
    }) || 0
  )

  const awardedCost = getAwardedCost(project)

  const financialProgress =
    awardedCost > 0
      ? Number(((totalExpenditure / awardedCost) * 100).toFixed(2))
      : 0

  await project.update(
    {
      financialProgress,
      updatedBy: userId,
    },
    { transaction }
  )

  return financialProgress
}

// Outcome type and unit come from the master tables
const checkOutcomeMasters = (projectId, row) =>
  checkMasterValues([
    [row.outcomeType, 'outcomeTypes', 'Outcome Type'],
    [row.unit, 'outcomeUnits', 'Outcome Unit'],
  ])

const LISTS = {
  activities: { Model: ProjectActivity, clean: cleanActivity, label: 'Activity' },
  expenditures: { Model: ProjectExpenditure, clean: cleanExpenditure, label: 'Expenditure', check: checkExpenditure }
}


async function findRow(list, projectId, rowId) {
  const row = await list.Model.findOne({ where: { id: parseId(rowId, 'row id'), projectId } })
  if (!row) throw notFound(`${list.label} not found`)
  return row
}

// Handlers for one of the LISTS, e.g. createRow('activities')
exports.createRow = (name) => async (req, res) => {
  const list = LISTS[name]
  const project = await findEditableProject(req.params.id)
  const values = list.clean(req.body)

  if (name !== 'expenditures') {
    await list.check?.(project.id, values)

    const row = await list.Model.create({
      ...values,
      projectId: project.id,
      ...(list.Model.getAttributes().createdBy && {
        createdBy: req.user.id,
      }),
      updatedBy: req.user.id,
    })

    return res.status(201).json(row)
  }

  let row

  await sequelize.transaction(async (transaction) => {
    const lockedProject = await Project.findByPk(project.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })

    await checkExpenditure(lockedProject, values, null, transaction)

    row = await ProjectExpenditure.create(
      {
        ...values,
        projectId: project.id,
        createdBy: req.user.id,
        updatedBy: req.user.id,
      },
      { transaction }
    )

    await updateFinancialProgress(
      lockedProject,
      req.user.id,
      transaction
    )
  })

  res.status(201).json(row)
}


exports.updateRow = (name) => async (req, res) => {
  const list = LISTS[name]
  const project = await findEditableProject(req.params.id)
  const values = list.clean(req.body)

  if (name !== 'expenditures') {
    const row = await findRow(list, project.id, req.params.rowId)

    await list.check?.(project.id, values, row.id)

    await row.update({
      ...values,
      updatedBy: req.user.id,
    })

    return res.json(row)
  }

  let updatedRow

  await sequelize.transaction(async (transaction) => {
    const lockedProject = await Project.findByPk(project.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })

    const row = await ProjectExpenditure.findOne({
      where: {
        id: parseId(req.params.rowId, 'row id'),
        projectId: project.id,
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    })

    if (!row) throw notFound('Expenditure not found')

    await checkExpenditure(
      lockedProject,
      values,
      row.id,
      transaction
    )

    await row.update(
      {
        ...values,
        updatedBy: req.user.id,
      },
      { transaction }
    )

    await updateFinancialProgress(
      lockedProject,
      req.user.id,
      transaction
    )

    updatedRow = row
  })

  res.json(updatedRow)
}


exports.deleteRow = (name) => async (req, res) => {
  const list = LISTS[name]
  const project = await findEditableProject(req.params.id)

  if (name !== 'expenditures') {
    const row = await findRow(list, project.id, req.params.rowId)
    await row.destroy()
    return res.status(204).end()
  }

  await sequelize.transaction(async (transaction) => {
    const lockedProject = await Project.findByPk(project.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })

    const row = await ProjectExpenditure.findOne({
      where: {
        id: parseId(req.params.rowId, 'row id'),
        projectId: project.id,
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    })

    if (!row) throw notFound('Expenditure not found')

    await row.destroy({ transaction })

    await updateFinancialProgress(
      lockedProject,
      req.user.id,
      transaction
    )
  })

  res.status(204).end()
}


// ── Dynamic Milestone & Delay ─────────────────────────────────

function milestoneToResponse(row) {
  const value = row.get({ plain: true })

  return {
    id: value.id,
    milestoneName: value.milestoneName,
    weightage: Number(value.weightage || 0),
    stages: (value.stages || []).map((stage) => ({
      id: stage.id,
      milestoneSubStageName: stage.milestoneSubStageName,
      weightage: Number(stage.weightage || 0),
      targetStart: stage.targetStart,
      targetEnd: stage.targetEnd,
      actualStart: stage.actualStart,
      actualEnd: stage.actualEnd,
    })),
  }
}

async function loadMilestones(projectId) {
  const rows = await ProjectMilestone.findAll({
    where: { projectId, status: true },
    include: [{
      model: ProjectMilestoneStage,
      as: 'stages',
      where: { status: true },
      required: false,
    }],
    order: [
      ['sortOrder', 'ASC'],
      [{ model: ProjectMilestoneStage, as: 'stages' }, 'sortOrder', 'ASC'],
    ],
  })

  return rows.map(milestoneToResponse)
}

function cleanMilestone(body = {}) {
  const milestoneName = requireString(
    body.milestoneName ?? body.name,
    'Milestone Name'
  )

  if (milestoneName.length > 1000) {
    throw badRequest('Milestone Name must be at most 1000 characters')
  }

  const weightage = requireNumber(body.weightage, 'Weightage', {
    min: 0.01,
    max: 100,
  })

  return { milestoneName, weightage }
}

function cleanMilestoneStage(body = {}) {
  const milestoneSubStageName = requireString(
    body.milestoneSubStageName ?? body.name,
    'Sub-stage Name'
  )

  if (milestoneSubStageName.length > 1000) {
    throw badRequest('Sub-stage Name must be at most 1000 characters')
  }

  const row = {
    milestoneSubStageName,
    weightage: requireNumber(body.weightage, 'Weightage', {
      min: 0.01,
      max: 100,
    }),
    targetStart: optionalDate(body.targetStart, 'Target Start Date') ?? null,
    targetEnd: optionalDate(body.targetEnd, 'Target End Date') ?? null,
    actualStart: notFuture(
      optionalDate(body.actualStart, 'Actual Start Date'),
      'Actual Start Date'
    ) ?? null,
    actualEnd: notFuture(
      optionalDate(body.actualEnd, 'Actual End Date'),
      'Actual End Date'
    ) ?? null,
  }

  checkOrder(
    row.targetStart,
    row.targetEnd,
    'Target End Date cannot be before Target Start Date'
  )

  checkOrder(
    row.actualStart,
    row.actualEnd,
    'Actual End Date cannot be before Actual Start Date'
  )

  if (row.actualEnd && !row.actualStart) {
    throw badRequest('Enter Actual Start Date before Actual End Date')
  }

  return row
}

async function getMilestoneOrFail(projectId, milestoneId, transaction) {
  const milestone = await ProjectMilestone.findOne({
    where: {
      id: parseId(milestoneId, 'Milestone ID'),
      projectId,
      status: true,
    },
    transaction,
  })

  if (!milestone) throw notFound('Milestone not found')
  return milestone
}

async function getMilestoneStageOrFail(milestoneId, stageId, transaction) {
  const stage = await ProjectMilestoneStage.findOne({
    where: {
      id: parseId(stageId, 'Sub-stage ID'),
      milestoneId,
      status: true,
    },
    transaction,
  })

  if (!stage) throw notFound('Sub-stage not found')
  return stage
}

async function checkMilestoneWeightage(projectId, weightage, exceptId, transaction) {
  const where = { projectId, status: true }

  if (exceptId) where.id = { [Op.ne]: exceptId }

  const rows = await ProjectMilestone.findAll({
    where,
    attributes: ['weightage'],
    transaction,
  })

  const used = rows.reduce(
    (sum, row) => sum + Number(row.weightage || 0),
    0
  )

  if (used + weightage > 100.001) {
    throw badRequest(
      `Total milestone weightage cannot exceed 100%. Available: ${(100 - used).toFixed(2)}%`
    )
  }
}

async function checkStageWeightage(milestone, weightage, exceptId, transaction) {
  const where = {
    milestoneId: milestone.id,
    status: true,
  }

  if (exceptId) where.id = { [Op.ne]: exceptId }

  const rows = await ProjectMilestoneStage.findAll({
    where,
    attributes: ['weightage'],
    transaction,
  })

  const used = rows.reduce(
    (sum, row) => sum + Number(row.weightage || 0),
    0
  )

  if (used + weightage > Number(milestone.weightage) + 0.001) {
    throw badRequest(
      `Sub-stage weightage cannot exceed the allocated milestone weightage of ${Number(milestone.weightage).toFixed(2)}%`
    )
  }
}

// GET /:id/milestones
exports.getMilestones = async (req, res) => {
  const project = await findProject(req.params.id)
  const milestones = await loadMilestones(project.id)

  res.json({ milestones })
}

// POST /:id/milestones
exports.createMilestone = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const values = cleanMilestone(req.body)

  const row = await sequelize.transaction(async (transaction) => {
    await checkMilestoneWeightage(
      project.id,
      values.weightage,
      null,
      transaction
    )

    const maxOrder = await ProjectMilestone.max('sortOrder', {
      where: { projectId: project.id },
      transaction,
    })

    return ProjectMilestone.create({
      ...values,
      projectId: project.id,
      sortOrder: (maxOrder || 0) + 1,
      createdBy: req.user.id,
      updatedBy: req.user.id,
    }, { transaction })
  })

  res.status(201).json(milestoneToResponse(row))
}

// PUT /:id/milestones/:milestoneId
exports.updateMilestone = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const values = cleanMilestone(req.body)

  await sequelize.transaction(async (transaction) => {
    const milestone = await getMilestoneOrFail(
      project.id,
      req.params.milestoneId,
      transaction
    )

    await checkMilestoneWeightage(
      project.id,
      values.weightage,
      milestone.id,
      transaction
    )

    const stageTotal = Number(
      await ProjectMilestoneStage.sum('weightage', {
        where: { milestoneId: milestone.id, status: true },
        transaction,
      }) || 0
    )

    if (stageTotal > values.weightage + 0.001) {
      throw badRequest(
        `Sub-stages already total ${stageTotal.toFixed(2)}%. Milestone weightage cannot be reduced below this value.`
      )
    }

    await milestone.update({
      ...values,
      updatedBy: req.user.id,
    }, { transaction })
  })

  res.json({
    milestones: await loadMilestones(project.id),
  })
}

// DELETE /:id/milestones/:milestoneId
exports.deleteMilestone = async (req, res) => {
  const project = await findEditableProject(req.params.id)

  await sequelize.transaction(async (transaction) => {
    const milestone = await getMilestoneOrFail(
      project.id,
      req.params.milestoneId,
      transaction
    )

    await ProjectMilestoneStage.destroy({
      where: { milestoneId: milestone.id },
      transaction,
    })

    await milestone.destroy({ transaction })
  })

  res.status(204).end()
}

// POST /:id/milestones/:milestoneId/stages
exports.createMilestoneStage = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const values = cleanMilestoneStage(req.body)

  await sequelize.transaction(async (transaction) => {
    const milestone = await getMilestoneOrFail(
      project.id,
      req.params.milestoneId,
      transaction
    )

    await checkStageWeightage(
      milestone,
      values.weightage,
      null,
      transaction
    )

    const maxOrder = await ProjectMilestoneStage.max('sortOrder', {
      where: { milestoneId: milestone.id },
      transaction,
    })

    await ProjectMilestoneStage.create({
      ...values,
      milestoneId: milestone.id,
      sortOrder: (maxOrder || 0) + 1,
      createdBy: req.user.id,
      updatedBy: req.user.id,
    }, { transaction })
  })

  res.status(201).json({
    milestones: await loadMilestones(project.id),
  })
}

// PUT /:id/milestones/:milestoneId/stages/:stageId
exports.updateMilestoneStage = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const values = cleanMilestoneStage(req.body)

  await sequelize.transaction(async (transaction) => {
    const milestone = await getMilestoneOrFail(
      project.id,
      req.params.milestoneId,
      transaction
    )

    const stage = await getMilestoneStageOrFail(
      milestone.id,
      req.params.stageId,
      transaction
    )

    await checkStageWeightage(
      milestone,
      values.weightage,
      stage.id,
      transaction
    )

    await stage.update({
      ...values,
      updatedBy: req.user.id,
    }, { transaction })
  })

  res.json({
    milestones: await loadMilestones(project.id),
  })
}

// DELETE /:id/milestones/:milestoneId/stages/:stageId
exports.deleteMilestoneStage = async (req, res) => {
  const project = await findEditableProject(req.params.id)

  await sequelize.transaction(async (transaction) => {
    const milestone = await getMilestoneOrFail(
      project.id,
      req.params.milestoneId,
      transaction
    )

    const stage = await getMilestoneStageOrFail(
      milestone.id,
      req.params.stageId,
      transaction
    )

    await stage.destroy({ transaction })
  })

  res.status(204).end()
}