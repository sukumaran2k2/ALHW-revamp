import { useState } from 'react'
// import { BarChart3, IndianRupee, Plus, Save, Target } from 'lucide-react'
import {
  BarChart3,
  Gauge,
  IndianRupee,
  Plus,
  Save,
  Target,
} from 'lucide-react'
import { Alert } from '../ui'
import { createProjectRow, deleteProjectRow, updateProjectRow } from '../../api/projects'
import { formatCrore } from '../../lib/projectStatus'
import { formatDate } from '../../lib/format'
// import { financialYears } from '../../lib/projectWorkflow'
import { financialYears, todayIso } from '../../lib/projectWorkflow'
import { useMasters, withCurrent } from '../../stores/useMasterStore'
import { rowCode } from './projectFiles'
import { HighlightCard, Modal, RowActions, SectionHeader, SelectInput, WbButton, WbField, WbTable, wbInput } from './workbenchUi'

const TABS = [
  { key: 'milestones', label: 'Milestone & Delay', icon: Target },
  { key: 'expenditure', label: 'Expenditure Details', icon: IndianRupee },
  { key: 'outcomes', label: 'Actual Outcomes', icon: BarChart3 },
]

const MONTHS = [
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
]

const getMonthName = (month) =>
  MONTHS.find((m) => Number(m.value) === Number(month))?.label ?? '-'

const num = (value) => {
  if (value === null || value === undefined || value === '') {
    return null
  }

  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
// Add / edit modal for one row of a list; fields: [{ key, label, type, options, required, min, max }].
// onSave saves on the server; its error is shown here.
function RowModal({ title, fields, initial, validate, onSave, onClose }) {
  const [form, setForm] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    const missing = fields.find((f) => f.required && String(form[f.key] ?? '').trim() === '')
    if (missing) return setError(`${missing.label} is required.`)
    const problem = validate?.(form)
    if (problem) return setError(problem)
    setBusy(true)
    try {
      await onSave(form)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <WbButton variant="secondary" onClick={onClose}>Cancel</WbButton>
          <WbButton variant="success" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Submit'}</WbButton>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fields.map((f) => (
          <WbField key={f.key} label={f.label} required={f.required} className={f.wide ? 'sm:col-span-2' : ''}>
            {(id) =>
              f.options ? (
                // <SelectInput id={id} value={form[f.key]} onChange={(v) => setForm({ ...form, [f.key]: v })} options={f.options} />
                <SelectInput
                  id={id}
                  value={form[f.key] ?? ''}
                  onChange={(v) => setForm({ ...form, [f.key]: v })}
                  options={f.options}
                  placeholder={`-- Select ${f.label} --`}
                />
              ) : (
                <input
                  id={id}
                  type={f.type ?? 'text'}
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  value={form[f.key] ?? ''}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                  className={wbInput}
                />
              )
            }
          </WbField>
        ))}
      </div>
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
    </Modal>
  )
}

// A list of project rows on the server (activities, expenditures, outcomes)
function useServerList({ project, records, updateRecords }, list) {
  const items = records[list] ?? []
  const [error, setError] = useState('')
  return {
    items,
    error,
    // Creates the row, or updates it when it has an id
    save: async ({ id, ...row }) => {
      const saved = id ? await updateProjectRow(project.id, list, id, row) : await createProjectRow(project.id, list, row)
      updateRecords((r) => ({ [list]: id ? r[list].map((i) => (i.id === id ? saved : i)) : [...r[list], saved] }))
      setError('')
    },
    remove: async (row, label) => {
      if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return
      try {
        await deleteProjectRow(project.id, list, row.id)
        updateRecords((r) => ({ [list]: r[list].filter((i) => i.id !== row.id) }))
        setError('')
      } catch (e) {
        setError(e.message)
      }
    },
  }
}

