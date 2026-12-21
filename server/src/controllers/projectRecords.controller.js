const {
  Project,
  DropRequest,
  ProjectCostRevision,
  ProjectDateRevision,
  ProjectSubstage,
  ProjectActivity,
  ProjectExpenditure,
  ProjectOutcome,
  ProjectFile,
  sequelize,
} = require('../models')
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
  const [substages, costRevisions, dateRevisions, activities, expenditures, outcomes, files] = await Promise.all([
    loadSubstages(project.id),
    loadCostRevisions(project.id),
    loadDateRevisions(project.id),
    ProjectActivity.findAll({ where, order: [['id', 'ASC']] }),
    ProjectExpenditure.findAll({ where, order: [['financialYear', 'ASC'], ['quarter', 'ASC']] }),
    ProjectOutcome.findAll({ where, order: [['id', 'ASC']] }),
    ProjectFile.findAll({ where, include: fileIncludes, order: [['id', 'ASC']] }),
  ])
  res.json({ substages, costRevisions, dateRevisions, activities, expenditures, outcomes, files: files.map(fileToResponse) })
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

// master: the sub-stage's row of mmt_project_sub_stage
function cleanSubstage(master, input) {
  const label = master.name
  const notApplicable = input.notApplicable === undefined ? undefined : Boolean(input.notApplicable)
  if (notApplicable && !master.notApplicableLabel) throw badRequest(`${label} cannot be marked not applicable`)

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
  const amount = requireNumber(body.amount, 'Expenditure', { min: 0 })
  if (!(amount > 0)) throw badRequest('Expenditure must be more than 0')
  const financialYear = requireString(body.financialYear, 'Financial Year')
  const match = FINANCIAL_YEAR.exec(financialYear)
  if (!match || (Number(match[1]) + 1) % 100 !== Number(match[2])) throw badRequest('Financial Year must look like 2026-27')
  const quarter = requireString(body.quarter, 'Quarter')
  return { amount, financialYear, quarter }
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

// The quarter is in its master table, and has one entry per financial year
async function checkExpenditure(projectId, row, exceptId) {
  await checkMasterValues([[row.quarter, 'quarters', 'Quarter']])
  const clash = await ProjectExpenditure.findOne({
    where: { projectId, financialYear: row.financialYear, quarter: row.quarter },
  })
  if (clash && clash.id !== exceptId) {
    throw conflict(`Expenditure for ${row.financialYear} ${row.quarter} is already entered; edit that entry instead`)
  }
}

// Outcome type and unit come from the master tables
const checkOutcomeMasters = (projectId, row) =>
  checkMasterValues([
    [row.outcomeType, 'outcomeTypes', 'Outcome Type'],
    [row.unit, 'outcomeUnits', 'Outcome Unit'],
  ])

const LISTS = {
  activities: { Model: ProjectActivity, clean: cleanActivity, label: 'Activity' },
  expenditures: { Model: ProjectExpenditure, clean: cleanExpenditure, label: 'Expenditure', check: checkExpenditure },
  outcomes: { Model: ProjectOutcome, clean: cleanOutcome, label: 'Outcome', check: checkOutcomeMasters },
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
  await list.check?.(project.id, values)
  const row = await list.Model.create({
    ...values,
    projectId: project.id,
    ...(list.Model.getAttributes().createdBy && { createdBy: req.user.id }),
    updatedBy: req.user.id,
  })
  res.status(201).json(row)
}

exports.updateRow = (name) => async (req, res) => {
  const list = LISTS[name]
  const project = await findEditableProject(req.params.id)
  const row = await findRow(list, project.id, req.params.rowId)
  const values = list.clean(req.body)
  await list.check?.(project.id, values, row.id)
  await row.update({ ...values, updatedBy: req.user.id })
  res.json(row)
}

exports.deleteRow = (name) => async (req, res) => {
  const list = LISTS[name]
  const project = await findEditableProject(req.params.id)
  const row = await findRow(list, project.id, req.params.rowId)
  await row.destroy()
  res.status(204).end()
}
