import { useCallback, useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Flag,
  Layers,
  ListPlus,
  ListTree,
  Pencil,
  Plus,
  Target,
  Trash2,
  Download,
  FileSpreadsheet,
  FileText,
} from 'lucide-react'
import { formatDate } from '../../lib/format'
import { todayIso } from '../../lib/projectWorkflow'
import { ConfirmDialog, SectionHeader, WbButton } from './workbenchUi'
import MilestoneItemModal from './MilestoneItemModal'
// import { sampleSchedule } from './milestoneSample' // TEMPORARY, see milestoneSample.js
import {
  DATE_KEYS,
  canAdd,
  daysBetween,
  fromHundredths,
  milestoneRange,
  near,
  num,
  pct,
  rollUp,
  stageRange,
  statusOf,
} from './milestoneModel'
import {
  getProjectMilestones,
  createProjectMilestone,
  updateProjectMilestone,
  deleteProjectMilestone,
  createMilestoneStage,
  updateMilestoneStage,
  deleteMilestoneStage,
} from '../../api/projects'

// Milestones of a project in two levels, after the contract's Schedule-H
// ("Contract Price Weightages"):
//   Milestone (Item)            - weightage in % of the contract price
//     Stage for Payment (sub)   - its own % weightage, target and actual
//                                 start / end dates
// Users add, rename, re-weight and remove milestones and stages; the
// weightage rules live in milestoneModel.js. A stage carries a status, not a
// percentage: Completed (actual end), In progress (actual start, no actual
// end), Delayed (not finished and past its target end) or Not started.
// A milestone's progress is the weightage of its completed stages over the
// weightage of all its stages; the project's physical progress is the
// average of its milestones' progress (milestones can run in parallel).
//
// UI only for now: the schedule is kept in this browser (localStorage), not in the database.

// ── Status ────────────────────────────────────────────────────

const STATUS = {
  completed: { label: 'Completed', icon: CheckCircle2, cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  progress: { label: 'In progress', icon: Clock, cls: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300' },
  delayed: { label: 'Delayed', icon: AlertTriangle, cls: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300' },
  notStarted: { label: 'Not started', icon: Flag, cls: 'border-ink/15 bg-ink/5 text-ink-dim' },
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'delayed', label: 'Delayed', match: (s) => s === 'delayed' },
  { key: 'progress', label: 'In progress', match: (s) => s === 'progress' },
  { key: 'completed', label: 'Completed', match: (s) => s === 'completed' },
  { key: 'notStarted', label: 'Not started', match: (s) => s === 'notStarted' },
]

// ── Small pieces ──────────────────────────────────────────────

function StatusBadge({ status }) {
  const s = STATUS[status.key]
  const Icon = s.icon
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${s.cls}`}>
      <Icon size={11} aria-hidden="true" />
      {s.label}
      {status.delay > 0 && <span className="tnum">· {status.delay}d</span>}
    </span>
  )
}

function ProgressBar({ value, status, label }) {
  const v = Math.max(0, Math.min(100, num(value) ?? 0))
  const tone =
    status === 'delayed'
      ? 'bg-red-500'
      : v >= 100
        ? 'bg-emerald-600'
        : 'bg-seal'
  return (
    <div className="min-w-[110px]">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="tnum text-xs font-bold text-ink">{v.toFixed(v % 1 ? 1 : 0)}%</span>
        {label && <span className="tnum text-[10px] text-ink-faint">{label}</span>}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${tone} transition-all`} style={{ width: `${v}%` }} />
      </div>
    </div>
  )
}

function DateCell({ value, muted, compareTo, kind }) {
  if (!value) return <span className="text-ink-faint">-</span>
  // Actual date later than its target: show the slip
  const slip = compareTo ? daysBetween(compareTo, value) : 0
  return (
    <div className="whitespace-nowrap">
      <span className={muted ? 'italic text-ink-dim' : 'text-ink'}>{formatDate(value)}</span>
      {kind === 'actual' && slip > 0 && <span className="ml-1 text-[10px] font-semibold text-red-600">+{slip}d</span>}
    </div>
  )
}

const TONES = {
  add: 'text-sea hover:bg-sea/10',
  edit: 'text-amber-700 hover:bg-amber-500/10',
  remove: 'text-red-600 hover:bg-red-500/10',
}

