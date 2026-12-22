import { useState, useEffect, useMemo } from 'react'
import {
  Plus,
  Edit2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  X,
  Inbox,
  Wallet,
  ClipboardList,
  Network,
  Building,
  MapPin,
  Gauge,
  Tag,
  ShieldCheck,
  Building2,
} from 'lucide-react'
import { Alert, PageTitle } from '../components/ui'
import { primaryBg } from '../components/styles'
import { Toggle } from '../components/DataTable'
import { useAuthStore } from '../stores/useAuthStore'
import { useMasterStore } from '../stores/useMasterStore'
import { listMaster, createMaster, updateMaster } from '../api/masters'

const PAGE_SIZE_OPTIONS = [10, 25, 50]

const MASTER_TYPES = [
  { key: 'fundingCategories', label: 'Funding Category', icon: Wallet },
  { key: 'fundingAgencies', label: 'Funding Agency', icon: Building2 },
  { key: 'plans', label: 'Plan', icon: ClipboardList },
  { key: 'divisions', label: 'Division', icon: Network },
  { key: 'departments', label: 'Department', icon: Building },
  { key: 'islands', label: 'Island', icon: MapPin },
  { key: 'criticalities', label: 'Criticality', icon: Gauge },
  { key: 'titles', label: 'Title', icon: Tag },
  { key: 'userRoles', label: 'Role', icon: ShieldCheck },
]

const FORM_FIELDS = {
    fundingAgencies: [
    { key: 'fundingCategoryId', label: 'Funding Category Name', type: 'select', required: true },
    { key: 'name', label: 'Funding Agency Name', required: true, maxLength: 200 },
  ],
  // As long as the columns they are saved in
  criticalities: [{ key: 'name', label: 'Criticality Name', required: true, maxLength: 40 }],
  titles: [{ key: 'name', label: 'Title Name', required: true, maxLength: 10 }],
  userRoles: [
    { key: 'name', label: 'Role Name', required: true, maxLength: 30 },
    { key: 'roleCode', label: 'Role Code', required: true, maxLength: 50, upper: true },
  ],
  islands: [
    { key: 'name', label: 'Island Name', required: true, maxLength: 200 },
    { key: 'islandGroupId', label: 'Island Group', type: 'select' },
  ],
}
const fieldsFor = (type, label) =>
  FORM_FIELDS[type] ?? [{ key: 'name', label: `${label} Name`, required: true, maxLength: 200 }]

const inputCls =
  'h-9 rounded-md border border-ink/12 bg-ivory px-2.5 text-sm text-ink outline-none transition focus:border-seal/60 focus:ring-2 focus:ring-seal/15'
// Pop-up fields: no border, no focus ring, just a light fill
const modalInputCls =
  'h-10 w-full rounded-md !border-0 bg-ink/5 px-3 text-sm text-ink !outline-none !ring-0 !shadow-none focus:!border-0 focus:!outline-none focus:!ring-0 focus:!shadow-none'
const noFocusStyle = { outline: 'none', boxShadow: 'none', border: 'none' }

// Up to 5 page numbers around the current page
const pageNumbers = (page, totalPages) => {
  const start = Math.max(1, Math.min(page - 2, totalPages - 4))
  const end = Math.min(totalPages, start + 4)
  return Array.from({ length: end - start + 1 }, (_, i) => start + i)
}

