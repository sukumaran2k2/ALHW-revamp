
const PROJECT_STATUS = Object.freeze({
  ACTIVE: 1,
  DROPPED: 0,
})

const PROJECT_CODE_PREFIX = 'CP'

const DROP_REQUEST_STATUS = Object.freeze({
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
})

const FILE_CATEGORIES = Object.freeze({
  document: 'Project document',
  image: 'Site image',
  substage: 'Sub-stage document',
  completion_certificate: 'Completion certificate',
})

module.exports = {
  PROJECT_STATUS,
  PROJECT_CODE_PREFIX,
  DROP_REQUEST_STATUS,
  FILE_CATEGORIES,
}
