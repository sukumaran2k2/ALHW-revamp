import { useState } from 'react'
import { Info } from 'lucide-react'
import { todayIso } from '../../lib/projectWorkflow'
import { Modal, WbButton, WbField, wbInput } from './workbenchUi'
import { NAME_MAX, fromHundredths, parseWeightage, pct, validateItem } from './milestoneModel'

// Add or edit a milestone or a stage for payment: name, weightage and, when it
// carries its own dates (a stage, or a milestone without stages), the dates.
//
// kind      'milestone' | 'stage'
// item      current values when editing, null when adding
// initial   starting values when adding (e.g. dates carried over from the milestone)
// parent    { code, name } of the milestone, for a stage
// range     allowed weightage in hundredths: { min, max, others, total }
// siblingNames  names it must not repeat
// notice    optional note shown above the form
export default function MilestoneItemModal({ kind, code, item, initial, parent, range, siblingNames, withDates, notice, onSave, onClose }) {
  const adding = !item
  const start = item ?? initial ?? {}
  const [form, setForm] = useState({
    name: start.name ?? '',
    weightage: start.weightage ? String(start.weightage) : '',
    targetStart: start.targetStart ?? '',
    targetEnd: start.targetEnd ?? '',
    actualStart: start.actualStart ?? '',
    actualEnd: start.actualEnd ?? '',
  })
  const [error, setError] = useState('')
  const today = todayIso()
  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }))
    setError('')
  }

  const label = kind === 'milestone' ? 'milestone' : 'stage for payment'
  const typed = parseWeightage(form.weightage)
  const left = range.total - range.others - (typed ?? 0)
  const of = kind === 'milestone' ? '100%' : `the milestone's ${pct(fromHundredths(range.total))}%`

  const submit = (e) => {
    e?.preventDefault()
    const problem = validateItem({ form, kind, range, siblingNames, withDates, today })
    if (problem) return setError(problem)
    onSave({
      name: form.name.trim(),
      weightage: fromHundredths(parseWeightage(form.weightage)),
      ...(withDates && {
        targetStart: form.targetStart,
        targetEnd: form.targetEnd,
        actualStart: form.actualStart,
        actualEnd: form.actualEnd,
      }),
    })
  }

  return (
    <Modal
      title={adding ? `Add ${label}` : `Edit ${code}`}
      subtitle={parent ? `${parent.code}: ${parent.name}` : adding ? `Will be ${code}` : 'Milestone'}
      size="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <WbButton variant="secondary" onClick={onClose}>Cancel</WbButton>
          <WbButton variant="success" onClick={submit}>{adding ? 'Add' : 'Save'}</WbButton>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {notice && (
          <p className="flex items-start gap-2 rounded-lg border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-800 dark:text-sky-200">
            <Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            {notice}
          </p>
        )}

        <WbField label="Name" required hint={`${form.name.trim().length} / ${NAME_MAX}`}>
          {(id) => (
            <textarea
              id={id}
              rows={kind === 'milestone' ? 2 : 3}
              maxLength={NAME_MAX}
              value={form.name}
              onChange={set('name')}
              className={`${wbInput} resize-y`}
              autoFocus
            />
          )}
        </WbField>

        <WbField
          label="Weightage (%)"
          required
          hint={
            <>
              Allowed {pct(fromHundredths(range.min))} to {pct(fromHundredths(Math.max(range.min, range.max)))}% · out of {of}
              {typed !== null && (
                <span className={left < 0 ? 'font-semibold text-red-600' : ''}>
                  {' '}· {left < 0 ? `${pct(fromHundredths(-left))}% over` : `${pct(fromHundredths(left))}% left after this`}
                </span>
              )}
            </>
          }
        >
          {(id) => (
            <input
              id={id}
              type="number"
              inputMode="decimal"
              step="0.01"
              min={fromHundredths(range.min)}
              max={fromHundredths(range.max)}
              value={form.weightage}
              onChange={set('weightage')}
              className={`${wbInput} tnum max-w-[180px]`}
              aria-invalid={typed !== null && (typed > range.max || typed < range.min)}
            />
          )}
        </WbField>

        {withDates && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <fieldset className="space-y-3 rounded-xl border border-seal/20 bg-seal/5 p-3">
                <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-seal">Target</legend>
                <WbField label="Start date">{(id) => <input id={id} type="date" value={form.targetStart} onChange={set('targetStart')} className={wbInput} />}</WbField>
                <WbField label="End date">{(id) => <input id={id} type="date" min={form.targetStart || undefined} value={form.targetEnd} onChange={set('targetEnd')} className={wbInput} />}</WbField>
              </fieldset>
              <fieldset className="space-y-3 rounded-xl border border-sea/25 bg-sea/5 p-3">
                <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-sea">Actual</legend>
                <WbField label="Start date">{(id) => <input id={id} type="date" max={today} value={form.actualStart} onChange={set('actualStart')} className={wbInput} />}</WbField>
                <WbField label="End date">{(id) => <input id={id} type="date" min={form.actualStart || undefined} max={today} value={form.actualEnd} onChange={set('actualEnd')} className={wbInput} />}</WbField>
              </fieldset>
            </div>
            <p className="text-[11px] text-ink-faint">
              Status follows the dates: an actual start date makes it <b>In progress</b>, an actual end date makes it <b>Completed</b>, and passing the target end date before it is completed makes it <b>Delayed</b>.
            </p>
          </>
        )}
        {!withDates && kind === 'milestone' && (
          <p className="text-[11px] text-ink-faint">This milestone's dates and status come from its stages for payment.</p>
        )}

        {error && (
          <p role="alert" className="text-xs font-semibold text-red-600">
            {error}
          </p>
        )}
        {/* Enter in a field submits */}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