// ── Progress card (saved to the server) ───────────────────────
function ProgressCard({ project, financialProgress, saveProject, disabled }) {
  const [form, setForm] = useState({
    physicalProgress: project.physicalProgress ?? '',
  })

  const [status, setStatus] = useState({ type: null, text: '' })
  const [busy, setBusy] = useState(false)

  const pct = (key) => (id) => (
    <input
      id={id}
      type="number"
      min="0"
      max="100"
      step="1"
      value={form[key]}
      onChange={(e) =>
        setForm({ ...form, [key]: e.target.value })
      }
      disabled={disabled}
      className={`${wbInput} bg-ivory`}
    />
  )
  const save = async () => {
    for (const key of ['physicalProgress']) {
      const v = num(form[key])
      if (v !== null && !(v >= 0 && v <= 100)) return setStatus({ type: 'error', text: 'Progress must be between 0 and 100.' })
    }
    setBusy(true)
    try {
      await saveProject(form)
      setStatus({ type: 'success', text: 'Progress saved.' })
    } catch (e) {
      setStatus({ type: 'error', text: e.message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <HighlightCard>
      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
        Overall progress
      </p>

      <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-[1fr_1fr_auto]">
        <WbField label="Physical Progress (%)">
          {pct('physicalProgress')}
        </WbField>

        {!disabled && (
          // <WbButton variant="success" onClick={save} disabled={busy}>
          //   <Save size={13} aria-hidden="true" /> {busy ? 'Saving…' : 'Save Progress'}
          // </WbButton>
        <div className="flex items-center gap-2">
          <div className="w-4/12">
            <WbButton
              variant="success"
              size="sm"
              onClick={save}
              disabled={busy}
            >
              <Save size={13} />
              {busy ? 'Saving…' : 'Save Progress'}
            </WbButton>
          </div>
        </div>
        )}
      </div>
      <Alert type={status.type ?? 'info'}>{status.text}</Alert>
    </HighlightCard>
  )
}

// ── Tabs ──────────────────────────────────────────────────────

function MilestonesTab(props) {
  const { disabled } = props
  const list = useServerList(props, 'activities')
  const [editing, setEditing] = useState(null)
  return (
    <div className="space-y-4">
      <SectionHeader
        icon={Target}
        title="Milestone & Delay"
        subtitle="Monthly expenditure details (April – March)"
        actions={!disabled && <WbButton onClick={() => setEditing({})}><Plus size={13} aria-hidden="true" /> Add Activity</WbButton>}
      />
      <Alert type="error">{list.error}</Alert>
      <WbTable
        rows={list.items}
        empty="No activities added yet."
        columns={[
          { key: 'sl', label: 'Sl. No.', render: (_, i) => i + 1 },
          { key: 'id', label: 'Activity ID', render: (r) => <span className="font-mono">{rowCode('ACT', r.id)}</span> },
          { key: 'activity', label: 'Activity', render: (r) => <span className="text-ink">{r.activity}</span> },
          { key: 'start', label: 'Start Date', render: (r) => formatDate(r.startDate) },
          { key: 'end', label: 'End Date', render: (r) => formatDate(r.endDate) },
          { key: 'revisedStart', label: 'Revised Start Date', render: (r) => formatDate(r.revisedStartDate) },
          { key: 'revisedEnd', label: 'Revised End Date', render: (r) => formatDate(r.revisedEndDate) },
          { key: 'progress', label: 'Progress', render: (r) => (num(r.progress) === null ? '-' : `${r.progress}%`) },
          { key: 'a', label: 'Actions', render: (r) => <RowActions disabled={disabled} onEdit={() => setEditing(r)} onDelete={() => list.remove(r, `activity "${r.activity}"`)} /> },
        ]}
      />
      {editing && (
        <RowModal
          title={editing.id ? 'Edit Activity' : 'Add Activity'}
          initial={editing}
          fields={[
            { key: 'activity', label: 'Activity', required: true, wide: true },
            { key: 'startDate', label: 'Start Date', type: 'date', required: true },
            { key: 'endDate', label: 'End Date', type: 'date', required: true },
            { key: 'revisedStartDate', label: 'Revised Start Date', type: 'date' },
            { key: 'revisedEndDate', label: 'Revised End Date', type: 'date' },
            { key: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100, step: 1 },
          ]}
          validate={(f) =>
            f.endDate < f.startDate
              ? 'The end date cannot be before the start date.'
              : f.revisedStartDate && f.revisedEndDate && f.revisedEndDate < f.revisedStartDate
                ? 'The revised end date cannot be before the revised start date.'
                : num(f.progress) !== null && !(num(f.progress) >= 0 && num(f.progress) <= 100)
                  ? 'Progress must be between 0 and 100.'
                  : null
          }
          onSave={async (f) => {
            await list.save(f)
            setEditing(null)
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function ExpenditureTab(props) {
  const { project, disabled, financialProgress } = props
  const list = useServerList(props, 'expenditures')
  const [editing, setEditing] = useState(null)
  const total = list.items.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
    const sortedItems = [...list.items].sort((a, b) => {
    const yearA = Number(String(a.financialYear).split('-')[0])
    const yearB = Number(String(b.financialYear).split('-')[0])

    return (
      yearB - yearA ||
      Number(b.month) - Number(a.month)
    )
  })
  const awarded = num(project.awardedCost) ?? num(project.cost)
  const tile = (label, value) => (
    <div className="rounded-xl border border-ink/10 bg-slate/40 px-4 py-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">{label}</p>
      <p className="tnum text-base font-bold text-ink">{value}</p>
    </div>
  )
  return (
    <div className="space-y-4">
      <SectionHeader
        icon={IndianRupee}
        title="Expenditure Details"
        subtitle="Expenditure booked per financial year and month"
        actions={
          !disabled && (
            <WbButton
              onClick={() =>
                setEditing({
                  amount: '',
                  financialYear: '',
                  month: '',
                })
              }
            >
              <Plus size={13} aria-hidden="true" />
              Add Expenditure Details
            </WbButton>
          )
        }
      />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {tile(project.awardedCost ? 'Awarded Cost (₹ Cr)' : 'Project Cost (₹ Cr)', formatCrore(awarded))}
        {tile('Expenditure till date (₹ Cr)', formatCrore(total))}
        {tile('Spent of the cost',
          //  awarded ? `${((total / awarded) * 100).toFixed(1)}%` : '-')}
           `${financialProgress}%`
        )}
      </div>
      <Alert type="error">{list.error}</Alert>
      <WbTable
        rows={sortedItems}
        empty="No expenditure added yet."
        columns={[
          {
            key: 'sl',
            label: 'S.No',
            align: 'center',
            render: (_, i) => i + 1,
          },
          {
            key: 'id',
            label: 'Expenditure ID',
            align: 'center',
            render: (r) => (
              <span className="font-mono">
                {rowCode('EXP', r.id)}
              </span>
            ),
          },
          {
            key: 'month',
            label: 'Month',
            align: 'center',
            render: (r) => getMonthName(r.month),
          },
          {
            key: 'financialYear',
            label: 'Financial Year',
            align: 'center',
          },
          {
            key: 'amount',
            label: 'Cost (₹ Cr)',
            align: 'center',
            render: (r) => (
              <span className="tnum font-medium text-ink">
                {formatCrore(r.amount)}
              </span>
            ),
          },
          {
            key: 'a',
            label: 'Actions',
            align: 'center',
            render: (r) => (
              <RowActions
                disabled={disabled}
                onEdit={() => setEditing({ ...r, month: String(r.month) })}
                onDelete={() =>
                  list.remove(
                    r,
                    `the expenditure for ${getMonthName(r.month)}`
                  )
                }
              />
            ),
          },
        ]}
      />
      {editing && (
        <RowModal
          title={editing.id ? 'Edit Expenditure Details' : 'Add Expenditure Details'}
          initial={editing}
          fields={[
          {
            key: 'amount',
            label: 'Expenditure (₹ Cr)',
            type: 'number',
            min: 0,
            step: '0.01',
            required: true,
            wide: true,
          },
          {
            key: 'financialYear',
            label: 'Financial Year',
            options: financialYears(),
            required: true,
          },
          {
            key: 'month',
            label: 'Month',
            options: MONTHS,
            required: true,
          },
        ]}
          validate={(f) =>
            !(Number(f.amount) > 0)
              ? 'Expenditure must be more than 0.'
              : list.items.some(
                  (i) =>
                    i.id !== f.id &&
                    i.financialYear === f.financialYear &&
                    Number(i.month) === Number(f.month)
                )
                ? 'Expenditure for this month is already entered.'
                : null
          }
          onSave={async (f) => {
            await list.save({
              ...f,
              amount: Number(f.amount),
              month: Number(f.month),
            })

            setEditing(null)
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function OutcomesTab(props) {
  const { disabled } = props
  const list = useServerList(props, 'outcomes')
  const [editing, setEditing] = useState(null)
  const masters = useMasters()
  return (
    <div className="space-y-4">
      <SectionHeader
        icon={BarChart3}
        title="Actual Outcomes"
        subtitle="Expected measurable outcomes and what was achieved"
        actions={!disabled && <WbButton onClick={() => setEditing({})}><Plus size={13} aria-hidden="true" /> Add Outcome</WbButton>}
      />
      <Alert type="error">{list.error}</Alert>
      <WbTable
        rows={list.items}
        empty="No outcomes added yet."
        columns={[
          { key: 'sl', label: 'Sl. No.', render: (_, i) => i + 1 },
          { key: 'id', label: 'Outcome ID', render: (r) => <span className="font-mono">{rowCode('OUT', r.id)}</span> },
          { key: 'outcomeType', label: 'Outcome Type', render: (r) => <span className="text-ink">{r.outcomeType}</span> },
          { key: 'year', label: 'Year' },
          { key: 'expectedValue', label: 'Expected Outcome Value', align: 'right' },
          { key: 'actualValue', label: 'Actual Outcome Value', align: 'right', render: (r) => r.actualValue ?? '-' },
          { key: 'unit', label: 'Outcome Unit' },
          {
            key: 'progress',
            label: 'Progress',
            render: (r) => (num(r.actualValue) !== null && num(r.expectedValue) ? `${Math.round((r.actualValue / r.expectedValue) * 100)}%` : '-'),
          },
          { key: 'a', label: 'Edit', render: (r) => <RowActions disabled={disabled} onEdit={() => setEditing(r)} onDelete={() => list.remove(r, `outcome "${r.outcomeType}"`)} /> },
        ]}
      />
      {editing && (
        <RowModal
          title={editing.id ? 'Edit Outcome' : 'Add Outcome'}
          initial={editing}
          fields={[
            { key: 'outcomeType', label: 'Outcome Type', options: withCurrent(masters.outcomeTypes, editing.outcomeType), required: true, wide: true },
            { key: 'year', label: 'Year', type: 'number', min: 2000, max: 2100, step: 1, required: true },
            { key: 'unit', label: 'Outcome Unit', options: withCurrent(masters.outcomeUnits, editing.unit), required: true },
            { key: 'expectedValue', label: 'Expected Outcome Value', type: 'number', min: 0, step: 'any', required: true },
            { key: 'actualValue', label: 'Actual Outcome Value', type: 'number', min: 0, step: 'any' },
          ]}
          validate={(f) => (Number(f.expectedValue) < 0 || Number(f.actualValue) < 0 ? 'Outcome values cannot be negative.' : null)}
          onSave={async (f) => {
            await list.save({ ...f, expectedValue: Number(f.expectedValue), actualValue: num(f.actualValue) })
            setEditing(null)
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

// ── Stage 3: Under Implementation ─────────────────────────────

export default function ImplementationStage(props) {
  const [tab, setTab] = useState('milestones')

  const TABS = [
    { key: 'milestones', label: 'Milestone & Delay', icon: Target },
    { key: 'expenditure', label: 'Expenditure Details', icon: IndianRupee },
    { key: 'outcomes', label: 'Actual Outcomes', icon: BarChart3 },
  ]

  const expenditureTotal = (props.records?.expenditures ?? [])
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)

  const awarded =
    num(props.project.awardedCost) ??
    num(props.project.awardProjectCost) ??
    num(props.project.cost)

  const financialProgress =
    awarded > 0
      ? ((expenditureTotal / awarded) * 100).toFixed(2)
      : '0.00'

  return (
    <div className="space-y-5">

      <SectionHeader
        icon={Gauge}
        title="Under Implementation"
        subtitle={`Progress of the work as on ${formatDate(todayIso())}`}
      />

      <ProgressCard
        project={props.project}
        financialProgress={financialProgress}
        saveProject={props.saveProject}
        disabled={props.disabled}
      />

      <div
        role="tablist"
        aria-label="Implementation sections"
        className="flex overflow-x-auto overflow-y-hidden border-b border-ink/10"
      >
        {TABS.map((t, i) => {
          const active = t.key === tab
          const Icon = t.icon

          return (
            <button
              key={t.key}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setTab(t.key)}
              className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider ${
                active
                  ? 'rounded-t-lg border-seal bg-seal/10 text-seal'
                  : 'border-transparent text-ink-faint hover:text-ink'
              }`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${
                  active ? 'bg-seal text-cream' : 'bg-ink/10'
                }`}
              >
                {i + 1}
              </span>

              <Icon size={13} aria-hidden="true" />
              {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'milestones' && <MilestonesTab {...props} />}

      {/* {tab === 'expenditure' && <ExpenditureTab {...props} />} */}
      {tab === 'expenditure' && (
  <ExpenditureTab
    {...props}
    financialProgress={financialProgress}
  />
)}

      {tab === 'outcomes' && <OutcomesTab {...props} />}

    </div>
  )
}


// export default function ImplementationStage(props) {
//   const [tab, setTab] = useState('milestones')

//   const expenditureTotal = (props.records?.expenditures ?? [])
//     .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)

//   const awarded =
//     num(props.project.awardedCost) ??
//     num(props.project.awardProjectCost) ??
//     num(props.project.cost)

//   const financialProgress =
//     awarded > 0
//       ? ((expenditureTotal / awarded) * 100).toFixed(2)
//       : '0.00'

//   return (
//     <div className="space-y-4">
//       <ProgressCard
//         project={props.project}
//         financialProgress={financialProgress}
//         saveProject={props.saveProject}
//         disabled={props.disabled}
//       />

//       <div className="flex flex-wrap gap-2">
//         {TABS.map(({ key, label, icon: Icon }) => (
//           <button
//             key={key}
//             type="button"
//             onClick={() => setTab(key)}
//             className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
//               tab === key
//                 ? 'bg-amber-900 text-white'
//                 : 'border border-ink/10 bg-white text-ink hover:bg-slate/40'
//             }`}
//           >
//             <Icon size={15} aria-hidden="true" />
//             {label}
//           </button>
//         ))}
//       </div>

//       {tab === 'milestones' && <MilestonesTab {...props} />}

//       {tab === 'expenditure' && <ExpenditureTab {...props} />}

//       {tab === 'outcomes' && <OutcomesTab {...props} />}
//     </div>
//   )
// }