// `title` explains why it is disabled, when it is
const IconBtn = ({ label, onClick, tone, disabled, title, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={title ?? label}
    className={`rounded p-1 ${TONES[tone]} disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent`}
  >
    {children}
  </button>
)

function Tile({ icon: Icon, label, value, sub, children, tone = 'text-seal' }) {
  return (
    <div className="rounded-xl border border-ink/10 bg-ivory p-3.5">
      <div className="flex items-center gap-2">
        <Icon size={14} className={tone} aria-hidden="true" />
        <p className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">{label}</p>
      </div>
      <p className="tnum mt-1 text-xl font-bold text-ink">{value}</p>
      {sub && <p className="text-[11px] text-ink-faint">{sub}</p>}
      {children}
    </div>
  )
}

// ── Delete confirmation ───────────────────────────────────────

// What goes with the delete: the item, its stages, the weightage it frees and
// any recorded progress that would be lost. item and stages carry their status.
function DeleteDialog({ kind, code, item, parent, stages = [], onConfirm, onClose }) {
  const isMilestone = kind === 'milestone'
  const withStages = isMilestone && stages.length > 0
  // Items with an actual start date: recorded work that the delete throws away
  const recorded = (withStages ? stages : [item]).filter((x) => x.actualStart).length
  const freedTo = isMilestone ? 'the project (out of 100%)' : `${parent.code} (out of its ${pct(parent.weightage)}%)`

  return (
    <ConfirmDialog
      title={isMilestone ? `Delete milestone ${code}?` : `Delete stage ${code}?`}
      subtitle={isMilestone ? 'Milestone' : `${parent.code}: ${parent.name}`}
      confirmLabel={withStages ? `Delete ${code} and ${stages.length} stage${stages.length > 1 ? 's' : ''}` : `Delete ${code}`}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <div className="flex gap-3 rounded-xl border border-red-500/20 bg-red-500/[0.04] p-3">
        <span className={`h-fit shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${isMilestone ? 'bg-seal text-cream' : 'bg-seal/10 text-seal'}`}>{code}</span>
        <p className="line-clamp-3 flex-1 text-xs leading-relaxed text-ink">{item.name}</p>
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">Weightage</p>
          <p className="tnum text-base font-bold text-seal">{pct(item.weightage)}%</p>
        </div>
      </div>

      {withStages && (
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-dim">
            Its {stages.length} stage{stages.length > 1 ? 's' : ''} for payment will be deleted too
          </p>
          <ul className="max-h-44 divide-y divide-ink/8 overflow-y-auto rounded-lg border border-ink/10">
            {stages.map((s, i) => (
              <li key={s.id} className="flex items-center gap-2 px-3 py-1.5 text-[11px]">
                <span className="w-10 shrink-0 font-mono font-semibold text-seal">{code}.{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-ink-dim" title={s.name}>{s.name}</span>
                <span className="tnum shrink-0 font-semibold text-ink">{pct(s.weightage)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {recorded > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {withStages
              ? `Work is already recorded on ${recorded} of these stages. Their actual dates will be lost.`
              : 'Work is already recorded on it. Its actual dates will be lost.'}
          </span>
        </p>
      )}

      <p className="text-[11px] text-ink-faint">
        This frees <b className="tnum text-ink">{pct(item.weightage)}%</b> weightage back to {freedTo}. This cannot be undone.
      </p>
    </ConfirmDialog>
  )
}

// ── Schedule (collapsible table) ──────────────────────────────

const th = 'border-l border-cream/15 px-3 py-2 font-semibold first:border-l-0'

// actions: { addStage(m, code), editMilestone(m, code), removeMilestone(m, code),
//            editStage(s, m, sCode, code), removeStage(s, m, sCode) }
function ScheduleView({ rows, expanded, toggle, disabled, actions, totals, emptyText }) {
  const [openText, setOpenText] = useState(() => new Set())
  const flip = (id) => setOpenText((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  return (
    <div className="overflow-x-auto rounded-xl border border-ink/10">
      <table className="w-full min-w-[1080px] text-xs">
        <thead className="text-[11px] uppercase tracking-wider text-cream" style={{ background: 'linear-gradient(90deg, var(--color-brown) 0%, var(--color-brown-deep) 100%)' }}>
          <tr>
            <th rowSpan={2} className={`${th} w-16 text-left`}>No.</th>
            <th rowSpan={2} className={`${th} text-left`}>Milestone / Stage for Payment</th>
            <th rowSpan={2} className={`${th} w-24 text-right`}>Weightage (%)</th>
            <th colSpan={2} className={`${th} text-center`}>Target</th>
            <th colSpan={2} className={`${th} text-center`}>Actual</th>
            <th rowSpan={2} className={`${th} w-36 text-left`}>Progress</th>
            <th rowSpan={2} className={`${th} w-32 text-left`}>Status</th>
            {!disabled && <th rowSpan={2} className={`${th} w-24 text-center`}>Actions</th>}
          </tr>
          <tr className="text-[10px]">
            {['Start', 'End', 'Start', 'End'].map((h, i) => (
              <th key={i} className={`${th} w-28 text-center`}>{h}</th>
            ))}
          </tr>
        </thead>

        {rows.length === 0 && (
          <tbody>
            <tr>
              <td colSpan={disabled ? 9 : 10} className="px-3 py-10 text-center text-ink-faint">{emptyText}</td>
            </tr>
          </tbody>
        )}

        {rows.map(({ m, code, stages, stageRoom }) => {
          const open = expanded.has(m.id)
          const hasStages = (m.stages ?? []).length > 0
          // const mismatch = hasStages && !near(m.stageWeight, num(m.weightage) ?? 0)
          const stageRemaining = Math.max(
            0,
            (num(m.weightage) ?? 0) - (num(m.stageWeight) ?? 0)
          )

          const mismatch = !near(
            m.stageWeight,
            num(m.weightage) ?? 0
          )
          return (
            <tbody key={m.id} className="border-t-2 border-ink/10 first-of-type:border-t-0">
              {/* Milestone row */}
              <tr className="bg-seal/[0.06] align-top">
                <td className="px-3 py-3">
                  <div className="flex items-center gap-1">
                    {hasStages ? (
                      <button
                        type="button"
                        onClick={() => toggle(m.id)}
                        aria-expanded={open}
                        aria-label={`${open ? 'Collapse' : 'Expand'} ${code}`}
                        className="rounded p-0.5 text-seal hover:bg-seal/10"
                      >
                        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      </button>
                    ) : (
                      <span className="w-5" />
                    )}
                    <span className="rounded-md bg-seal px-1.5 py-0.5 font-mono text-[10px] font-bold text-cream">{code}</span>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <button type="button" onClick={() => hasStages && toggle(m.id)} className="text-left text-[13px] font-bold leading-snug text-ink hover:text-seal">
                    {m.name}
                  </button>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-ink/5 px-2 py-0.5 font-semibold text-ink-dim">
                      <ListTree size={10} aria-hidden="true" />
                      {hasStages ? `${m.stages.length} stage${m.stages.length > 1 ? 's' : ''} for payment` : 'No stages'}
                    </span>
                    {mismatch ? (
  <div
    className="mt-1.5 inline-flex max-w-full items-center gap-1.5
      whitespace-nowrap rounded-md
      border border-amber-300/60 bg-amber-50
      px-2 py-1 text-amber-900
      dark:bg-amber-500/10 dark:text-amber-200"
    title={`${pct(m.stageWeight)}% allocated, ${pct(stageRemaining)}% remaining`}
  >
    <AlertTriangle
      size={11}
      className="shrink-0"
      aria-hidden="true"
    />

    <span className="text-[10px] font-bold">
      Stage Allocation Pending
    </span>

    <span className="text-[10px] text-amber-600/70">|</span>

    <span className="text-[10px] font-medium">
      {pct(m.stageWeight)}% allocated
    </span>

    <span className="rounded bg-amber-200/70 px-1.5 py-0.5
      text-[10px] font-bold text-amber-900
      dark:bg-amber-400/20 dark:text-amber-200">
      {pct(stageRemaining)}% left
    </span>
  </div>
) : (
  <div
    className="mt-1.5 inline-flex items-center gap-1
      whitespace-nowrap rounded-md
      border border-emerald-300/50 bg-emerald-50
      px-2 py-1 text-emerald-800
      dark:bg-emerald-500/10 dark:text-emerald-200"
  >
    <CheckCircle2 size={11} className="shrink-0" />
    <span className="text-[10px] font-semibold">
      Stage allocation complete
    </span>
  </div>
)}
                  </div>
                </td>
                <td className="px-3 py-3 text-right">
                  <span className="tnum text-sm font-bold text-seal">{pct(m.weightage)}</span>
                </td>
                  <td className="px-2 py-3 text-center">-</td>
                  <td className="px-2 py-3 text-center">-</td>
                  <td className="px-2 py-3 text-center">-</td>
                  <td className="px-2 py-3 text-center">-</td>
                  <td className="px-3 py-3">
                  <ProgressBar
                    value={m.progress}
                    status={m.status.key}
                    label={`${Number(m.completedWeightage ?? 0).toFixed(2)} / ${pct(m.totalStageWeight)}`}
                  />
                  {hasStages && <p className="tnum mt-1 text-[10px] text-ink-faint">{m.doneCount} of {m.stages.length} stages completed</p>}
                </td>
                <td className="px-3 py-3"><StatusBadge status={m.status} /></td>
                {!disabled && (
                  <td className="px-2 py-3">
                    <div className="flex justify-center gap-0.5">
                      <IconBtn
                        label={`Add stage to ${code}`}
                        tone="add"
                        onClick={() => actions.addStage(m, code)}
                      >
                        <ListPlus size={14} />
                      </IconBtn>
                      <IconBtn label={`Edit ${code}`} tone="edit" onClick={() => actions.editMilestone(m, code)}><Pencil size={13} /></IconBtn>
                      <IconBtn label={`Delete ${code}`} tone="remove" onClick={() => actions.removeMilestone(m, code)}><Trash2 size={13} /></IconBtn>
                    </div>
                  </td>
                )}
              </tr>

              {/* Stage rows */}
              {open &&
                stages.map(({ s, i }) => {
                  const sCode = `${code}.${i + 1}`
                  const full = openText.has(s.id)
                  return (
                    <tr key={s.id} className="bg-ivory align-top hover:bg-slate/40">
                      <td className="relative px-3 py-2.5">
                        <span className="absolute bottom-0 left-[22px] top-0 w-px bg-seal/25" aria-hidden="true" />
                        <span className="absolute left-[22px] top-[18px] h-px w-3 bg-seal/25" aria-hidden="true" />
                        <span className="relative ml-6 font-mono text-[10px] font-semibold text-seal">{sCode}</span>
                      </td>
                      <td className="px-3 py-2.5 pl-4">
                        <button
                          type="button"
                          onClick={() => flip(s.id)}
                          title={full ? 'Show less' : 'Show full text'}
                          className={`text-left leading-relaxed text-ink-dim hover:text-ink ${full ? '' : 'line-clamp-2'}`}
                        >
                          {s.name}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span className="tnum font-semibold text-ink">{pct(s.weightage)}</span>
                      </td>
                      <td className="px-2 py-2.5 text-center"><DateCell value={s.targetStart} /></td>
                      <td className="px-2 py-2.5 text-center"><DateCell value={s.targetEnd} /></td>
                      <td className="px-2 py-2.5 text-center"><DateCell value={s.actualStart} compareTo={s.targetStart} kind="actual" /></td>
                      <td className="px-2 py-2.5 text-center"><DateCell value={s.actualEnd} compareTo={s.targetEnd} kind="actual" /></td>
                      <td className="px-3 py-2.5 text-[11px] text-ink-faint">-</td>
                      <td className="px-3 py-2.5"><StatusBadge status={s.status} /></td>
                      {!disabled && (
                        <td className="px-2 py-2.5">
                          <div className="flex justify-center gap-0.5">
                            <IconBtn label={`Edit ${sCode}`} tone="edit" onClick={() => actions.editStage(s, m, sCode, code)}><Pencil size={13} /></IconBtn>
                            <IconBtn label={`Delete ${sCode}`} tone="remove" onClick={() => actions.removeStage(s, m, sCode)}><Trash2 size={13} /></IconBtn>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}
              {open && hasStages && stages.length === 0 && (
                <tr className="bg-ivory">
                  <td />
                  <td colSpan={disabled ? 8 : 9} className="px-4 py-2 text-[11px] italic text-ink-faint">No stages of this milestone match the filter.</td>
                </tr>
              )}
            </tbody>
          )
        })}

        <tfoot>
          <tr className="border-t-2 border-ink/15 bg-slate/60 font-bold">
            <td className="px-3 py-3" />
            <td className="px-3 py-3 text-right text-[11px] uppercase tracking-wider text-ink-dim">Total</td>
            <td className="px-3 py-3 text-right">
              <span className={`tnum text-sm ${near(totals.itemWeight, 100) ? 'text-ink' : 'text-amber-700'}`}>{pct(totals.itemWeight)}</span>
              <p className={`tnum text-[10px] font-semibold ${near(totals.stageWeight, 100) ? 'text-ink-faint' : 'text-amber-700'}`}>stages {pct(totals.stageWeight)}</p>
            </td>
            <td colSpan={4} />
            <td className="px-3 py-3"><ProgressBar value={totals.progress} label="average" /></td>
            <td colSpan={disabled ? 1 : 2} />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

// ── Empty schedule (a new project) ────────────────────────────
function EmptySchedule({ disabled, onAdd }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-ink/20 bg-ivory px-6 py-12 text-center">
      <div className="rounded-full bg-seal/10 p-3 text-seal">
        <ListTree size={22} strokeWidth={1.8} aria-hidden="true" />
      </div>

      <p className="mt-3 text-sm font-bold text-ink">No milestones yet</p>

      {disabled ? (
        <p className="mt-1 max-w-md text-xs text-ink-faint">
          No milestones have been added for this project.
        </p>
      ) : (
        <>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-faint">
            Add your own milestones and stages for payment.
          </p>

          <div className="mt-4">
            <WbButton onClick={onAdd}>
              <Plus size={13} aria-hidden="true" />
              Add first milestone
            </WbButton>
          </div>
        </>
      )}
    </div>
  )
}

// ── Panel ─────────────────────────────────────────────────────

const namesExcept = (list, id) => list.filter((x) => x.id !== id).map((x) => x.name)


const mapMilestonesFromApi = (rows = []) =>
  rows.map((milestone) => ({
    id: milestone.id,
    name: milestone.milestoneName,
    weightage: Number(milestone.weightage || 0),
    stages: (milestone.stages || []).map((stage) => ({
      id: stage.id,
      name: stage.milestoneSubStageName,
      weightage: Number(stage.weightage || 0),
      targetStart: stage.targetStart || '',
      targetEnd: stage.targetEnd || '',
      actualStart: stage.actualStart || '',
      actualEnd: stage.actualEnd || '',
    })),
  }))


const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch])

function getMilestoneExportRows(milestones) {
  const result = []

  milestones.forEach((m, mi) => {
    const code = `M${mi + 1}`

    result.push({
      'S.No': code,
      'Milestone / Stage for Payment': m.name,
      'Weightage (%)': pct(m.weightage),
      'Target Start': '-',
      'Target End': '-',
      'Actual Start': '-',
      'Actual End': '-',
      'Progress (%)': `${Number(m.progress ?? 0).toFixed(2)}%`,
      'Status': STATUS[m.status.key]?.label ?? '-',
    })

    m.stages.forEach((s, si) => {
      result.push({
        'S.No': `${code}.${si + 1}`,
        'Milestone / Stage for Payment': `   ${s.name}`,
        'Weightage (%)': pct(s.weightage),
        'Target Start': s.targetStart ? formatDate(s.targetStart) : '-',
        'Target End': s.targetEnd ? formatDate(s.targetEnd) : '-',
        'Actual Start': s.actualStart ? formatDate(s.actualStart) : '-',
        'Actual End': s.actualEnd ? formatDate(s.actualEnd) : '-',
        'Progress (%)': '-',
        'Status': STATUS[s.status.key]?.label ?? '-',
      })
    })
  })

  return result
}

export default function MilestonesPanel({ project, disabled }) {
  const projectId = project?.id

  // Database data
  const [milestones, setMilestones] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [apiError, setApiError] = useState('')

  const [expanded, setExpanded] = useState(new Set())
  const [filter, setFilter] = useState('all')
  const [modal, setModal] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const today = todayIso()

  // ── Load milestones from SQL Server ──────────────────────

  const loadMilestonesFromDatabase = useCallback(async () => {
    if (!projectId) {
      setMilestones([])
      setLoading(false)
      return false
    }

    try {
      setLoading(true)
      setApiError('')

      const response = await getProjectMilestones(projectId)

      const rows =
        response?.data?.milestones ??
        response?.milestones ??
        []

      const mapped = mapMilestonesFromApi(rows)

      setMilestones(mapped)

      // Expand all milestones when loading the project
      setExpanded(new Set(mapped.map((m) => m.id)))

      return true
    } catch (error) {
      console.error('Load milestones error:', error)

      setApiError(
        error?.response?.data?.message ||
        'Unable to load milestones from database.'
      )

      setMilestones([])
      return false
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => {
    loadMilestonesFromDatabase()
  }, [loadMilestonesFromDatabase])

  // ── Add milestone ────────────────────────────────────────

  const handleAddMilestone = async (values) => {
    try {
      setSaving(true)
      setApiError('')

      await createProjectMilestone(projectId, {
        milestoneName: values.name,
        weightage: values.weightage,
      })

      await loadMilestonesFromDatabase()
      return true
    } catch (error) {
      console.error('Add milestone error:', error)

      setApiError(
        error?.response?.data?.message ||
        'Unable to add milestone.'
      )

      return false
    } finally {
      setSaving(false)
    }
  }

  // ── Update milestone ─────────────────────────────────────

  const handleUpdateMilestone = async (milestoneId, values) => {
    try {
      setSaving(true)
      setApiError('')

      await updateProjectMilestone(projectId, milestoneId, {
        milestoneName: values.name,
        weightage: values.weightage,
      })

      await loadMilestonesFromDatabase()
      return true
    } catch (error) {
      console.error('Update milestone error:', error)

      setApiError(
        error?.response?.data?.message ||
        'Unable to update milestone.'
      )

      return false
    } finally {
      setSaving(false)
    }
  }

  // ── Delete milestone ─────────────────────────────────────

  const handleDeleteMilestone = async (milestoneId) => {
    try {
      setSaving(true)
      setApiError('')

      await deleteProjectMilestone(projectId, milestoneId)

      await loadMilestonesFromDatabase()
      return true
    } catch (error) {
      console.error('Delete milestone error:', error)

      setApiError(
        error?.response?.data?.message ||
        'Unable to delete milestone.'
      )

      return false
    } finally {
      setSaving(false)
    }
  }

  // ── Add stage ────────────────────────────────────────────

  const handleAddStage = async (milestoneId, values) => {
    try {
      setSaving(true)
      setApiError('')

      await createMilestoneStage(projectId, milestoneId, {
        milestoneSubStageName: values.name,
        weightage: values.weightage,
        targetStart: values.targetStart || null,
        targetEnd: values.targetEnd || null,
        actualStart: values.actualStart || null,
        actualEnd: values.actualEnd || null,
      })

      await loadMilestonesFromDatabase()
      return true
    } catch (error) {
      console.error('Add stage error:', error)

      setApiError(
        error?.response?.data?.message ||
        'Unable to add stage.'
      )

      return false
    } finally {
      setSaving(false)
    }
  }

  // ── Update stage ─────────────────────────────────────────

  const handleUpdateStage = async (milestoneId, stageId, values) => {
    try {
      setSaving(true)
      setApiError('')

      await updateMilestoneStage(projectId, milestoneId, stageId, {
        milestoneSubStageName: values.name,
        weightage: values.weightage,
        targetStart: values.targetStart || null,
        targetEnd: values.targetEnd || null,
        actualStart: values.actualStart || null,
        actualEnd: values.actualEnd || null,
      })

      await loadMilestonesFromDatabase()
      return true
    } catch (error) {
      console.error('Update stage error:', error)

      setApiError(
        error?.response?.data?.message ||
        'Unable to update stage.'
      )

      return false
    } finally {
      setSaving(false)
    }
  }

  // ── Delete stage ─────────────────────────────────────────

  const handleDeleteStage = async (milestoneId, stageId) => {
    try {
      setSaving(true)
      setApiError('')

      await deleteMilestoneStage(projectId, milestoneId, stageId)

      await loadMilestonesFromDatabase()
      return true
    } catch (error) {
      console.error('Delete stage error:', error)

      setApiError(
        error?.response?.data?.message ||
        'Unable to delete stage.'
      )

      return false
    } finally {
      setSaving(false)
    }
  }

  // ── Existing calculations ───────────────────────────────

  const rolled = useMemo(
    () =>
      milestones.map((m) => {
        const stages = m.stages.map((s) => ({
          ...s,
          status: statusOf(s, today),
        }))

        return {
          ...rollUp({ ...m, stages }, today),
          stages,
        }
      }),
    [milestones, today]
  )

  const totals = useMemo(() => {
    const stages = rolled.flatMap((m) =>
      m.stages.length ? m.stages : [m]
    )

    const itemWeight = rolled.reduce(
      (s, m) => s + (num(m.weightage) ?? 0),
      0
    )

    const stageWeight = stages.reduce(
      (s, x) => s + (num(x.weightage) ?? 0),
      0
    )

    const count = (fn) =>
      stages.filter((x) => fn(x.status.key)).length

    const progress = rolled.length
      ? rolled.reduce((s, m) => s + m.progress, 0) / rolled.length
      : 0

    return {
      itemWeight,
      stageWeight,
      progress,
      started: rolled.filter(
        (m) => m.status.key !== 'notStarted'
      ).length,
      milestonesDone: rolled.filter(
        (m) => m.status.key === 'completed'
      ).length,
      stageCount: rolled.reduce(
        (s, m) => s + m.stages.length,
        0
      ),
      completed: count(FILTERS[3].match),
      inProgress: count(FILTERS[2].match),
      delayed: count(FILTERS[1].match),
      notStarted: count(FILTERS[4].match),
      units: stages.length,
    }
  }, [rolled])

  // ── Filtered rows ────────────────────────────────────────

  const rows = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)

    return rolled
      .map((m, mi) => ({
        m,
        code: `M${mi + 1}`,
        stageRoom: canAdd(stageRange(m)),
        stages: m.stages
          .map((s, i) => ({ s, i }))
          .filter(({ s }) => !f.match || f.match(s.status.key)),
      }))
      .filter(
        ({ m, stages }) =>
          !f.match ||
          stages.length > 0 ||
          (!m.stages.length && f.match(m.status.key))
      )
  }, [rolled, filter])

  const newMilestoneRange = milestoneRange(milestones)
  const milestoneRoom = canAdd(newMilestoneRange)

  const toggle = (id) =>
    setExpanded((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })

  const expand = (id) =>
    setExpanded((s) => new Set(s).add(id))

  const allOpen = rolled.every(
    (m) => !m.stages.length || expanded.has(m.id)
  )

  const close = () => setModal(null)

  const find = (id) => milestones.find((m) => m.id === id)

  const namesExcept = (list, id) =>
    list.filter((x) => x.id !== id).map((x) => x.name)

  // ── Add milestone modal ──────────────────────────────────

  const addMilestone = () => {
    if (disabled || saving) return

    setModal({
      kind: 'milestone',
      code: `M${milestones.length + 1}`,
      range: newMilestoneRange,
      siblingNames: milestones.map((m) => m.name),
      withDates: false,

      onSave: async (values) => {
        const success = await handleAddMilestone(values)

        if (success) {
          close()
        }
      },
    })
  }

  // ── Table actions ───────────────────────────────────────

  const actions = {
    addStage: (row, code) => {
      if (disabled || saving) return

      const m = find(row.id)
      if (!m) return

      const first = m.stages.length === 0
      const ownDates = first && DATE_KEYS.some((k) => m[k])

      setModal({
        kind: 'stage',
        code: `${code}.${m.stages.length + 1}`,
        parent: { code, name: m.name },
        range: stageRange(m),
        siblingNames: m.stages.map((s) => s.name),
        withDates: true,

        initial: ownDates
          ? Object.fromEntries(
              DATE_KEYS.map((k) => [k, m[k]])
            )
          : undefined,

        notice: first
          ? `Once ${code} has stages, its dates and status come from them${
              ownDates
                ? `; ${code}'s own dates are filled in below`
                : ''
            }.`
          : undefined,

        onSave: async (values) => {
          const success = await handleAddStage(m.id, values)

          if (success) {
            expand(m.id)
            close()
          }
        },
      })
    },

    editMilestone: (row, code) => {
      if (disabled || saving) return

      const m = find(row.id)
      if (!m) return

      setModal({
        kind: 'milestone',
        code,
        item: m,
        range: milestoneRange(milestones, m),
        siblingNames: namesExcept(milestones, m.id),
        withDates: false,

        onSave: async (values) => {
          const success = await handleUpdateMilestone(m.id, values)

          if (success) {
            close()
          }
        },
      })
    },

    removeMilestone: (row, code) => {
      if (disabled || saving) return

      setDeleting({
        kind: 'milestone',
        code,
        item: row,
        stages: row.stages,

        onConfirm: async () => {
          const success = await handleDeleteMilestone(row.id)

          if (success) {
            setDeleting(null)
          }
        },
      })
    },

    editStage: (stage, row, sCode, code) => {
      if (disabled || saving) return

      const m = find(row.id)
      if (!m) return

      const s = m.stages.find((x) => x.id === stage.id)
      if (!s) return

      setModal({
        kind: 'stage',
        code: sCode,
        item: s,
        parent: { code, name: m.name },
        range: stageRange(m, s),
        siblingNames: namesExcept(m.stages, s.id),
        withDates: true,

        onSave: async (values) => {
          const success = await handleUpdateStage(
            m.id,
            s.id,
            values
          )

          if (success) {
            close()
          }
        },
      })
    },

    removeStage: (stage, row, sCode) => {
      if (disabled || saving) return

      setDeleting({
        kind: 'stage',
        code: sCode,
        item: stage,
        parent: {
          code: sCode.split('.')[0],
          name: row.name,
          weightage: row.weightage,
        },

        onConfirm: async () => {
          const success = await handleDeleteStage(
            row.id,
            stage.id
          )

          if (success) {
            setDeleting(null)
          }
        },
      })
    },
  }

  const filterCount = {
    all: totals.units,
    delayed: totals.delayed,
    progress: totals.inProgress,
    completed: totals.completed,
    notStarted: totals.notStarted,
  }

  const [exportOpen, setExportOpen] = useState(false)

  const exportTitle = `Milestone_Delay_${project?.projectCode || projectId}`

  const handleExportExcel = () => {
    const exportRows = getMilestoneExportRows(rolled)

    const worksheet = XLSX.utils.json_to_sheet(exportRows)
    const workbook = XLSX.utils.book_new()

    XLSX.utils.book_append_sheet(workbook, worksheet, 'Milestones')

    worksheet['!cols'] = [
      { wch: 12 },
      { wch: 55 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 18 },
    ]

    XLSX.writeFile(workbook, `${exportTitle}.xlsx`)

    setExportOpen(false)
  }

  const handleExportPDF = () => {
    const exportRows = getMilestoneExportRows(rolled)

    const headers = Object.keys(exportRows[0] ?? {
      'S.No': '',
      'Milestone / Stage for Payment': '',
      'Weightage (%)': '',
      'Target Start': '',
      'Target End': '',
      'Actual Start': '',
      'Actual End': '',
      'Progress (%)': '',
      'Status': '',
    })

    const tableHead = headers
      .map((header) => `<th>${escapeHtml(header)}</th>`)
      .join('')

    const tableBody = exportRows
      .map((row) => `
        <tr>
          ${headers.map((header) =>
            `<td>${escapeHtml(row[header])}</td>`
          ).join('')}
        </tr>
      `)
      .join('')

    const printWindow = window.open('', '_blank', 'width=1100,height=750')

    if (!printWindow) {
      setApiError('Please allow pop-ups to export PDF.')
      return
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(exportTitle)}</title>
          <style>
            @page {
              size: A4 landscape;
              margin: 12mm;
            }

            body {
              font-family: Arial, sans-serif;
              font-size: 10px;
              color: #222;
            }

            h2 {
              color: #083B5C;
              margin-bottom: 15px;
            }

            table {
              width: 100%;
              border-collapse: collapse;
            }

            th {
              background: #083B5C;
              color: white;
              padding: 8px 5px;
              text-align: left;
            }

            td {
              padding: 7px 5px;
              border: 1px solid #ddd;
              vertical-align: top;
            }

            tr:nth-child(even) {
              background: #f1f5f9;
            }

            thead {
              display: table-header-group;
            }

            tr {
              page-break-inside: avoid;
            }
          </style>
        </head>

        <body>
          <h2>Milestone & Delay Report</h2>

          <p>
            Project: ${escapeHtml(project?.name || '-')}
          </p>

          <table>
            <thead>
              <tr>${tableHead}</tr>
            </thead>

            <tbody>
              ${tableBody}
            </tbody>
          </table>
        </body>
      </html>
    `)

    printWindow.document.close()
    printWindow.focus()

    printWindow.onload = () => {
      printWindow.print()
    }

    setExportOpen(false)
  }

  const unallocated = Math.max(
    0,
    fromHundredths(newMilestoneRange.max)
  )

  const mainAllocationRemaining = Math.max(
    0,
    100 - (num(totals.itemWeight) ?? 0)
  )

  // ── Render ───────────────────────────────────────────────

  return (
    <div className="space-y-4">
      <SectionHeader
        icon={Target}
        title="Milestone & Delay"
        subtitle="Milestones (items) with their stages for payment, as in the contract price weightage schedule"
      />

      {apiError && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs text-red-700">
          {apiError}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-ink/10 bg-ivory px-6 py-12 text-center text-sm text-ink-faint">
          Loading milestones...
        </div>
      ) : milestones.length === 0 ? (
        <EmptySchedule
          disabled={disabled}
          onAdd={addMilestone}
        />
      ) : (
        <>
          {/* Summary */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile
              icon={Target}
              label="Average physical progress"
              value={`${totals.progress.toFixed(2)}%`}
              sub={`Average of ${rolled.length} milestones · ${totals.started} started, ${totals.milestonesDone} completed`}
            >
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10">
                <div
                  className="h-full rounded-full bg-seal"
                  style={{
                    width: `${Math.min(100, totals.progress)}%`,
                  }}
                />
              </div>
            </Tile>

            <Tile
              icon={Layers}
              label="Weightage allocated"
              value={`${pct(totals.stageWeight)}%`}
              sub={`Items ${pct(totals.itemWeight)}% · stages ${pct(totals.stageWeight)}%${
                unallocated > 0
                  ? ` · ${pct(unallocated)}% unallocated`
                  : ''
              }`}
              tone={
                near(totals.stageWeight, 100) &&
                near(totals.itemWeight, 100)
                  ? 'text-seal'
                  : 'text-amber-600'
              }
            />

            <Tile
              icon={ListTree}
              label="Milestones"
              value={rolled.length}
              sub={`${totals.stageCount} stages for payment`}
            />

            <Tile
              icon={AlertTriangle}
              label="Delayed"
              value={totals.delayed}
              sub={`${totals.completed} completed · ${totals.inProgress} in progress`}
              tone={totals.delayed ? 'text-red-600' : 'text-seal'}
            />
          </div>

          {/* Main milestone allocation note */}
          {/* {mainAllocationRemaining > 0.009 ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-300/60 bg-amber-50 px-3.5 py-3 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle
                size={15}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />

              <div className="min-w-0">
                <p className="text-xs font-bold">
                  Allocation Pending
                </p>

                <p className="mt-0.5 text-xs leading-relaxed">
                  Only {pct(totals.itemWeight)}% of the total milestone
                  allocation has been assigned.{' '}
                  <strong>{pct(mainAllocationRemaining)}%</strong> is yet
                  to be allocated.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-300/50 bg-emerald-50 px-3.5 py-3 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold">Allocation Complete</p>
                <p className="mt-0.5 text-xs">
                  All milestone weightage has been fully allocated.
                </p>
              </div>
            </div>
          )} */}
          {/* Main milestone allocation note */}
          {mainAllocationRemaining > 0.009 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">

              <div className="flex min-w-0 items-center gap-2">
                <AlertTriangle
                  size={14}
                  className="shrink-0"
                  aria-hidden="true"
                />

                <div className="min-w-0">
                  <p className="text-[11px] font-bold">
                    Milestone Allocation Pending
                  </p>

                  <p className="text-[10px] leading-relaxed">
                    Only {pct(totals.itemWeight)}% of the total milestone
                    allocation has been assigned.{' '}
                    <strong>{pct(mainAllocationRemaining)}%</strong> is yet to be allocated.
                  </p>
                </div>
              </div>

              <span className="shrink-0 rounded-full bg-amber-200/80 px-2.5 py-1 text-[10px] font-bold text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
                {pct(mainAllocationRemaining)}% remaining
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300/50 bg-emerald-50 px-3 py-2 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">

              <div className="flex items-center gap-2">
                <CheckCircle2 size={14} className="shrink-0" />
                <p className="text-[11px] font-bold">
                  Milestone Allocation Complete
                </p>
              </div>

              <span className="rounded-full bg-emerald-200/70 px-2.5 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200">
                100% allocated
              </span>
            </div>
          )} 

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label="Filter stages by status"
            >
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilter(f.key)}
                  aria-pressed={filter === f.key}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                    filter === f.key
                      ? 'border-seal bg-seal text-cream'
                      : 'border-ink/15 bg-ivory text-ink-dim hover:border-seal/40 hover:text-ink'
                  }`}
                >
                  {f.label}
                  <span
                    className={`tnum rounded-full px-1.5 text-[10px] ${
                      filter === f.key
                        ? 'bg-cream/20'
                        : 'bg-ink/5'
                    }`}
                  >
                    {filterCount[f.key]}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Export dropdown */}
<div className="relative">
  <button
    type="button"
    onClick={() => setExportOpen((value) => !value)}
    className="flex h-8 items-center gap-1.5 rounded border border-transparent px-3 text-xs font-semibold text-cream transition-opacity hover:opacity-90"
    style={{
      background:
        'linear-gradient(90deg, var(--color-brown) 0%, var(--color-brown-deep) 100%)',
    }}
  >
    <Download size={13} strokeWidth={1.8} />
    Export
    <ChevronDown size={11} strokeWidth={1.8} />
  </button>

  {exportOpen && (
    <div className="absolute right-0 top-full z-30 mt-1 min-w-[160px] rounded-md border border-ink/10 bg-ivory py-1 shadow-lg">

      <button
        type="button"
        onClick={handleExportExcel}
        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-xs text-ink-dim hover:bg-slate/50 hover:text-ink"
      >
        <FileSpreadsheet size={14} className="text-emerald-600" />
        Export Excel
      </button>

      <button
        type="button"
        onClick={handleExportPDF}
        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-xs text-ink-dim hover:bg-slate/50 hover:text-ink"
      >
        <FileText size={14} className="text-red-600" />
        Export PDF
      </button>

    </div>
  )}
</div>
              <WbButton
                variant="secondary"
                size="sm"
                onClick={() =>
                  setExpanded(
                    allOpen
                      ? new Set()
                      : new Set(rolled.map((m) => m.id))
                  )
                }
              >
                {allOpen ? (
                  <ChevronsDownUp size={12} aria-hidden="true" />
                ) : (
                  <ChevronsUpDown size={12} aria-hidden="true" />
                )}
                {allOpen ? 'Collapse all' : 'Expand all'}
              </WbButton>

              {!disabled && (
                <WbButton
                  size="sm"
                  onClick={addMilestone}
                  disabled={saving || !milestoneRoom}
                >
                  <Plus size={12} aria-hidden="true" />
                  {saving ? 'Saving...' : 'Add milestone'}
                </WbButton>
              )}
            </div>
          </div>

          <ScheduleView
            rows={rows}
            expanded={expanded}
            toggle={toggle}
            disabled={disabled}
            actions={actions}
            totals={totals}
            emptyText="No milestones match."
          />
        </>
      )}

      {modal && (
        <MilestoneItemModal
          {...modal}
          onClose={close}
        />
      )}

      {deleting && (
        <DeleteDialog
          {...deleting}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  )
}

