import { useEffect, useMemo, useState } from 'react'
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
  ListTree,
  Pencil,
  Target,
} from 'lucide-react'
import { formatDate } from '../../lib/format'
import { todayIso } from '../../lib/projectWorkflow'
import { Modal, SectionHeader, WbButton, WbField, wbInput } from './workbenchUi'
import { MILESTONE_SCHEDULE, SAMPLE_ENTRIES } from './milestoneSample'

// Milestones of a project in two levels, after the contract's Schedule-H
// ("Contract Price Weightages"):
//   Milestone (Item)            - weightage in % of the contract price
//     Stage for Payment (sub)   - its own % weightage, target and actual
//                                 start / end dates
// The schedule (names and weightages) is fixed, the same for every project;
// users enter only each stage's dates. A stage carries a status, not a
// percentage: Completed (actual end), In progress (actual start, no actual
// end), Delayed (not finished and past its target end) or Not started.
// A milestone's progress is the weightage of its completed stages over the
// weightage of all its stages; the project's physical progress is the
// average of its milestones' progress (milestones can run in parallel).
//
// UI only for now: entries kept in this browser (localStorage), not in the database.

const storageKey = (projectId) => `alhw:milestone-dates:${projectId ?? 'new'}`
const BLANK = { targetStart: '', targetEnd: '', actualStart: '', actualEnd: '' }

const num = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const pct = (v) => (v === null || v === undefined ? '-' : `${Number(v).toFixed(2)}`)
const DAY = 86400000
const toTime = (iso) => new Date(`${iso}T00:00:00`).getTime()
const daysBetween = (a, b) => Math.round((toTime(b) - toTime(a)) / DAY)
const minDate = (list) => list.filter(Boolean).sort()[0] ?? ''
const maxDate = (list) => list.filter(Boolean).sort().at(-1) ?? ''
const near = (a, b) => Math.abs(a - b) < 0.005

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

// { key, delay } from the dates as of today; delay in days past the target end
function statusOf({ targetEnd, actualStart, actualEnd }, today) {
  if (actualEnd) return { key: 'completed', delay: 0 }
  if (targetEnd && today > targetEnd) return { key: 'delayed', delay: daysBetween(targetEnd, today) }
  if (actualStart) return { key: 'progress', delay: 0 }
  return { key: 'notStarted', delay: 0 }
}

// Dates, status and progress of a milestone, from its stages when it has any.
// Progress counts only completed stages: their weightage over all its stages'.
function rollUp(m, today) {
  const stages = m.stages ?? []
  if (!stages.length) {
    const status = statusOf(m, today)
    const weight = num(m.weightage) ?? 0
    const done = status.key === 'completed'
    return { ...m, status, stageWeight: weight, earned: done ? weight : 0, progress: done ? 100 : 0, doneCount: done ? 1 : 0 }
  }
  const stageWeight = stages.reduce((s, x) => s + (num(x.weightage) ?? 0), 0)
  const done = stages.filter((x) => x.status.key === 'completed')
  const earned = done.reduce((s, x) => s + (num(x.weightage) ?? 0), 0)
  const r = {
    ...m,
    stageWeight,
    earned,
    doneCount: done.length,
    progress: stageWeight > 0 ? (earned / stageWeight) * 100 : 0,
    targetStart: minDate(stages.map((x) => x.targetStart)),
    targetEnd: maxDate(stages.map((x) => x.targetEnd)),
    actualStart: minDate(stages.map((x) => x.actualStart)),
    actualEnd: done.length === stages.length ? maxDate(stages.map((x) => x.actualEnd)) : '',
  }
  // A milestone with any delayed stage is delayed
  const late = stages.filter((x) => x.status.key === 'delayed')
  const status = late.length ? { key: 'delayed', delay: Math.max(...late.map((x) => x.status.delay)) } : statusOf(r, today)
  return { ...r, status }
}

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

