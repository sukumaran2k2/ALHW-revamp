import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { CheckCircle2, ChevronDown, Edit2, Eye, FileSearch, FileX2, Gavel, HardHat, RotateCcw, SlidersHorizontal, Trash2,Ban } from 'lucide-react'
import { RaiseDropModal, ReviewDropModal } from '../components/DropModals'
import DataTable from '../components/DataTable'
import { Alert, PageTitle, StatusBadge } from '../components/ui'
import { canDecideDropRequest, canRaiseDropRequest } from '../constants/roles'
import { useAuthStore } from '../stores/useAuthStore'
import { useProjectStore } from '../stores/useProjectStore'
import { listDropRequests } from '../api/projects'
import { formatCrore } from '../lib/projectStatus'
import { isDropped } from '../lib/projectActive'
import { stageTabs, tabForKey, toListRow } from '../lib/projectStages'
import { useMasters } from '../stores/useMasterStore'
import { formatDate } from '../lib/format'
import { inputCls } from '../components/styles'

const TAB_ICONS = {
  planning: FileSearch,
  tendering: Gavel,
  implementation: HardHat,
  completion: CheckCircle2,
  dropped: Trash2,
}

// current_stage_id → tab
// const TAB_BY_STAGE_ID = { 1: 'planning', 2: 'tendering', 3: 'implementation', 4: 'completion' }

// ── Cells ──────────────────────────────────────────────────────

const dash = <span className="text-ink-faint">-</span>

function ProjectIdCell({ row }) {
  return (
    <Link to={`/projects/${row.id}`} className="font-medium text-seal underline-offset-2 hover:underline">
      {row.projectCode}
    </Link>
  )
}

function ProjectNameCell({ row }) {
  return (
    <div className="min-w-[220px] max-w-sm">
      <span className="line-clamp-2 text-ink" title={row.name}>
        {row.name}
      </span>
      {row.pendingDropRequest && row.tabKey !== 'dropped' && (
        <span className="mt-1 inline-block">
          <StatusBadge tone="warning">Drop Requested</StatusBadge>
        </span>
      )}
    </div>
  )
}

const Money = ({ value }) => (value === null || value === undefined ? dash : <span className="tnum font-medium text-ink">{formatCrore(value)}</span>)

const DateCell = ({ value }) => (value ? <span className="tnum whitespace-nowrap">{formatDate(value)}</span> : dash)

function Progress({ value, colour }) {
  if (value === null || value === undefined) return dash
  return (
    <div className="flex min-w-[110px] items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10" aria-hidden="true">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: colour }} />
      </div>
      <span className="tnum w-9 text-right text-xs font-medium text-ink">{value}%</span>
    </div>
  )
}

function ScheduleCell({ row }) {
  if (!row.scheduleLabel) return dash
  return <StatusBadge tone={row.scheduleDelayed ? 'danger' : 'success'}>{row.scheduleLabel}</StatusBadge>
}

// Opens the drop window of a project: to ask for the drop, or to decide a
// request that is waiting. Completed projects cannot be dropped.
function DropButton({ row, user, onDrop }) {
  const pending = row.pendingDropRequest
  const allowed = pending ? canDecideDropRequest(user) : canRaiseDropRequest(user) && row.tabKey !== 'completion'
  if (row.status === 'Dropped' || !allowed) return null
  const label = `${pending ? 'Review drop request of' : 'Drop'} ${row.projectCode}`
  return (
    <button
      type="button"
      onClick={() => onDrop(row)}
      className={`inline-flex rounded p-1 transition-colors ${pending ? 'text-amber-600 hover:bg-amber-500/10' : 'text-red-600 hover:bg-red-500/10'}`}
      title={label}
      aria-label={label}
    >
      {/* {pending ? <Gavel size={14} strokeWidth={1.8} /> : <FileX2 size={14} strokeWidth={1.8} />} */}
      {pending ? <Gavel size={14} strokeWidth={1.8} /> : <Ban size={14} strokeWidth={1.8} />}
    </button>
  )
}

function ActionCell({ row, user, onDrop }) {
  const dropped = row.status === 'Dropped'
  const label = `${dropped ? 'View' : 'Edit'} ${row.projectCode}`
  return (
    <div className="flex items-center justify-center gap-1">
      <Link
        to={`/projects/${row.id}`}
        className="inline-flex rounded p-1 text-ink-dim transition-colors hover:bg-brass/10 hover:text-brass"
        title={label}
        aria-label={label}
      >
        {dropped ? <Eye size={14} strokeWidth={1.8} /> : <Edit2 size={14} strokeWidth={1.8} />}
      </Link>
      <DropButton row={row} user={user} onDrop={onDrop} />
    </div>
  )
}

