const { Project, DropRequest, User } = require('../models')
const { PROJECT_STATUS, PROJECT_CODE_PREFIX, DROP_REQUEST_STATUS } = require('../constants/projects')
const { conflict, notFound } = require('../utils/httpError')
const { parseId } = require('../utils/validate')

const userSummary = { model: User, attributes: ['id', 'userName', 'email', 'role'] }

const pendingRequest = {
  model: DropRequest,
  as: 'dropRequests',
  where: { status: DROP_REQUEST_STATUS.PENDING },
  required: false,
  attributes: ['id', 'status', 'createdAt', 'requestedBy', 'reason'],
  include: [{ ...userSummary, as: 'requester', attributes: ['id', 'userName'] }],
}

// A project with its pending drop request and last editor; 404 when missing
async function findProject(id, options = {}) {
  const project = await Project.findByPk(parseId(id, 'project id'), {
    include: [pendingRequest, { ...userSummary, as: 'editor' }],
    ...options,
  })
  if (!project) throw notFound('Project not found')
  return project
}

// active: 1 = active project, 0 = dropped project
const isDropped = (project) =>
  project.status === PROJECT_STATUS.DROPPED ||
  (project.active !== undefined && project.active !== null && Number(project.active) === 0)

// Refuses changes to a dropped or completed project: both are read-only
function assertEditable(project) {
  // Loaded here, not at the top, so the two services cannot block each other's loading
  const { CURRENT_STAGE } = require('./currentStage.service')
  if (isDropped(project)) throw conflict('A dropped project cannot be edited')
  if (Number(project.currentStageId) === CURRENT_STAGE.COMPLETION) throw conflict('A completed project cannot be edited')
}

// A project that may still be changed
async function findEditableProject(id, options) {
  const project = await findProject(id, options)
  assertEditable(project)
  return project
}

const CODE_PATTERN = new RegExp(`^${PROJECT_CODE_PREFIX}(\\d+)$`)
const MAX_CODE_ATTEMPTS = 5

// The ID after the highest one in use
async function nextProjectCode() {
  const rows = await Project.findAll({ attributes: ['projectCode'], raw: true })
  const numbers = rows.map((r) => Number(CODE_PATTERN.exec(r.projectCode)?.[1] ?? 0))
  return `${PROJECT_CODE_PREFIX}${Math.max(0, ...numbers) + 1}`
}

// Adds a project under the next free ID. Two people adding at the same moment
// can get the same ID; the unique index refuses the second, which tries again.
async function createWithNextCode(values) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await Project.create({ ...values, projectCode: await nextProjectCode() })
    } catch (err) {
      if (err.name !== 'SequelizeUniqueConstraintError') throw err
      if (attempt === MAX_CODE_ATTEMPTS) throw conflict('The project could not be given an ID. Please try again.')
    }
  }
}

function toResponse(project) {
  const { dropRequests = [], ...rest } = project.get({ plain: true })
  return { ...rest, pendingDropRequest: dropRequests[0] ?? null }
}

// What a file needs loaded for fileToResponse
const fileIncludes = [
  { association: 'user', attributes: ['id', 'userName'] },
  { association: 'master', attributes: ['id', 'name'] },
]

// A file as the API gives it: its sub-stage name
function fileToResponse(file) {
  const { master, ...rest } = file.get({ plain: true })

  return {
    ...rest,
    substageId: master?.id ?? null,
    substage: master?.name ?? null,
  }
}

// A file as the API gives it: its sub-stage by key, not by id
// function fileToResponse(file) {
//   const { master, substageId, ...rest } = file.get({ plain: true })
//   return { ...rest, substage: master?.key ?? null }
// }

module.exports = { fileIncludes, fileToResponse, userSummary, pendingRequest, findProject, isDropped, assertEditable, findEditableProject, createWithNextCode, toResponse }