const IconBtn = ({ label, onClick, tone = 'text-ink-dim hover:bg-ink/5', children }) => (
  <button type="button" onClick={onClick} aria-label={label} title={label} className={`rounded p-1 ${tone}`}>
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

// ── Update modal (dates only; the schedule itself is fixed) ──

function UpdateModal({ code, item, parent, onSave, onClose }) {
  const [form, setForm] = useState(item)
  const [error, setError] = useState('')
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const today = todayIso()

  const submit = () => {
    if (form.targetStart && form.targetEnd && form.targetEnd < form.targetStart) return setError('Target end date cannot be before target start date.')
    if (form.actualStart && form.actualEnd && form.actualEnd < form.actualStart) return setError('Actual end date cannot be before actual start date.')
    if (form.actualEnd && !form.actualStart) return setError('Enter the actual start date before the actual end date.')
    if ((form.actualStart && form.actualStart > today) || (form.actualEnd && form.actualEnd > today)) return setError('Actual dates cannot be in the future.')
    onSave({
      targetStart: form.targetStart ?? '',
      targetEnd: form.targetEnd ?? '',
      actualStart: form.actualStart ?? '',
      actualEnd: form.actualEnd ?? '',
    })
  }

  return (
    <Modal
      title={`Update ${code}`}
      subtitle={parent ? `${parent.code}: ${parent.name}` : 'Milestone'}
      size="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <WbButton variant="secondary" onClick={onClose}>Cancel</WbButton>
          <WbButton variant="success" onClick={submit}>Update</WbButton>
        </>
      }
    >
      <div className="flex gap-3 rounded-xl border border-ink/10 bg-slate/50 p-3">
        <p className="flex-1 text-xs leading-relaxed text-ink">{item.name}</p>
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">Weightage</p>
          <p className="tnum text-base font-bold text-seal">{pct(item.weightage)}%</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <fieldset className="space-y-3 rounded-xl border border-seal/20 bg-seal/5 p-3">
          <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-seal">Target</legend>
          <WbField label="Start date">{(id) => <input id={id} type="date" value={form.targetStart ?? ''} onChange={set('targetStart')} className={wbInput} />}</WbField>
          <WbField label="End date">{(id) => <input id={id} type="date" min={form.targetStart} value={form.targetEnd ?? ''} onChange={set('targetEnd')} className={wbInput} />}</WbField>
        </fieldset>
        <fieldset className="space-y-3 rounded-xl border border-sea/25 bg-sea/5 p-3">
          <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-sea">Actual</legend>
          <WbField label="Start date">{(id) => <input id={id} type="date" max={today} value={form.actualStart ?? ''} onChange={set('actualStart')} className={wbInput} />}</WbField>
          <WbField label="End date">{(id) => <input id={id} type="date" min={form.actualStart} max={today} value={form.actualEnd ?? ''} onChange={set('actualEnd')} className={wbInput} />}</WbField>
        </fieldset>
      </div>

      <p className="text-[11px] text-ink-faint">
        Status follows the dates: an actual start date makes it <b>In progress</b>, an actual end date makes it <b>Completed</b>, and passing the target end date before it is completed makes it <b>Delayed</b>.
      </p>
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
    </Modal>
  )
}

// ── Schedule (collapsible table) ──────────────────────────────

const th = 'border-l border-cream/15 px-3 py-2 font-semibold first:border-l-0'

function ScheduleView({ rows, expanded, toggle, disabled, onEdit, totals }) {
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
            {!disabled && <th rowSpan={2} className={`${th} w-20 text-center`}>Update</th>}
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
              <td colSpan={disabled ? 9 : 10} className="px-3 py-10 text-center text-ink-faint">No milestones match.</td>
            </tr>
          </tbody>
        )}

        {rows.map(({ m, code, stages }) => {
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
                        Stages total {pct(m.stageWeight)}% vs {pct(m.weightage)}%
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
                  <td className="px-2 py-3 text-center">
                    {!hasStages && (
                      <IconBtn label={`Update ${code}`} onClick={() => onEdit(m, null, code)} tone="text-amber-700 hover:bg-amber-500/10"><Pencil size={13} /></IconBtn>
                    )}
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
                          <div className="flex justify-center">
                            <IconBtn label={`Update ${sCode}`} onClick={() => onEdit(s, m, sCode)} tone="text-amber-700 hover:bg-amber-500/10"><Pencil size={13} /></IconBtn>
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

export default function MilestonesPanel({ project, disabled }) {
  const key = storageKey(project?.id)
  // Dates entered per stage (or stage-less milestone) id
  const [entries, setEntries] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key))
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved
    } catch {
      /* fall back to the sample */
    }
    return SAMPLE_ENTRIES
  })
  const milestones = useMemo(
    () =>
      MILESTONE_SCHEDULE.map((m) => ({
        ...m,
        ...BLANK,
        ...entries[m.id],
        stages: (m.stages ?? []).map((st) => ({ ...st, ...BLANK, ...entries[st.id] })),
      })),
    [entries]
  )
  const [expanded, setExpanded] = useState(() => new Set(milestones.map((m) => m.id)))
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null) // { code, item, parent }
  const today = todayIso()

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(entries))
  }, [key, entries])

  const rolled = useMemo(
    () =>
      milestones.map((m) => {
        const stages = (m.stages ?? []).map((s) => ({ ...s, status: statusOf(s, today) }))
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
        stages: m.stages.map((s, i) => ({ s, i })).filter(({ s }) => !f.match || f.match(s.status.key)),
      }))
      .filter(({ m, stages }) => !f.match || stages.length > 0 || (!m.stages.length && f.match(m.status.key)))
  }, [rolled, filter])

  const toggle = (id) => setExpanded((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const allOpen = rolled.every((m) => !m.stages.length || expanded.has(m.id))

  const openEdit = (item, parent, code) =>
    setEditing({ code, item, parent: parent && { code: code.split('.')[0], name: parent.name } })
  const save = (values) => {
    setEntries((e) => ({ ...e, [editing.item.id]: values }))
    setEditing(null)
  }
  const filterCount = { all: totals.units, delayed: totals.delayed, progress: totals.inProgress, completed: totals.completed, notStarted: totals.notStarted }

  return (
    <div className="space-y-4">
      <SectionHeader
        icon={Target}
        title="Milestone & Delay"
        subtitle="Milestones (items) with their stages for payment, as in the contract price weightage schedule"
      />

      <div className="flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
        <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          <b>UI preview:</b> dates are kept in this browser only and are not saved to the database yet. The values shown at first are samples.
        </span>
      </div>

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
          sub={`Items ${pct(totals.itemWeight)}% · stages ${pct(totals.stageWeight)}%`}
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
        </div>
      </div>

      <ScheduleView rows={rows} expanded={expanded} toggle={toggle} disabled={disabled} onEdit={openEdit} totals={totals} />

      {editing && (
        <UpdateModal code={editing.code} item={editing.item} parent={editing.parent} onSave={save} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}
