import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { CheckCircle2, ChevronDown, Download, Edit2, Eye, FileSearch, Gavel, HardHat, RotateCcw, SlidersHorizontal, Ban } from 'lucide-react'
import { RaiseDropModal, ReviewDropModal } from '../components/DropModals'
import DataTable from '../components/DataTable'
import { Alert, PageTitle, StatusBadge } from '../components/ui'
import { canDecideDropRequest, canRaiseDropRequest } from '../constants/roles'
import { useAuthStore } from '../stores/useAuthStore'
import { useProjectStore } from '../stores/useProjectStore'
import { listDropRequests, listProjectsForExport  } from '../api/projects'
import { formatCrore } from '../lib/projectStatus'
import { isDropped } from '../lib/projectActive'
import { stageTabs, tabForKey, toListRow } from '../lib/projectStages'
import { useMasters } from '../stores/useMasterStore'
import { formatDate } from '../lib/format'
import { inputCls } from '../components/styles'
import * as XLSX from 'xlsx'

const TAB_ICONS = {
  planning: FileSearch,
  tendering: Gavel,
  implementation: HardHat,
  completion: CheckCircle2,
  dropped: Ban,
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
      <Link
        to={`/projects/${row.id}/view`}
        className="line-clamp-2 font-semibold text-seal underline-offset-2"
        title={row.name}
      >
        {row.name}
      </Link>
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
  if (isDropped(row) || !allowed) return null
  const label = `${pending ? 'Review drop request of' : 'Drop'} ${row.projectCode}`
  return (
    <button
      type="button"
      onClick={() => onDrop(row)}
      className={`inline-flex rounded p-1 transition-colors ${pending ? 'text-amber-600 hover:bg-amber-500/10' : 'text-red-600 hover:bg-red-500/10'}`}
      title={label}
      aria-label={label}
    >
      {pending ? <Gavel size={14} strokeWidth={1.8} /> : <Ban size={14} strokeWidth={1.8} />}
    </button>
  )
}

