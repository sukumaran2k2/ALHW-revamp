import { api, apiRequest } from './client'

export const listProjects = () => api.get('/projects')
export const listProjectsForExport = () => api.get('/projects/export')
export const getProject = (id) => api.get(`/projects/${id}`)
export const createProject = (details) => api.post('/projects', details)
export const updateProject = (id, changes) => api.put(`/projects/${id}`, changes)

// ── Dynamic Milestone & Delay ────────────────────────────────

export const getProjectMilestones = (id) =>
  api.get(`/projects/${id}/milestones`)

export const createProjectMilestone = (id, data) =>
  api.post(`/projects/${id}/milestones`, data)

export const updateProjectMilestone = (id, milestoneId, data) =>
  api.put(`/projects/${id}/milestones/${milestoneId}`, data)

export const deleteProjectMilestone = (id, milestoneId) =>
  api.delete(`/projects/${id}/milestones/${milestoneId}`)

export const createMilestoneStage = (id, milestoneId, data) =>
  api.post(`/projects/${id}/milestones/${milestoneId}/stages`, data)

export const updateMilestoneStage = (id, milestoneId, stageId, data) =>
  api.put(`/projects/${id}/milestones/${milestoneId}/stages/${stageId}`, data)

export const deleteMilestoneStage = (id, milestoneId, stageId) =>
  api.delete(`/projects/${id}/milestones/${milestoneId}/stages/${stageId}`)

// ── Stage workbench records ───────────────────────────────────

// { substages, costRevisions, dateRevisions, activities, expenditures, outcomes, files }
export const getProjectRecords = (id) => api.get(`/projects/${id}/records`)

// Returns { project, costRevisions }
export const reviseProjectCost = (id, { cost, remarks }) => api.post(`/projects/${id}/cost-revisions`, { cost, remarks })

// substages: { [substageId]: { plannedStart, plannedEnd, actualStart, actualEnd, notApplicable } }
export const saveSubstages = (id, substages) =>
  api.put(`/projects/${id}/substages`, { substages })

// substage is the database sub_stage_id
export const reviseSubstageDates = (id, substage, { plannedStart, plannedEnd, remarks }) =>
  api.post(`/projects/${id}/substages/${substage}/date-revisions`, {
    plannedStart,
    plannedEnd,
    remarks,
  })
// list: activities | expenditures | outcomes
export const createProjectRow = (id, list, row) => api.post(`/projects/${id}/${list}`, row)
export const updateProjectRow = (id, list, rowId, row) => api.put(`/projects/${id}/${list}/${rowId}`, row)
export const deleteProjectRow = (id, list, rowId) => api.delete(`/projects/${id}/${list}/${rowId}`)

// category: document (with title) | image | substage (with substage) | completion_certificate
export function uploadProjectFile(id, file, { category, substage, title } = {}) {
  const params = new URLSearchParams({ category })
  if (substage) params.set('substage', substage)
  if (title) params.set('title', title)
  return apiRequest(`/projects/${id}/files?${params}`, {
    method: 'POST',
    rawBody: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
  })
}
// Checks a file with ClamAV without saving it
export const scanFile = (file) =>
  apiRequest('/projects/scan-file', {
    method: 'POST',
    rawBody: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  })
export const downloadProjectFile = (id, fileId) => apiRequest(`/projects/${id}/files/${fileId}`, { responseType: 'blob' })
export const deleteProjectFile = (id, fileId) => api.delete(`/projects/${id}/files/${fileId}`)

export const raiseDropRequest = (projectId, reason) => api.post(`/projects/${projectId}/drop-requests`, { reason })

export function listDropRequests({ status, projectId } = {}) {
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (projectId) params.set('projectId', projectId)
  const query = params.toString()
  return api.get(`/projects/drop-requests${query ? `?${query}` : ''}`)
}

export const decideDropRequest = (requestId, { decision, remarks }) =>
  api.post(`/projects/drop-requests/${requestId}/decision`, { decision, remarks })