// ── Columns per stage tab (ALHW UI - LIST PAGE sheet) ──────────

const money = (key, label) => ({
  key,
  label,
  sortable: true,
  align: 'right',
  text: (r) => (r[key] === null || r[key] === undefined ? '' : Number(r[key]).toFixed(2)),
  render: (r) => <Money value={r[key]} />,
})
const date = (key, label) => ({ key, label, sortable: true, text: (r) => (r[key] ? formatDate(r[key]) : ''), render: (r) => <DateCell value={r[key]} /> })
const progress = (key, label, colour) => ({
  key,
  label,
  sortable: true,
  text: (r) => (r[key] === null || r[key] === undefined ? '' : `${r[key]}%`),
  render: (r) => <Progress value={r[key]} colour={colour} />,
})

const SNO = { key: '_sno', label: 'S.No', noExport: true, render: (r) => <span className="text-ink-faint">{r._idx + 1}</span> }
const ID = { key: 'projectCode', label: 'Project ID', sortable: true, render: (r) => <ProjectIdCell row={r} /> }
const NAME = { key: 'name', label: 'Project Name', sortable: true, render: (r) => <ProjectNameCell row={r} /> }
const REF = { key: 'referenceNumber', label: 'Project Reference Number', sortable: true, render: (r) => r.referenceNumber || dash }
// The page adds its render, which needs the user and the drop window
const ACTION = { key: '_action', label: 'Action', noExport: true, align: 'center' }
const PHYSICAL = progress('physicalProgress', 'Physical Progress', 'var(--color-brass)')
const FINANCIAL = progress('financialProgress', 'Financial Progress', 'var(--color-sea)')

const COLUMNS = {
  planning: [
    SNO, ID, NAME, REF,
    money('estimatedCost', 'Estimated Cost (₹ Cr)'),
    date('estimatedStartDate', 'Estimated Start Date'),
    date('estimatedEndDate', 'Estimated End Date'),
    ACTION,
  ],
  tendering: [SNO, ID, NAME, REF, money('estimatedCost', 'Estimated Cost (₹ Cr)'), money('awardedCost', 'Awarded Cost (₹ Cr)'), ACTION],
  implementation: [
    SNO, ID, NAME, REF,
    money('awardedCost', 'Awarded Cost (₹ Cr)'),
    // Sorts by days of delay; searches and exports the wording
    { key: 'delayDays', label: 'Project Status', sortable: true, text: (r) => r.scheduleLabel ?? '', render: (r) => <ScheduleCell row={r} /> },
    PHYSICAL, FINANCIAL, ACTION,
  ],
  completion: [SNO, ID, NAME, REF, money('awardedCost', 'Awarded Cost (₹ Cr)'), money('closureCost', 'Closure Cost (₹ Cr)'), PHYSICAL, FINANCIAL, ACTION],
  dropped: [
    SNO, ID, NAME, REF,
    money('estimatedCost', 'Estimated Cost (₹ Cr)'),
    {
      key: 'dropReason',
      label: 'Reason for Drop',
      sortable: true,
      render: (r) => (r.dropReason ? <span className="line-clamp-3 block min-w-[200px] max-w-sm" title={r.dropReason}>{r.dropReason}</span> : dash),
    },
    date('droppedOn', 'Dropped On'),
    ACTION,
  ],
}

// ── Filters ────────────────────────────────────────────────────

const EMPTY_FILTERS = {
  division: '',
  plan: '',
  fundingCategory: '',
  islandGroup: '',
  island: '',
  criticality: '',
  costMin: '',
  costMax: '',
  schedule: '',
  dropRequest: '',
  physicalMin: '',
  physicalMax: '',
  // financialMin: '',
  // financialMax: '',
}

// The cost a tab's cost filter works on: the first cost column of the tab
const COST_KEY = { planning: 'estimatedCost', tendering: 'estimatedCost', implementation: 'awardedCost', completion: 'awardedCost', dropped: 'estimatedCost' }
const COST_LABEL = { estimatedCost: 'Estimated Cost (₹ Cr)', awardedCost: 'Awarded Cost (₹ Cr)' }
// const hasProgress = (tab) => tab === 'implementation' || tab === 'completion'

const inRange = (value, min, max) => {
  if (min === '' && max === '') return true
  if (value === null || value === undefined) return false
  return (min === '' || value >= Number(min)) && (max === '' || value <= Number(max))
}

