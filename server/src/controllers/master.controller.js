const { MASTERS } = require('../models')
const { activeStages, activeSubstages } = require('../services/master.service')
const { ROLES } = require('../constants/roles')
const { badRequest, notFound } = require('../utils/httpError')

// GET /api/masters: the choices of the project form, from the master tables
// (mmt_), in use only, in their sort order. Each list is of names, except
// stages and substages, which the project form needs in full.
exports.listMasters = async (req, res) => {
  const lists = Promise.all(
    Object.entries(MASTERS).map(async ([key, Model]) => {
      const rows = await Model.findAll({
        where: { status: true },
        attributes: ['name'],
        order: [['sortOrder', 'ASC'], ['name', 'ASC']],
      })
      return [key, rows.map((r) => r.name)]
    })
  )
  const [entries, stages, substages] = await Promise.all([lists, activeStages(), activeSubstages()])
  const [agencies, categories] = await Promise.all([
    MASTERS.fundingAgencies.findAll({
      where: { status: true },
      attributes: ['name', 'fundingCategoryId'],
      order: [['sortOrder', 'ASC'], ['name', 'ASC']],
    }),
    MASTERS.fundingCategories.findAll({ attributes: ['id', 'name'] }),
  ])
  res.json({
    ...Object.fromEntries(entries),
    fundingAgencyList: agencies.map((a) => ({
    name: a.name,
    category: categories.find((c) => c.id === a.fundingCategoryId)?.name,
    })),
    stages: stages.map(({ id, name, projectStage }) => ({ id, name, projectStage })),
    substages: substages.map(({ id, name, notApplicableLabel, stageId }) => ({
  id,
  name,
  notApplicableLabel,
  stageId,
})),
  })
}

// --- Master Management page (Super Admin only, see master.routes.js) ---

const modelFor = (type) => {
  const model = MASTERS[type]
  if (!model) throw notFound('Unknown master')
  return model
}

// The id comes from the signed-in token. The userId the page sends is only
// checked against it, because anyone can change what the browser sends.
const actingUserId = (req) => {
  const id = req.user?.id
  if (req.body.userId !== undefined && Number(req.body.userId) !== id) {
    throw badRequest('User does not match the signed-in user')
  }
  return Number.isInteger(id) ? id : 0
}

// Every row of one master, including switched-off ones
exports.listOne = async (req, res) => {
  const model = modelFor(req.params.type)
  res.json(await model.findAll({ order: [['sortOrder', 'ASC'], ['name', 'ASC']] }))
}

exports.createOne = async (req, res) => {
  const model = modelFor(req.params.type)
  const name = String(req.body.name ?? '').trim()
  if (!name) throw badRequest('Name is required')

  const values = { name, sortOrder: Number(req.body.sortOrder) || 0 }
  if ('islandGroupId' in model.rawAttributes) values.islandGroupId = req.body.islandGroupId || null

  // Funding Agency only: the category chosen in the dropdown
  if ('fundingCategoryId' in model.rawAttributes) {
    const fundingCategoryId = Number(req.body.fundingCategoryId)
    if (!fundingCategoryId) throw badRequest('Funding Category is required')
    values.fundingCategoryId = fundingCategoryId
  }

  // Role only: the code typed in the Add dialog, and who created the row
  if ('roleCode' in model.rawAttributes && req.body.roleCode) {
    values.roleCode = String(req.body.roleCode).trim().toUpperCase().slice(0, 50)
  }
  if ('createdBy' in model.rawAttributes) values.createdBy = actingUserId(req)

  const created = await model.create(values)
  res.status(201).json(await model.findByPk(created.id))
}

exports.updateOne = async (req, res) => {
  const model = modelFor(req.params.type)
  const row = await model.findByPk(req.params.id)
  if (!row) throw notFound('Not found')

  const { name, status, sortOrder, islandGroupId, fundingCategoryId } = req.body
  if (name !== undefined) {
    const trimmed = String(name).trim()
    if (!trimmed) throw badRequest('Name is required')
    // The permission rules and the users' rows hold these names
    if (model === MASTERS.userRoles && trimmed !== row.name && Object.values(ROLES).includes(row.name)) {
      throw badRequest(`"${row.name}" is a built-in role and cannot be renamed`)
    }
    row.name = trimmed
  }
  if (status !== undefined) row.status = !!status
  if (sortOrder !== undefined) row.sortOrder = Number(sortOrder) || 0
  if (islandGroupId !== undefined && 'islandGroupId' in model.rawAttributes) {
    row.islandGroupId = islandGroupId || null
  }
  // Funding Agency only
  if (fundingCategoryId !== undefined && 'fundingCategoryId' in model.rawAttributes) {
    if (!Number(fundingCategoryId)) throw badRequest('Funding Category is required')
    row.fundingCategoryId = Number(fundingCategoryId)
  }
  // Role only: who changed the row
  if ('updatedBy' in model.rawAttributes) row.updatedBy = actingUserId(req)

  await row.save()
  res.json(await model.findByPk(row.id))
}