function ActionCell({ row, user, onDrop }) {
  // Dropped and completed projects are read-only
  const readOnly = isDropped(row) || row.tabKey === 'completion'
  const label = `${readOnly ? 'View' : 'Edit'} ${row.projectCode}`
  return (
    <div className="flex items-center justify-center gap-1">
      <Link
        to={`/projects/${row.id}`}
        className="inline-flex rounded p-1 text-ink-dim transition-colors hover:bg-brass/10 hover:text-brass"
        title={label}
        aria-label={label}
      >
        {readOnly ? <Eye size={14} strokeWidth={1.8} /> : <Edit2 size={14} strokeWidth={1.8} />}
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
// ── Export all ─────────────────────────────────────────────────

// ── Export all ─────────────────────────────────────────────────

// ── Export all ─────────────────────────────────────────────────

const toNumber = (v) => (v === null || v === undefined || v === '' ? null : Number(v))
const toDate = (v) => (v ? String(v).slice(0, 10) : '')

// [column heading, width, value]
const EXPORT_COLUMNS = [
  ['Project ID', 18, (p) => p.projectCode],
  ['Project Name', 60, (p) => p.name],
  ['Project Reference Number', 28, (p) => p.referenceNumber],
  ['Project Cost (₹ Cr)', 20, (p) => toNumber(p.cost)],
  ['Expected Start Date', 20, (p) => toDate(p.expectedStartDate)],
  ['Expected End Date', 20, (p) => toDate(p.expectedEndDate)],
  ['Criticality', 14, (p) => p.criticality],
  ['Project Brief', 80, (p) => p.brief],
  ['Funding Agency Category', 26, (p) => p.fundingCategory],
  ['Funding Agency', 26, (p) => p.fundingAgency],
  ['Plan', 20, (p) => p.plan],
  ['Division', 20, (p) => p.division],
  ['Department', 24, (p) => p.department],
  ['Island Group', 20, (p) => p.islandGroup],
  ['Island', 20, (p) => p.island],
  ['Latitude', 14, (p) => toNumber(p.latitude)],
  ['Longitude', 14, (p) => toNumber(p.longitude)],
]



const CURRENT_STAGE_COLUMN = ['Current Stage', 22, (p) => p.stageName]

// Excel order of the sub-stage columns. null marks where Current Stage goes.
const SUBSTAGE_ORDER = [
  'Pre-feasibility Survey',
  'DPR Preparation',
  null,
  'Tech. Sanction obtained',
  'Tender Document approved',
  'Tender Notice Issued',
  'Technical Evaluation completed',
  'Financial Evaluation completed',
  'Sanction of Competent Authority obtained for Award',
  'Work Awarded / LOA Issued',
  'Award of Contract',
  'Contract Agreement Signed',
]

// Ignores differences in capitals and spaces
const normalise = (s) => String(s).replace(/\s+/g, '').toLowerCase()

function substageColumns(name) {
  const key = normalise(name)
  const find = (p) => Object.values(p.substages ?? {}).find((s) => normalise(s.name) === key)
  return [
    [`${name} - Actual Start`, 30, (p) => toDate(find(p)?.start)],
    [`${name} - Actual End`, 30, (p) => toDate(find(p)?.end)],
  ]
}

function exportAllProjects(projects) {
  // Sub-stages in the data but not in the list above go at the end
  const listed = new Set(SUBSTAGE_ORDER.filter(Boolean).map(normalise))
  const others = new Map()
  for (const p of projects) {
    for (const s of Object.values(p.substages ?? {})) {
      const key = normalise(s.name)
      if (!listed.has(key)) others.set(key, s.name)
    }
  }

  const columns = [
    ...EXPORT_COLUMNS,
    ...SUBSTAGE_ORDER.flatMap((name) => (name ? substageColumns(name) : [CURRENT_STAGE_COLUMN])),
    ['Physical Progress (%)', 24, (p) => toNumber(p.physicalProgress)],
    ['Financial Progress (%)', 24, (p) => toNumber(p.financialProgress)],
    ['Awarded Cost (₹ Cr)', 20, (p) => toNumber(p.awardedCost)],
    ['Tech. Sanction Cost (₹ Cr)', 26, (p) => toNumber(p.techSanctionCost)],
    ['Expenditure till date (₹ Cr)', 30, (p) => toNumber(p.expenditureTillDate)],
    ['Actual Completion Date', 24, (p) => toDate(p.actualCompletionDate)],
    ['Closure Cost (₹ Cr)', 20, (p) => toNumber(p.closureCost)],
    ...[...others.values()].flatMap(substageColumns),
  ]

  const header = columns.map(([label]) => label)
  const body = projects.map((p) => columns.map(([, , value]) => value(p) ?? ''))

  const sheet = XLSX.utils.aoa_to_sheet([header, ...body])
  sheet['!cols'] = columns.map((c) => ({ wch: c[1] }))

  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'All Projects')
  XLSX.writeFile(book, `all-projects-${new Date().toLocaleDateString('en-CA')}.xlsx`)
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

  // Active projects (status 1) are listed under their current stage, also while a
  // drop request is pending. Dropped projects (status 0) are listed under Dropped.
  const allRows = useMemo(
    () => projects.map((p) => toListRow(p, stages, dropDecisions)),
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
    const [exporting, setExporting] = useState(false)

    const handleExport = async () => {
    setExporting(true)
    try {
      exportAllProjects(await listProjectsForExport())
    } catch (e) {
      setDropNotice({ type: 'error', text: `Could not export projects: ${e.message}` })
    } finally {
      setExporting(false)
    }
    }

  const filterSlot = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setFiltersOpen((v) => !v)}
        aria-expanded={filtersOpen}
        aria-controls="project-filters"
        className="flex h-8 items-center gap-1.5 rounded border border-ink/12 bg-ivory px-3 text-xs font-medium text-ink-dim hover:text-seal"
      >
        <SlidersHorizontal size={13} strokeWidth={1.8} aria-hidden="true" />
        Filter
        {filterCount > 0 && <span className="rounded-full bg-seal px-1.5 text-[10px] font-semibold text-cream">{filterCount}</span>}
        <ChevronDown size={11} className={filtersOpen ? 'rotate-180' : ''} aria-hidden="true" />
      </button>
      {filterCount > 0 && (
        <button type="button" onClick={resetFilters} className="flex h-8 items-center gap-1 rounded border border-ink/12 bg-ivory px-2.5 text-xs font-medium text-red-600">
          <RotateCcw size={12} aria-hidden="true" />
          Reset
        </button>
      )}
    </div>
  )

  return (
    <section className="p-3 sm:p-5 lg:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
  <PageTitle title="Project List" subtitle="Central Plan Works - All projects under ALHW" />
  <button
  type="button"
  onClick={handleExport}
  disabled={exporting}
  className="ml-auto flex h-9 items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 shadow-sm hover:bg-emerald-100 disabled:opacity-50"
>
  <Download size={15} strokeWidth={1.8} aria-hidden="true" />
  {exporting ? 'Exporting…' : 'Export All Data'}
</button>
</div>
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