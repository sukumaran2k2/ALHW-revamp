import { useEffect } from 'react'
import { create } from 'zustand'
import { getMasters } from '../api/masters'

const EMPTY = {
  fundingCategories: [],
  plans: [],
  divisions: [],
  departments: [],
  islandGroups: [],
  islands: [],
  criticalities: [],
  quarters: [],
  titles: [],
  userRoles: [],
  stages: [],
  substages: [],
}

// Master lists, loaded once per tab and shared by every form and filter
export const useMasterStore = create((set, get) => ({
  lists: EMPTY,
  status: 'idle', // idle | loading | ready | error
  error: '',
  // After a change on the Master Management page: the next form loads them again
  invalidate: () => set({ status: 'idle', error: '' }),
  load: async () => {
    if (get().status === 'loading' || get().status === 'ready') return
    set({ status: 'loading', error: '' })
    try {
      set({ lists: { ...EMPTY, ...(await getMasters()) }, status: 'ready' })
    } catch (e) {
      set({ status: 'error', error: e.message })
    }
  },
}))

// The master lists; starts loading them on first use. Lists are empty until
// loaded: wait for ready where an empty list would be wrong.
export function useMasters() {
  const lists = useMasterStore((s) => s.lists)
  const error = useMasterStore((s) => s.error)
  const ready = useMasterStore((s) => s.status === 'ready')
  const load = useMasterStore((s) => s.load)
  useEffect(() => {
    load()
  }, [load])
  return { ...lists, error, ready }
}

// A choice list that still offers a stored value no longer in the master
// list (renamed or switched off), so the form shows what the project has
export const withCurrent = (options, current) => (current && !options.includes(current) ? [current, ...options] : options)
