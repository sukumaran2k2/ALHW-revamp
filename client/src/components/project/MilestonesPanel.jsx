import { useEffect, useMemo, useReducer, useState } from 'react'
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
} from 'lucide-react'
import { formatDate } from '../../lib/format'
import { todayIso } from '../../lib/projectWorkflow'
import { SectionHeader, WbButton } from './workbenchUi'
import MilestoneItemModal from './MilestoneItemModal'
import {
  DATE_KEYS,
  canAdd,
  daysBetween,
  fromHundredths,
  loadSchedule,
  milestoneRange,
  near,
  num,
  pct,
  rollUp,
  saveSchedule,
  scheduleReducer,
  stageRange,
  statusOf,
} from './milestoneModel'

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
          const mismatch = hasStages && !near(m.stageWeight, num(m.weightage) ?? 0)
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
                    {mismatch && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-800 dark:text-amber-300" title="The stages' weightages do not add up to the milestone's weightage">
                        <AlertTriangle size={10} aria-hidden="true" />
                        Stages total {pct(m.stageWeight)}% of {pct(m.weightage)}%
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-3 text-right">
                  <span className="tnum text-sm font-bold text-seal">{pct(m.weightage)}</span>
                </td>
                <td className="px-2 py-3 text-center"><DateCell value={m.targetStart} muted={hasStages} /></td>
                <td className="px-2 py-3 text-center"><DateCell value={m.targetEnd} muted={hasStages} /></td>
                <td className="px-2 py-3 text-center"><DateCell value={m.actualStart} muted={hasStages} compareTo={m.targetStart} kind="actual" /></td>
                <td className="px-2 py-3 text-center"><DateCell value={m.actualEnd} muted={hasStages} compareTo={m.targetEnd} kind="actual" /></td>
                <td className="px-3 py-3">
                  <ProgressBar value={m.progress} status={m.status.key} label={`${m.earned.toFixed(2)} / ${pct(m.stageWeight)}`} />
                  {hasStages && <p className="tnum mt-1 text-[10px] text-ink-faint">{m.doneCount} of {m.stages.length} stages completed</p>}
                </td>
                <td className="px-3 py-3"><StatusBadge status={m.status} /></td>
                {!disabled && (
                  <td className="px-2 py-3">
                    <div className="flex justify-center gap-0.5">
                      <IconBtn
                        label={`Add stage to ${code}`}
                        tone="add"
                        disabled={!stageRoom}
                        title={stageRoom ? undefined : `All of ${code}'s ${pct(m.weightage)}% is given to its stages`}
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

// ── Panel ─────────────────────────────────────────────────────

const namesExcept = (list, id) => list.filter((x) => x.id !== id).map((x) => x.name)

export default function MilestonesPanel({ project, disabled }) {
  const projectId = project?.id
  const [milestones, dispatch] = useReducer(scheduleReducer, projectId, loadSchedule)
  const [expanded, setExpanded] = useState(() => new Set(milestones.map((m) => m.id)))
  const [filter, setFilter] = useState('all')
  const [modal, setModal] = useState(null) // props for MilestoneItemModal, plus onSave
  const today = todayIso()

  useEffect(() => {
    saveSchedule(projectId, milestones)
  }, [projectId, milestones])

  const rolled = useMemo(
    () =>
      milestones.map((m) => {
        const stages = m.stages.map((s) => ({ ...s, status: statusOf(s, today) }))
        return { ...rollUp({ ...m, stages }, today), stages }
      }),
    [milestones, today]
  )

  const totals = useMemo(() => {
    const stages = rolled.flatMap((m) => (m.stages.length ? m.stages : [m]))
    const itemWeight = rolled.reduce((s, m) => s + (num(m.weightage) ?? 0), 0)
    const stageWeight = stages.reduce((s, x) => s + (num(x.weightage) ?? 0), 0)
    const count = (fn) => stages.filter((x) => fn(x.status.key)).length
    // Physical progress: the average of the milestones' progress
    const progress = rolled.length ? rolled.reduce((s, m) => s + m.progress, 0) / rolled.length : 0
    return {
      itemWeight,
      stageWeight,
      progress,
      started: rolled.filter((m) => m.status.key !== 'notStarted').length,
      milestonesDone: rolled.filter((m) => m.status.key === 'completed').length,
      stageCount: rolled.reduce((s, m) => s + m.stages.length, 0),
      completed: count(FILTERS[3].match),
      inProgress: count(FILTERS[2].match),
      delayed: count(FILTERS[1].match),
      notStarted: count(FILTERS[4].match),
      units: stages.length,
    }
  }, [rolled])

  // Rows to show: the filter picks stages; a milestone shows if it or a stage matches
  const rows = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)
    return rolled
      .map((m, mi) => ({
        m,
        code: `M${mi + 1}`,
        stageRoom: canAdd(stageRange(m)),
        stages: m.stages.map((s, i) => ({ s, i })).filter(({ s }) => !f.match || f.match(s.status.key)),
      }))
      .filter(({ m, stages }) => !f.match || stages.length > 0 || (!m.stages.length && f.match(m.status.key)))
  }, [rolled, filter])

  const newMilestoneRange = milestoneRange(milestones)
  const milestoneRoom = canAdd(newMilestoneRange)

  const toggle = (id) => setExpanded((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const expand = (id) => setExpanded((s) => new Set(s).add(id))
  const allOpen = rolled.every((m) => !m.stages.length || expanded.has(m.id))
  const close = () => setModal(null)
  const find = (id) => milestones.find((m) => m.id === id)

  const addMilestone = () =>
    setModal({
      kind: 'milestone',
      code: `M${milestones.length + 1}`,
      range: newMilestoneRange,
      siblingNames: milestones.map((m) => m.name),
      withDates: true,
      onSave: (values) => {
        dispatch({ type: 'addMilestone', values })
        close()
      },
    })

  const actions = {
    addStage: (row, code) => {
      const m = find(row.id)
      const first = m.stages.length === 0
      const ownDates = first && DATE_KEYS.some((k) => m[k])
      setModal({
        kind: 'stage',
        code: `${code}.${m.stages.length + 1}`,
        parent: { code, name: m.name },
        range: stageRange(m),
        siblingNames: m.stages.map((s) => s.name),
        withDates: true,
        // The first stage takes over the milestone's own dates
        initial: ownDates ? Object.fromEntries(DATE_KEYS.map((k) => [k, m[k]])) : undefined,
        notice: first
          ? `Once ${code} has stages, its dates and status come from them${ownDates ? `; ${code}'s own dates are filled in below` : ''}.`
          : undefined,
        onSave: (values) => {
          dispatch({ type: 'addStage', milestoneId: m.id, values })
          expand(m.id)
          close()
        },
      })
    },
    editMilestone: (row, code) => {
      const m = find(row.id)
      setModal({
        kind: 'milestone',
        code,
        item: m,
        range: milestoneRange(milestones, m),
        siblingNames: namesExcept(milestones, m.id),
        withDates: m.stages.length === 0,
        onSave: (values) => {
          dispatch({ type: 'updateMilestone', id: m.id, values })
          close()
        },
      })
    },
    removeMilestone: (row, code) => {
      const n = row.stages.length
      const what = n ? `${code} and its ${n} stage${n > 1 ? 's' : ''} for payment` : code
      if (!window.confirm(`Delete ${what}? This cannot be undone.`)) return
      dispatch({ type: 'removeMilestone', id: row.id })
    },
    editStage: (stage, row, sCode, code) => {
      const m = find(row.id)
      const s = m.stages.find((x) => x.id === stage.id)
      setModal({
        kind: 'stage',
        code: sCode,
        item: s,
        parent: { code, name: m.name },
        range: stageRange(m, s),
        siblingNames: namesExcept(m.stages, s.id),
        withDates: true,
        onSave: (values) => {
          dispatch({ type: 'updateStage', milestoneId: m.id, id: s.id, values })
          close()
        },
      })
    },
    removeStage: (stage, row, sCode) => {
      if (!window.confirm(`Delete stage ${sCode}? This cannot be undone.`)) return
      dispatch({ type: 'removeStage', milestoneId: row.id, id: stage.id })
    },
  }

  const filterCount = { all: totals.units, delayed: totals.delayed, progress: totals.inProgress, completed: totals.completed, notStarted: totals.notStarted }
  const unallocated = Math.max(0, fromHundredths(newMilestoneRange.max))

  return (
    <div className="space-y-4">
      <SectionHeader
        icon={Target}
        title="Milestone & Delay"
        subtitle="Milestones (items) with their stages for payment, as in the contract price weightage schedule"
      />

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile icon={Target} label="Average physical progress" value={`${totals.progress.toFixed(2)}%`} sub={`Average of ${rolled.length} milestones · ${totals.started} started, ${totals.milestonesDone} completed`}>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10">
            <div className="h-full rounded-full bg-seal" style={{ width: `${Math.min(100, totals.progress)}%` }} />
          </div>
        </Tile>
        <Tile
          icon={Layers}
          label="Weightage allocated"
          value={`${pct(totals.stageWeight)}%`}
          sub={`Items ${pct(totals.itemWeight)}% · stages ${pct(totals.stageWeight)}%${unallocated > 0 ? ` · ${pct(unallocated)}% unallocated` : ''}`}
          tone={near(totals.stageWeight, 100) && near(totals.itemWeight, 100) ? 'text-seal' : 'text-amber-600'}
        />
        <Tile icon={ListTree} label="Milestones" value={rolled.length} sub={`${totals.stageCount} stages for payment`} />
        <Tile icon={AlertTriangle} label="Delayed" value={totals.delayed} sub={`${totals.completed} completed · ${totals.inProgress} in progress`} tone={totals.delayed ? 'text-red-600' : 'text-seal'} />
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter stages by status">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                filter === f.key ? 'border-seal bg-seal text-cream' : 'border-ink/15 bg-ivory text-ink-dim hover:border-seal/40 hover:text-ink'
              }`}
            >
              {f.label}
              <span className={`tnum rounded-full px-1.5 text-[10px] ${filter === f.key ? 'bg-cream/20' : 'bg-ink/5'}`}>{filterCount[f.key]}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WbButton variant="secondary" size="sm" onClick={() => setExpanded(allOpen ? new Set() : new Set(rolled.map((m) => m.id)))}>
            {allOpen ? <ChevronsDownUp size={12} aria-hidden="true" /> : <ChevronsUpDown size={12} aria-hidden="true" />}
            {allOpen ? 'Collapse all' : 'Expand all'}
          </WbButton>
          {!disabled && (
            <WbButton
              size="sm"
              onClick={addMilestone}
              disabled={!milestoneRoom}
              title={milestoneRoom ? undefined : 'All 100% is given to milestones. Lower a milestone\'s weightage to add another.'}
              className="disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus size={12} aria-hidden="true" /> Add milestone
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
        emptyText={milestones.length ? 'No milestones match.' : 'No milestones yet. Use Add milestone to start the schedule.'}
      />

      {modal && <MilestoneItemModal {...modal} onClose={close} />}
    </div>
  )
}