function applyFilters(rows, f, tab) {
  const costKey = COST_KEY[tab]
  return rows.filter(
    (r) =>
      (!f.division || r.division === f.division) &&
      (!f.plan || r.plan === f.plan) &&
      (!f.fundingCategory || r.fundingCategory === f.fundingCategory) &&
      (!f.islandGroup || r.islandGroup === f.islandGroup) &&
      (!f.island || r.island === f.island) &&
      (!f.criticality || r.criticality === f.criticality) &&
      inRange(r[costKey], f.costMin, f.costMax) &&
      (tab !== 'implementation' || !f.schedule || (f.schedule === 'delayed' ? r.scheduleDelayed : r.scheduleLabel === 'On time')) &&
      (tab === 'dropped' || !f.dropRequest || (f.dropRequest === 'pending' ? !!r.pendingDropRequest : !r.pendingDropRequest)) 
      // &&
      // (!hasProgress(tab) || inRange(r.physicalProgress, f.physicalMin, f.physicalMax)) &&
      // (!hasProgress(tab) || inRange(r.financialProgress, f.financialMin, f.financialMax))
  )
}

// Filters that apply on this tab and are set
function activeFilterCount(f, tab) {
  const applies = {
    schedule: tab === 'implementation',
    dropRequest: tab !== 'dropped',
    // physicalMin: hasProgress(tab),
    // physicalMax: hasProgress(tab),
    // financialMin: hasProgress(tab),
    // financialMax: hasProgress(tab),
  }
  return Object.keys(EMPTY_FILTERS).filter((k) => f[k] !== '' && applies[k] !== false).length
}

const selectCls = `${inputCls} cursor-pointer`
const labelCls = 'mb-1 block text-xs font-medium text-ink-dim'

function RangeField({ label, min, max, onMin, onMax, step = '0.01', limit }) {
  return (
    <fieldset>
      <legend className={labelCls}>{label}</legend>
      <div className="flex items-center gap-2">
        <input type="number" inputMode="decimal" min="0" max={limit} step={step} value={min} onChange={(e) => onMin(e.target.value)} placeholder="Min" aria-label={`${label} minimum`} className={selectCls} />
        <span className="text-xs text-ink-faint">to</span>
        <input type="number" inputMode="decimal" min="0" max={limit} step={step} value={max} onChange={(e) => onMax(e.target.value)} placeholder="Max" aria-label={`${label} maximum`} className={selectCls} />
      </div>
    </fieldset>
  )
}

function SelectField({ id, label, value, onChange, options }) {
  return (
    <div>
      <label htmlFor={id} className={labelCls}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
        <option value="">All</option>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </div>
  )
}

function FilterPanel({ tab, filters, setFilter, islands, onReset }) {
  const masters = useMasters()
  return (
    <div id="project-filters" className="space-y-3 rounded-lg border border-ink/10 bg-slate/40 p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Filter Projects</h3>
        <button type="button" onClick={onReset} className="text-xs font-medium text-red-600 hover:underline">
          Reset All Filters
        </button>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <SelectField id="f-division" label="Division" value={filters.division} onChange={(v) => setFilter('division', v)} options={masters.divisions} />
        <SelectField id="f-plan" label="Plan" value={filters.plan} onChange={(v) => setFilter('plan', v)} options={masters.plans} />
        <SelectField id="f-funding" label="Funding Agency Category" value={filters.fundingCategory} onChange={(v) => setFilter('fundingCategory', v)} options={masters.fundingCategories} />
        <SelectField id="f-island-group" label="Island Group" value={filters.islandGroup} onChange={(v) => setFilter('islandGroup', v)} options={masters.islandGroups} />
        <SelectField id="f-island" label="Island" value={filters.island} onChange={(v) => setFilter('island', v)} options={islands} />
        <SelectField id="f-criticality" label="Criticality" value={filters.criticality} onChange={(v) => setFilter('criticality', v)} options={masters.criticalities} />
        {tab === 'implementation' && (
          <div>
            <label htmlFor="f-schedule" className={labelCls}>Project Status</label>
            <select id="f-schedule" value={filters.schedule} onChange={(e) => setFilter('schedule', e.target.value)} className={selectCls}>
              <option value="">All</option>
              <option value="ontime">On time</option>
              <option value="delayed">Delayed</option>
            </select>
          </div>
        )}
        {tab !== 'dropped' && (
          <div>
            <label htmlFor="f-drop" className={labelCls}>Drop Request</label>
            <select id="f-drop" value={filters.dropRequest} onChange={(e) => setFilter('dropRequest', e.target.value)} className={selectCls}>
              <option value="">All</option>
              <option value="pending">Pending approval</option>
              <option value="none">No drop request</option>
            </select>
          </div>
        )}
        <RangeField
          label={COST_LABEL[COST_KEY[tab]]}
          min={filters.costMin}
          max={filters.costMax}
          onMin={(v) => setFilter('costMin', v)}
          onMax={(v) => setFilter('costMax', v)}
        />
        {/* {hasProgress(tab) && (
          <>
            <RangeField label="Physical Progress (%)" step="1" limit="100" min={filters.physicalMin} max={filters.physicalMax} onMin={(v) => setFilter('physicalMin', v)} onMax={(v) => setFilter('physicalMax', v)} />
            <RangeField label="Financial Progress (%)" step="1" limit="100" min={filters.financialMin} max={filters.financialMax} onMin={(v) => setFilter('financialMin', v)} onMax={(v) => setFilter('financialMax', v)} />
          </>
        )} */}
      </div>
    </div>
  )
}

