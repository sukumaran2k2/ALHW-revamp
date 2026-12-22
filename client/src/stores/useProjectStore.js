import { create } from 'zustand'
import { listProjects } from '../api/projects'
import { registerStoreReset } from './resetRegistry'

const initialState = { projects: [], loaded: false, loading: false, error: null }

// Number of the newest fetch: the result of an older one is ignored
let latestFetch = 0

// The project list, shared by the list and edit pages so returning to the
// list after an edit needs no reload
export const useProjectStore = create((set, get) => ({
  ...initialState,

  fetchProjects: async ({ force = false } = {}) => {
    // A forced fetch runs even while another is loading, so a drop is never missed
    if (!force && (get().loading || get().loaded)) return
    const fetchId = ++latestFetch
    set({ loading: true, error: null })
    try {
      const projects = await listProjects()
      if (fetchId === latestFetch) set({ projects, loaded: true })
    } catch (err) {
      if (fetchId === latestFetch) set({ error: err.message })
    } finally {
      if (fetchId === latestFetch) set({ loading: false })
    }
  },

  // Puts a fresh copy of one project (from an edit or a decision) in the list
  upsertProject: (project) =>
    set((s) => ({
      projects: s.projects.some((p) => p.id === project.id)
        ? s.projects.map((p) => (p.id === project.id ? project : p))
        : [...s.projects, project],
    })),

  reset: () => {
    latestFetch++
    set(initialState)
  },
}))

registerStoreReset(() => useProjectStore.getState().reset())