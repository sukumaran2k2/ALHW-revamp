// How a project's status reads and looks, the same on every page
export function projectStatus(project) {
  if (project.status === 0) return { label: 'Dropped', tone: 'danger' }
  if (project.pendingDropRequest) return { label: 'Drop Requested', tone: 'warning' }
  return { label: 'Active', tone: 'success' }
}

export const DROP_REQUEST_TONES = { Pending: 'warning', Approved: 'danger', Rejected: 'neutral' }

export const formatCrore = (value) => (value === null || value === undefined ? '-' : `₹${Number(value).toFixed(2)}`)
