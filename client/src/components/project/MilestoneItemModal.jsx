
import { useState } from 'react'
import { Info } from 'lucide-react'
import { todayIso } from '../../lib/projectWorkflow'
import { Modal, WbButton, WbField, wbInput } from './workbenchUi'
import { NAME_MAX, fromHundredths, parseWeightage, pct } from './milestoneModel'

export default function MilestoneItemModal({
  kind,
  code,
  item,
  initial,
  parent,
  range,
  siblingNames = [],
  withDates,
  notice,
  onSave,
  onClose,
}) {
  const adding = !item
  const start = item ?? initial ?? {}

  const [form, setForm] = useState({
    name: start.name ?? '',
    weightage: start.weightage != null ? String(start.weightage) : '',
    targetStart: start.targetStart ?? '',
    targetEnd: start.targetEnd ?? '',
    actualStart: start.actualStart ?? '',
    actualEnd: start.actualEnd ?? '',
  })

  const [error, setError] = useState('')
  const today = todayIso()

  const set = (key) => (e) => {
    setForm((current) => ({
      ...current,
      [key]: e.target.value,
    }))
    setError('')
  }

  const isMilestone = kind === 'milestone'
  const label = isMilestone ? 'milestone' : 'stage for payment'

  // milestoneRange/stageRange return values in hundredths.
  const maxWeight = range?.max ?? 10000
  const usedWeight = range?.used ?? 0
  const totalWeight = isMilestone ? 10000 : usedWeight + maxWeight

  const typed = parseWeightage(form.weightage)
  const remaining = maxWeight - (typed == null ? 0 : Math.round(typed * 100))

  const submit = (e) => {
    e?.preventDefault()

    const name = form.name.trim()

    if (!name) {
      setError('Please enter a name.')
      return
    }

    if (name.length > NAME_MAX) {
      setError(`Name cannot exceed ${NAME_MAX} characters.`)
      return
    }

    if (siblingNames.some((existing) =>
      String(existing).trim().toLowerCase() === name.toLowerCase()
    )) {
      setError('This name already exists. Please enter a different name.')
      return
    }

    if (typed === null) {
      setError('Enter a valid weightage between 0 and 100.')
      return
    }

    const weightHundredths = Math.round(typed * 100)

    if (weightHundredths > maxWeight) {
      setError(`Weightage cannot exceed ${pct(fromHundredths(maxWeight))}%.`)
      return
    }

    if (withDates) {
      if (form.targetStart && form.targetEnd && form.targetEnd < form.targetStart) {
        setError('Target end date cannot be before target start date.')
        return
      }

      if (form.actualStart && form.actualEnd && form.actualEnd < form.actualStart) {
        setError('Actual end date cannot be before actual start date.')
        return
      }

      if (form.actualStart && form.actualStart > today) {
        setError('Actual start date cannot be in the future.')
        return
      }

      if (form.actualEnd && form.actualEnd > today) {
        setError('Actual end date cannot be in the future.')
        return
      }
    }

    onSave({
      name,
      weightage: typed,
      ...(withDates
        ? {
            targetStart: form.targetStart || null,
            targetEnd: form.targetEnd || null,
            actualStart: form.actualStart || null,
            actualEnd: form.actualEnd || null,
          }
        : {}),
    })
  }

  return (
    <Modal
      title={adding ? `Add ${label}` : `Edit ${code}`}
      subtitle={
        parent
          ? `${parent.code}: ${parent.name}`
          : adding
            ? `Will be ${code}`
            : 'Milestone'
      }
      size="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <WbButton variant="secondary" onClick={onClose}>
            Cancel
          </WbButton>
          <WbButton variant="success" onClick={submit}>
            {adding ? 'Add' : 'Save'}
          </WbButton>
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

        <WbField
          label="Name"
          required
          hint={`${form.name.trim().length} / ${NAME_MAX}`}
        >
          {(id) => (
            <textarea
              id={id}
              rows={isMilestone ? 2 : 3}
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
              Allowed 0.00 to {pct(fromHundredths(maxWeight))}%
              {' · '}out of {pct(fromHundredths(totalWeight))}%
              {typed !== null && (
                <span className={remaining < 0 ? 'font-semibold text-red-600' : ''}>
                  {' · '}
                  {remaining < 0
                    ? `${pct(fromHundredths(-remaining))}% over`
                    : `${pct(fromHundredths(remaining))}% left after this`}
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
              min="0"
              max={fromHundredths(maxWeight)}
              value={form.weightage}
              onChange={set('weightage')}
              className={`${wbInput} tnum max-w-[220px]`}
              aria-invalid={typed !== null && remaining < 0}
            />
          )}
        </WbField>

        {withDates && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <fieldset className="space-y-3 rounded-xl border border-seal/20 bg-seal/5 p-3">
                <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-seal">
                  Target
                </legend>

                <WbField label="Start date">
                  {(id) => (
                    <input
                      id={id}
                      type="date"
                      value={form.targetStart}
                      onChange={set('targetStart')}
                      className={wbInput}
                    />
                  )}
                </WbField>

                <WbField label="End date">
                  {(id) => (
                    <input
                      id={id}
                      type="date"
                      min={form.targetStart || undefined}
                      value={form.targetEnd}
                      onChange={set('targetEnd')}
                      className={wbInput}
                    />
                  )}
                </WbField>
              </fieldset>

              <fieldset className="space-y-3 rounded-xl border border-sea/25 bg-sea/5 p-3">
                <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-sea">
                  Actual
                </legend>

                <WbField label="Start date">
                  {(id) => (
                    <input
                      id={id}
                      type="date"
                      max={today}
                      value={form.actualStart}
                      onChange={set('actualStart')}
                      className={wbInput}
                    />
                  )}
                </WbField>

                <WbField label="End date">
                  {(id) => (
                    <input
                      id={id}
                      type="date"
                      min={form.actualStart || undefined}
                      max={today}
                      value={form.actualEnd}
                      onChange={set('actualEnd')}
                      className={wbInput}
                    />
                  )}
                </WbField>
              </fieldset>
            </div>

            <p className="text-[11px] text-ink-faint">
              Status follows the dates: actual start means In progress,
              actual end means Completed, and passing the target end date
              before completion means Delayed.
            </p>
          </>
        )}

        {isMilestone && !withDates && (
          <p className="text-[11px] text-ink-faint">
            Add stages for payment to record target and actual dates.
          </p>
        )}

        {error && (
          <p role="alert" className="text-xs font-semibold text-red-600">
            {error}
          </p>
        )}

        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