// ── Stage tabs ─────────────────────────────────────────────────

function StageTabs({ tabs, active, counts, onChange }) {
  return (
    <div role="tablist" aria-label="Project stage" className="mb-4 flex overflow-x-auto overflow-y-hidden border-b border-ink/10">
      {tabs.map((tab) => {
        const selected = tab.key === active
        const Icon = TAB_ICONS[tab.key]
        const isDropped = tab.key === 'dropped'
        return (
          <button
            key={tab.key}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls="project-tabpanel"
            onClick={() => onChange(tab.key)}
            className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm transition-colors ${
              selected
                ? isDropped
                  ? 'border-red-600 font-semibold text-red-600'
                  : 'border-seal font-semibold text-seal'
                : 'border-transparent font-medium text-ink-dim hover:text-ink'
            }`}
          >
            <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
            {tab.label}
            <span
              className={`rounded-full px-2 py-px text-[11px] font-semibold ${
                selected ? (isDropped ? 'bg-red-600 text-white' : 'bg-seal text-cream') : 'bg-ink/10 text-ink-dim'
              }`}
            >
              {counts[tab.key] ?? 0}
            </span>
          </button>
        )
      })}
    </div>
  )
}

// ── Page ───────────────────────────────────────────────────────

export default function ProjectList() {
  const { projects, loaded, loading, error, fetchProjects } = useProjectStore()
  const user = useAuthStore((s) => s.user)
  // Result of adding a project, handed over by the Add Project page
  const addNotice = useLocation().state?.notice
  const [dropNotice, setDropNotice] = useState(null)
  const notice = dropNotice ?? addNotice
  const [dropping, setDropping] = useState(null) // the project whose drop window is open
  const [searchParams, setSearchParams] = useSearchParams()
  const { stages, ready: mastersReady, error: mastersError } = useMasters()
  const tabs = useMemo(() => stageTabs(stages), [stages])
  const tab = tabForKey(tabs, searchParams.get('stage'))
  const activeTab = tab.key
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [dropVersion, setDropVersion] = useState(0) // bumped after a drop request is raised or decided
  // Approved drop requests, for the Dropped tab's reason and date (by project id)
  const [dropDecisions, setDropDecisions] = useState({})

  // Always fetch fresh on opening the list; the store shows the last copy meanwhile
  useEffect(() => {
    fetchProjects({ force: true })
  }, [fetchProjects])

  useEffect(() => {
    let cancelled = false
    listDropRequests({ status: 'Approved' })
      .then((requests) => {
        if (cancelled) return
        const byProject = {}
        for (const r of requests) byProject[r.projectId ?? r.project?.id] ??= r
        setDropDecisions(byProject)
      })
      .catch(() => {}) // the columns show "-" without them
    return () => {
      cancelled = true
    }
  }, [dropVersion])

  // Active projects (active 1) are listed under their current stage, also while a
  // drop request is pending. Dropped projects (active 0) are listed under Dropped.
  const allRows = useMemo(
    () =>
      projects.map((p) => {
        const row = toListRow(p, stages, dropDecisions)
        return isDropped(p) ? { ...row, status: 'Dropped', tabKey: 'dropped' } : row
      }),
    [projects, stages, dropDecisions]
  )

  const counts = useMemo(() => {
    const c = {}
    for (const r of allRows) c[r.tabKey] = (c[r.tabKey] ?? 0) + 1
    return c
  }, [allRows])

  // Islands of the chosen island group that have projects (all islands when no group is chosen)
  const islands = useMemo(
    () => [...new Set(allRows.filter((r) => !filters.islandGroup || r.islandGroup === filters.islandGroup).map((r) => r.island).filter(Boolean))].sort(),
    [allRows, filters.islandGroup]
  )

  const rows = useMemo(
    () => applyFilters(allRows.filter((r) => r.tabKey === activeTab), filters, activeTab),
    [allRows, activeTab, filters]
  )

  // A new island group clears an island that may not belong to it
  const setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value, ...(key === 'islandGroup' ? { island: '' } : {}) }))
  const resetFilters = () => setFilters(EMPTY_FILTERS)
  const filterCount = activeFilterCount(filters, activeTab)

  const changeTab = (key) => setSearchParams(key === tabs[0].key ? {} : { stage: key }, { replace: true })

  const columns = useMemo(
    () => COLUMNS[activeTab].map((c) => (c === ACTION ? { ...c, render: (r) => <ActionCell row={r} user={user} onDrop={setDropping} /> } : c)),
    [activeTab, user]
  )

  const finishDrop = (text) => {
    setDropNotice({ type: 'success', text: `${dropping.projectCode}: ${text}` })
    setDropping(null)
    setDropVersion((v) => v + 1)
    fetchProjects({ force: true })
  }

  const filterSlot = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setFiltersOpen((v) => !v)}
        aria-expanded={filtersOpen}
        aria-controls="project-filters"
        className={`flex h-8 items-center gap-1.5 rounded border px-3 text-xs font-medium transition-colors ${
          filtersOpen || filterCount
            ? 'border-seal/40 bg-seal/5 text-seal'
            : 'border-ink/12 bg-ivory text-ink-dim hover:border-seal/30 hover:bg-seal/5 hover:text-seal'
        }`}
      >
        <SlidersHorizontal size={13} strokeWidth={1.8} aria-hidden="true" />
        Filter
        {filterCount > 0 && <span className="rounded-full bg-seal px-1.5 text-[10px] font-semibold text-cream">{filterCount}</span>}
        <ChevronDown size={11} strokeWidth={1.8} className={`opacity-50 transition-transform ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {filterCount > 0 && (
        <button
          type="button"
          onClick={resetFilters}
          className="flex h-8 items-center gap-1 rounded border border-ink/12 bg-ivory px-2.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-500/5"
        >
          <RotateCcw size={12} aria-hidden="true" />
          Reset
        </button>
      )}
    </div>
  )

  return (
    <section className="p-3 sm:p-5 lg:p-6">
      <PageTitle title="Project List" subtitle="Central Plan Works - All projects under ALHW" />
      <div className="rounded-xl border border-ink/10 bg-ivory p-3 shadow-sm sm:p-5">
        {mastersReady && <StageTabs tabs={tabs} active={activeTab} counts={counts} onChange={changeTab} />}
        <Alert type={notice?.type} className="mb-3">
          {notice?.text}
        </Alert>
        <Alert type="error" className="mb-3">
          {error ? `Could not load projects: ${error}` : mastersError && `Could not load the choice lists: ${mastersError}`}
        </Alert>
        <div id="project-tabpanel" role="tabpanel" aria-label={tab.label}>
          {mastersError ? null : !mastersReady || (!loaded && loading) ? (
            <p className="py-8 text-center text-sm text-ink-dim">Loading projects…</p>
          ) : (
            <DataTable
              key={activeTab}
              title={`Project List - ${tab.label}`}
              columns={columns}
              data={rows}
              filterSlot={filterSlot}
              panel={filtersOpen ? <FilterPanel tab={activeTab} filters={filters} setFilter={setFilter} islands={islands} onReset={resetFilters} /> : null}
              searchPlaceholder="Search project ID, name, reference…"
              emptyText={filterCount ? 'No projects match these filters.' : `No projects in ${tab.label}.`}
            />
          )}
        </div>
      </div>
      {dropping &&
        (dropping.pendingDropRequest ? (
          <ReviewDropModal
            project={dropping}
            request={dropping.pendingDropRequest}
            onClose={() => setDropping(null)}
            onDecided={(decision) => finishDrop(decision === 'approve' ? 'project dropped.' : 'drop request rejected.')}
          />
        ) : (
          <RaiseDropModal project={dropping} onClose={() => setDropping(null)} onRaised={() => finishDrop('drop request submitted.')} />
        ))}
    </section>
  )
}