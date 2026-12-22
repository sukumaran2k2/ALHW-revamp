// status: 1 = active project, 0 = dropped project.
// A pending drop request does not change it; only the approval sets it to 0.
export const isDropped = (project) => project.status === 0