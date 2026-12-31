const express = require('express')
const projects = require('../controllers/project.controller')
const records = require('../controllers/projectRecords.controller')
const files = require('../controllers/projectFiles.controller')
const { MAX_UPLOAD_BYTES } = require('../services/fileStore.service')
const { requireRole } = require('../middleware/auth')
const { ROLES, DROP_DECIDER_ROLES } = require('../constants/roles')

// Mounted behind requireAuth: every role can view and edit projects.
// Only a Nodal Officer adds a project or raises a drop request; the
// DROP_DECIDER_ROLES decide it.
const router = express.Router()

router.get('/', projects.listProjects)
router.get('/export', projects.exportProjects)
router.post('/', requireRole(ROLES.NODAL_OFFICER), projects.createProject)
router.get('/drop-requests', projects.listDropRequests)
router.post(
  '/drop-requests/:requestId/decision',
  requireRole(...DROP_DECIDER_ROLES),
  projects.decideDropRequest
)
router.get('/:id', projects.getProject)
router.put('/:id', projects.updateProject)
router.post('/:id/drop-requests', requireRole(ROLES.NODAL_OFFICER), projects.createDropRequest)

// Records of the stage workbench
router.get('/:id/records', records.getRecords)
router.post('/:id/cost-revisions', records.reviseCost)
router.put('/:id/substages', records.saveSubstages)
router.post('/:id/substages/:substageId/date-revisions', records.reviseSubstageDates)
for (const list of ['activities', 'expenditures']) {
  router.post(`/:id/${list}`, records.createRow(list))
  router.put(`/:id/${list}/:rowId`, records.updateRow(list))
  router.delete(`/:id/${list}/:rowId`, records.deleteRow(list))
}

// Dynamic Milestone & Delay
router.get('/:id/milestones', records.getMilestones)
router.post('/:id/milestones', records.createMilestone)
router.put('/:id/milestones/:milestoneId', records.updateMilestone)
router.delete('/:id/milestones/:milestoneId', records.deleteMilestone)

router.post('/:id/milestones/:milestoneId/stages', records.createMilestoneStage)
router.put('/:id/milestones/:milestoneId/stages/:stageId', records.updateMilestoneStage)
router.delete('/:id/milestones/:milestoneId/stages/:stageId', records.deleteMilestoneStage)

// Uploaded files: the body is the file itself (any content type; the
// controller checks it), up to UPLOAD_MAX_MB
router.post('/scan-file', express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES + 1 }), files.scanFile)
router.post('/:id/files', express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES + 1 }), files.uploadFile)
router.get('/:id/files/:fileId', files.downloadFile)
router.delete('/:id/files/:fileId', files.deleteFile)

module.exports = router
