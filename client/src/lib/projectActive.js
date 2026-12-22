// active: 1 = active project, 0 = dropped project.
// A pending drop request does not change it; only the approval sets it to 0.
export function isDropped(project) {
  const active = project.active ?? project.isActive ?? project.is_active
  return (active !== undefined && active !== null && Number(active) === 0) || project.status === 'Dropped'
}

// The pages check status === 'Dropped', so a project with active 0 gets that status
export const withDropState = (project) =>
  isDropped(project) && project.status !== 'Dropped' ? { ...project, status: 'Dropped' } : project