// One dialog for both Add and Edit. `initial` is the row being edited (none when adding).
function MasterFormModal({ title, fields, groups, initial, onClose, onSave }) {
  const [values, setValues] = useState(() =>
    Object.fromEntries(fields.map((f) => [f.key, initial?.[f.key] ?? '']))
  )
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const setValue = (key, value) => setValues((v) => ({ ...v, [key]: value }))

  // Close on Escape
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !saving && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const submit = async (e) => {
    e.preventDefault()
    const body = {}
    for (const f of fields) {
      const raw = (values[f.key] ?? '').toString().trim()
      if (f.required && !raw) return setError(`${f.label} is required.`)
      body[f.key] = f.upper ? raw.toUpperCase() : raw
    }
    setSaving(true)
    setError('')
    try {
      await onSave(body)
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      onClick={() => !saving && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md overflow-hidden rounded-xl bg-ivory shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5" style={primaryBg}>
          <h2 className="text-base font-semibold text-cream">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded p-1 text-cream/80 transition-colors hover:bg-white/15 hover:text-cream"
            aria-label="Close"
          >
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <form onSubmit={submit}>
          <div className="space-y-4 px-5 py-4">
            {fields.map((f, i) => {
              const val = values[f.key] ?? ''
              return (
                <div key={f.key}>
                  <div className="mb-1 flex items-baseline justify-between">
                    <label htmlFor={`form-${f.key}`} className="text-xs font-medium text-ink-dim">
                      {f.label}
                      {f.required && <span className="text-red-600"> *</span>}
                    </label>
                    {f.maxLength && f.type !== 'select' && (
                      <span className="text-[11px] tabular-nums text-ink-faint">
                        {val.toString().length}/{f.maxLength}
                      </span>
                    )}
                  </div>
                  {f.type === 'select' ? (
                    <select
                      id={`form-${f.key}`}
                      value={val}
                      onChange={(e) => setValue(f.key, e.target.value)}
                      className={modalInputCls}
                      style={noFocusStyle}
                    >
                      <option value="">None</option>
                      {groups
                        // keep the current group in the list even if it was switched off
                        .filter((g) => g.status || g.id === initial?.[f.key])
                        .map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <input
                      id={`form-${f.key}`}
                      autoFocus={i === 0}
                      value={val}
                      maxLength={f.maxLength}
                      placeholder={`Enter ${f.label.toLowerCase()}`}
                      onChange={(e) => setValue(f.key, f.upper ? e.target.value.toUpperCase() : e.target.value)}
                      className={`${modalInputCls} ${f.upper ? 'font-mono tracking-wide' : ''}`}
                      style={noFocusStyle}
                    />
                  )}
                </div>
              )
            })}

            {error && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 px-5 pb-4 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-9 rounded-md border border-ink/12 px-4 text-xs font-semibold text-ink-dim hover:bg-ink/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 min-w-20 rounded-md px-4 text-xs font-semibold text-cream hover:opacity-90 disabled:opacity-60"
              style={primaryBg}
            >
              {saving ? 'Saving…' : initial ? 'Update' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function MasterManagementPage() {
  const userId = useAuthStore((s) => s.user?.id)

  const [type, setType] = useState(MASTER_TYPES[0].key)
  const [rows, setRows] = useState([])
  const [groups, setGroups] = useState([]) // island groups
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState({ type: null, text: '' })
  const [showAdd, setShowAdd] = useState(false)
  const [editRow, setEditRow] = useState(null) // the row open in the Edit dialog
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all') // all | active | inactive
  const [togglingIds, setTogglingIds] = useState(() => new Set())

  const report = (t, text) => setFeedback({ type: t, text })
  const master = MASTER_TYPES.find((m) => m.key === type)
  const { label, icon: MasterIcon } = master
  const isIsland = type === 'islands'
  const isAgency = type === 'fundingAgencies'
  const showCode = type === 'userRoles'
  const columnCount = 4 + (isIsland || isAgency ? 1 : 0) + (showCode ? 1 : 0)
  

  // Success messages fade away on their own; errors stay until the next action
  useEffect(() => {
    if (feedback.type !== 'success') return
    const t = setTimeout(() => setFeedback({ type: null, text: '' }), 4000)
    return () => clearTimeout(t)
  }, [feedback])

  const groupName = (id) => groups.find((g) => g.id === id)?.name

  const activeCount = rows.filter((r) => r.status).length

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (statusFilter === 'active' && !r.status) return false
      if (statusFilter === 'inactive' && r.status) return false
      if (!q) return true
      return [r.name, r.roleCode, isIsland ? groupName(r.islandGroupId) : null, isAgency ? groupName(r.fundingCategoryId) : null]
        .filter(Boolean)
        .some((v) => v.toString().toLowerCase().includes(q))
    })
  }, [rows, search, statusFilter, groups]) // eslint-disable-line react-hooks/exhaustive-deps

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const firstIndex = (currentPage - 1) * pageSize
  const pageRows = filteredRows.slice(firstIndex, firstIndex + pageSize)
  const isFiltered = search.trim() !== '' || statusFilter !== 'all'

  useEffect(() => {
    setLoading(true)
    setEditRow(null)
    setShowAdd(false)
    setPage(1)
    setSearch('')
    setStatusFilter('all')
    setFeedback({ type: null, text: '' })
    const requests = [listMaster(type)]
    if (isIsland) requests.push(listMaster('islandGroups'))
    if (isAgency) {
      setRows([])   // don't show the previous master's rows
      setGroups([])
      listMaster('fundingCategories')
        .then(setGroups)
        .catch((err) => report('error', `Could not load Funding Category: ${err.message}`))
    }
    Promise.all(requests)
      .then(([list, groupList]) => {
        setRows(list)
        if (groupList) setGroups(groupList)
      })
    
      .catch((err) => report('error', `Could not load ${label}: ${err.message}`))
      .finally(() => setLoading(false))
  }, [type]) // eslint-disable-line react-hooks/exhaustive-deps

  // Back to page 1 whenever the filters change
  useEffect(() => setPage(1), [search, statusFilter, pageSize])

  const invalidateMasters = useMasterStore((s) => s.invalidate)
  const replaceRow = (saved) => {
    setRows((prev) => prev.map((r) => (r.id === saved.id ? saved : r)))
    invalidateMasters()
  }

  // Status toggle: errors show at the top of the card. Ignores clicks while a save is running.
  const toggleStatus = async (row) => {
    if (togglingIds.has(row.id)) return
    setTogglingIds((s) => new Set(s).add(row.id))
    try {
      const saved = await updateMaster(type, row.id, { status: !row.status, userId })
      replaceRow(saved)
      report('success', `"${saved.name}" is now ${saved.status ? 'active' : 'inactive'}.`)
    } catch (err) {
      report('error', `Could not save: ${err.message}`)
    } finally {
      setTogglingIds((s) => {
        const next = new Set(s)
        next.delete(row.id)
        return next
      })
    }
  }

  // The dialog's handlers throw on error: the dialog shows it and stays open
  const normalise = (values) => {
    const body = { ...values, userId }
    if ('islandGroupId' in body) body.islandGroupId = body.islandGroupId ? Number(body.islandGroupId) : null
    if ('fundingCategoryId' in body) body.fundingCategoryId = Number(body.fundingCategoryId)
    return body
  }

  const handleAdd = async (values) => {
    const created = await createMaster(type, { ...normalise(values), sortOrder: rows.length + 1 })
    setRows((prev) => [...prev, created])
    invalidateMasters()
    // clear filters so the new row is visible, then show its page
    setSearch('')
    setStatusFilter('all')
    setTimeout(() => setPage(Math.ceil((rows.length + 1) / pageSize)))
    setShowAdd(false)
    report('success', `Added "${created.name}".`)
  }

  const handleEdit = async (values) => {
    const saved = await updateMaster(type, editRow.id, normalise(values))
    replaceRow(saved)
    setEditRow(null)
    report('success', `Updated "${saved.name}".`)
  }

  const pageBtnCls = (active) =>
    `flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-xs font-semibold transition-colors ${
      active ? 'border-transparent text-cream' : 'border-ink/12 text-ink-dim hover:bg-ink/5'
    }`

  const filterBtnCls = (active) =>
    `h-7 rounded px-3 text-xs font-semibold transition-colors ${
      active ? 'bg-ivory text-ink shadow-sm' : 'text-ink-dim hover:text-ink'
    }`

  return (
    <section className="p-3 sm:p-5 lg:p-6">
      <PageTitle title="Master Management" subtitle="Manage the choices used in the project form" />

      <div className="rounded-xl border border-ink/10 bg-ivory shadow-sm">
        {/* Card header: master picker + counts + add button */}
        <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-t-xl border-b border-ink/10 bg-gradient-to-r from-slate to-ivory px-3 py-4 sm:px-5">
          {/* accent bar on the left edge */}
          <span className="absolute inset-y-0 left-0 w-1" style={primaryBg} aria-hidden="true" />

          <div className="flex min-w-0 flex-wrap items-center gap-3 sm:gap-4">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-cream shadow-sm"
              style={primaryBg}
              aria-hidden="true"
            >
              <MasterIcon size={20} strokeWidth={1.8} />
            </span>

            <div className="min-w-0">
              <label
                htmlFor="master-type"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint"
              >
                Master
              </label>
              <div className="relative">
                <select
                  id="master-type"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="h-9 min-w-56 cursor-pointer appearance-none rounded-lg border !border-ink/12 bg-ivory py-0 pl-3 pr-9 text-sm font-semibold text-ink shadow-sm transition-colors hover:!border-seal/40 !outline-none !ring-0 focus:!border-seal/50 focus:!outline-none focus:!ring-0 focus-visible:!outline-none"
                  style={{ outline: 'none' }}
                >
                  {MASTER_TYPES.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={16}
                  strokeWidth={2}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-dim"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

          <button
            onClick={() => setShowAdd(true)}
            disabled={loading}
            className="group flex h-10 items-center gap-2 rounded-lg pl-2 pr-4 text-sm font-semibold text-cream shadow-md transition-all hover:-translate-y-px hover:shadow-lg active:translate-y-0 disabled:pointer-events-none disabled:opacity-60"
            style={primaryBg}
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/15 transition-transform group-hover:rotate-90">
              <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
            </span>
            Add {label}
          </button>
        </div>

        <div className="p-3 sm:p-5">
          {feedback.text && (
            <Alert type={feedback.type ?? 'info'} className="mb-4">
              {feedback.text}
            </Alert>
          )}

          {/* Toolbar: title, search, status filter */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-ink">{label} List</h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  size={14}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Search ${label.toLowerCase()}…`}
                  aria-label={`Search ${label}`}
                  className={`${inputCls} w-56 pl-8`}
                />
              </div>
              <div role="group" aria-label="Filter by status" className="flex rounded-md bg-ink/5 p-1">
                {[
                  ['all', 'All'],
                  ['active', 'Active'],
                  ['inactive', 'Inactive'],
                ].map(([key, text]) => (
                  <button
                    key={key}
                    onClick={() => setStatusFilter(key)}
                    aria-pressed={statusFilter === key}
                    className={filterBtnCls(statusFilter === key)}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-ink/10">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink/10 bg-ink/[0.03] text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                  <th className="w-16 px-4 py-2.5">S.No</th>
                  <th className="px-4 py-2.5">{label} Name</th>
                  {showCode && <th className="px-4 py-2.5">Role Code</th>}
                  {isIsland && <th className="px-4 py-2.5">Island Group</th>}
                  {isAgency && <th className="px-4 py-2.5">Funding Category</th>}
                  <th className="w-28 px-4 py-2.5">Status</th>
                  <th className="w-20 px-4 py-2.5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading &&
                  Array.from({ length: 5 }, (_, i) => (
                    <tr key={`sk-${i}`} className="border-b border-ink/5 last:border-0">
                      <td colSpan={columnCount} className="px-4 py-3">
                        <div className="h-4 animate-pulse rounded bg-ink/5" />
                      </td>
                    </tr>
                  ))}

                {!loading &&
                  pageRows.map((row, i) => (
                    <tr
                      key={row.id}
                      className="border-b border-ink/5 transition-colors last:border-0 hover:bg-ink/[0.025]"
                    >
                      <td className="px-4 py-2.5 tabular-nums text-ink-faint">{firstIndex + i + 1}</td>
                      <td className={`px-4 py-2.5 font-medium ${row.status ? 'text-ink' : 'text-ink-faint'}`}>
                        {row.name}
                      </td>
                      {showCode && (
                        <td className="px-4 py-2.5">
                          {row.roleCode ? (
                            <code className="rounded bg-ink/5 px-1.5 py-0.5 font-mono text-xs text-ink-dim">
                              {row.roleCode}
                            </code>
                          ) : (
                            <span className="text-ink-faint">—</span>
                          )}
                        </td>
                      )}
                      {isIsland && (
                        <td className="px-4 py-2.5 text-ink-dim">{groupName(row.islandGroupId) ?? '—'}</td>
                      )}
                      {isAgency && (
                        <td className="px-4 py-2.5 text-ink-dim">{groupName(row.fundingCategoryId) ?? '—'}</td>
                      )}
                      <td className="px-4 py-2.5">
                        <div
                          className={`flex items-center ${togglingIds.has(row.id) ? 'pointer-events-none opacity-50' : ''}`}
                        >
                          <Toggle
                            checked={row.status}
                            onChange={() => toggleStatus(row)}
                            label={`Toggle ${row.name}`}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <button
                          onClick={() => setEditRow(row)}
                          className="inline-flex rounded-md p-1.5 text-ink-dim transition-colors hover:bg-seal/10 hover:text-seal"
                          aria-label={`Edit ${row.name}`}
                          title="Edit"
                        >
                          <Edit2 size={14} strokeWidth={1.8} />
                        </button>
                      </td>
                    </tr>
                  ))}

                {!loading && filteredRows.length === 0 && (
                  <tr>
                    <td colSpan={columnCount} className="px-4 py-12 text-center">
                      <Inbox size={28} strokeWidth={1.4} className="mx-auto mb-2 text-ink-faint" aria-hidden="true" />
                      {isFiltered ? (
                        <>
                          <p className="text-sm text-ink-dim">No {label.toLowerCase()} matches your filters.</p>
                          <button
                            onClick={() => {
                              setSearch('')
                              setStatusFilter('all')
                            }}
                            className="mt-2 text-xs font-semibold text-seal hover:underline"
                          >
                            Clear filters
                          </button>
                        </>
                      ) : (
                        <>
                          <p className="text-sm text-ink-dim">No {label.toLowerCase()} entries yet.</p>
                          <button
                            onClick={() => setShowAdd(true)}
                            className="mt-2 text-xs font-semibold text-seal hover:underline"
                          >
                            Add the first one
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {!loading && filteredRows.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-ink-dim">
                <span>
                  Showing <b className="text-ink">{firstIndex + 1}</b>–
                  <b className="text-ink">{Math.min(firstIndex + pageSize, filteredRows.length)}</b> of{' '}
                  <b className="text-ink">{filteredRows.length}</b>
                  {isFiltered && ` (filtered from ${rows.length})`}
                </span>
                <label className="flex items-center gap-1.5">
                  Rows per page
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="h-7 rounded border border-ink/12 bg-ivory px-1.5 text-xs"
                  >
                    {PAGE_SIZE_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {totalPages > 1 && (
                <nav aria-label="Pagination" className="flex items-center gap-1">
                  <button
                    onClick={() => setPage(currentPage - 1)}
                    disabled={currentPage === 1}
                    className={`${pageBtnCls(false)} disabled:cursor-not-allowed disabled:opacity-40`}
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={14} strokeWidth={1.8} />
                  </button>
                  {pageNumbers(currentPage, totalPages).map((n) => (
                    <button
                      key={n}
                      onClick={() => setPage(n)}
                      aria-current={n === currentPage ? 'page' : undefined}
                      className={pageBtnCls(n === currentPage)}
                      style={n === currentPage ? primaryBg : undefined}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    onClick={() => setPage(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    className={`${pageBtnCls(false)} disabled:cursor-not-allowed disabled:opacity-40`}
                    aria-label="Next page"
                  >
                    <ChevronRight size={14} strokeWidth={1.8} />
                  </button>
                </nav>
              )}
            </div>
          )}
        </div>
      </div>

      {showAdd && (
        <MasterFormModal
          key={`add-${type}`}
          title={`Add ${label}`}
          fields={fieldsFor(type, label)}
          groups={groups}
          onClose={() => setShowAdd(false)}
          onSave={handleAdd}
        />
      )}

      {editRow && (
        <MasterFormModal
          key={`edit-${type}-${editRow.id}`}
          title={`Edit ${label}`}
          fields={fieldsFor(type, label)}
          groups={groups}
          initial={editRow}
          onClose={() => setEditRow(null)}
          onSave={handleEdit}
        />
      )}
    </section>
  )
}