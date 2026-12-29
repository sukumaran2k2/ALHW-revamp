// import { useState } from 'react'
import { useEffect, useState } from 'react'
import { ArrowRight, Award, ClipboardCheck, FileSearch, Save } from 'lucide-react'
import { Alert } from '../ui'
import { reviseSubstageDates, saveSubstages } from '../../api/projects'
// import { projectStageOf, todayIso } from '../../lib/projectWorkflow'
import {
  projectStageOf,
  currentStageKey,
  todayIso,
} from '../../lib/projectWorkflow'
import { useMasters } from '../../stores/useMasterStore'
import { useProjectFiles } from './projectFiles'
import { PlannedDateHistoryModal, RevisePlannedDatesModal } from './PlannedDateModals'
import { FilePick, SectionHeader, SubStageTable, SubmitBar, WbButton, WbField, wbCellInput, wbInput } from './workbenchUi'

// Every applicable sub-stage has its actual end date
const allDone = (rows, value = {}) =>
  rows.length > 0 &&
  rows.every((row) => {
    const v = value[String(row.id)]
    return Boolean(
      v?.notApplicable ||
      (v?.actualStart && v?.actualEnd)
    )
  })


// The sub-stages a stage's screen shows, from the master table
// const substagesOf = (substages, stageKey) => substages.filter((s) => s.stageKey === stageKey)

// Get sub-stages using the stage IDs from the database
const STAGE_NAME_BY_KEY = {
  planning: 'Project Planning',
  tendering: 'Under Tendering',
  implementation: 'Under Implementation',
  completion: 'Completed',
}

const substagesOf = (substages, stages, stageKey) => {
  const stageName = STAGE_NAME_BY_KEY[stageKey]

  const stage = stages.find(
    (s) => s.name?.trim().toLowerCase() === stageName?.toLowerCase()
  )

  if (!stage) return []

  return substages
    .filter((s) => Number(s.stageId ?? s.stage_id) === Number(stage.id ?? stage.stageId))
    .map((s) => ({
      ...s,
      // Normalize DB substage ID so the rest of the component uses row.id
      id: s.id ?? s.subStageId ?? s.sub_stage_id,
    }))
    .filter((s) => s.id != null)
}

// Mandatory to leave tendering: the actual dates of these sub-stages, the Tech.
// Sanction Cost and the Awarded Cost. Planned dates and other sub-stages are optional.
const MANDATORY_TENDERING = ['Work Awarded / LOA Issued', 'Award of Contract', 'Contract Agreement Signed']

// Tendering sub-stages that show the "Not Applicable" checkbox. The user's
// choice is saved per project in tbl_project_substage.not_applicable.
const CAN_BE_NOT_APPLICABLE = [
  'Tender Document approved',
  'Tender Notice Issued',
  'Technical Evaluation completed',
  'Financial Evaluation completed',
  'Sanction of Competent Authority obtained for Award',
]

// Ignores case and spacing, so "LOA Issued" still matches "loa issued"
const nameKey = (name) => String(name ?? '').replace(/\s+/g, '').toLowerCase()

// The mandatory sub-stages still without both actual dates
const missingMandatory = (rows, value = {}) =>
  MANDATORY_TENDERING.filter((name) => {
    const row = rows.find((r) => nameKey(r.name) === nameKey(name))
    const v = row && value[String(row.id)]
    return !v?.actualStart || !v?.actualEnd || Boolean(v.notApplicable)
  })

// What the server takes for the given rows. Planned dates are sent only when
// first entered: saved ones change with a revision.
// What the server takes for the given rows.
const substagePayload = (rows, value, saved) =>
  Object.fromEntries(
    rows.map((row) => {
      const id = String(row.id)
      const v = value[id] ?? {}
      const savedValue = saved[id] ?? {}

      // Actual dates being saved should not block planned dates.
      const wasPlannedSaved = Boolean(
        savedValue.plannedStart || savedValue.plannedEnd
      )

      const planned = wasPlannedSaved
        ? []
        : ['plannedStart', 'plannedEnd']

      return [
        id,
        {
          ...Object.fromEntries(
            planned.map((field) => [field, v[field] || null])
          ),
          actualStart: v.actualStart || null,
          actualEnd: v.actualEnd || null,
          notApplicable: v.notApplicable ?? false,
        },
      ]
    })
  )


// The date table of a stage: local edits, saved to the server on demand
function useSubstages(rows, { project, records, updateRecords }) {
  const saved = records.substages ?? {}
  const [value, setValue] = useState(saved)

  useEffect(() => {
    setValue(saved)
  }, [records.substages])
  const apply = ({ substages }) => {
    updateRecords({ substages })
    setValue(substages)
  }
  const save = async () => apply(await saveSubstages(project.id, substagePayload(rows, value, saved)))
  // Only the planned dates are taken over: other edits of the table may be unsaved
const revise = async (row, revision) => {
  const id = row?.id ?? row?.subStageId ?? row?.sub_stage_id

  if (id == null) {
    console.error('Substage ID missing:', row)
    throw new Error('Substage ID is missing.')
  }

  const { substages, dateRevisions } = await reviseSubstageDates(
    project.id,
    id,
    revision
  )

  updateRecords({ substages, dateRevisions })

  const updated = substages[String(id)] ?? {}

  setValue((v) => ({
    ...v,
    [String(id)]: {
      ...v[String(id)],
      plannedStart: updated.plannedStart,
      plannedEnd: updated.plannedEnd,
    },
  }))
}

  return { value, setValue, save, saved, revise, revisions: records.dateRevisions ?? [] }
}

function useStageStatus() {
  const [status, setStatus] = useState({ type: null, text: '' })
  const [busy, setBusy] = useState(false)
  const run = async (fn, okText) => {
    setBusy(true)
    setStatus({ type: null, text: '' })
    try {
      await fn()
      setStatus({ type: 'success', text: okText })
    } catch (e) {
      setStatus({ type: 'error', text: e.message })
    } finally {
      setBusy(false)
    }
  }
  const succeed = (text) => setStatus({ type: 'success', text })
  return { status, busy, run, succeed }
}

// The date table with the Revise and History windows of its planned dates
// The date table with the Revise and History windows of its planned dates
function StageDateTable({ rows, table, disabled, onRevised }) {
  const [open, setOpen] = useState(null)
  const close = () => setOpen(null)

  return (
    <>
      <SubStageTable
        rows={rows}
        value={table.value}
        saved={table.saved}
        onChange={table.setValue}
        disabled={disabled}
        onRevise={(row) => setOpen({ mode: 'revise', row })}
        onHistory={(row) => setOpen({ mode: 'history', row })}
      />

      {open?.mode === 'revise' && (
        <RevisePlannedDatesModal
          name={open.row.name}
          current={table.saved[String(open.row.id)]}
          onClose={close}
          onRevise={async (revision) => {
            await table.revise(open.row, revision)
            close()
            onRevised(`${open.row.name}: planned dates revised.`)
          }}
        />
      )}

      {open?.mode === 'history' && (
        <PlannedDateHistoryModal
          name={open.row.name}
          revisions={table.revisions.filter(
            (r) => Number(r.substageId) === Number(open.row.id)
          )}
          onClose={close}
        />
      )}
    </>
  )
}

function StageFooter({ disabled, isCurrent, busy, canAdvance, advanceLabel, advanceHint, onSave, onAdvance }) {
  if (disabled) return null
  return (
    <SubmitBar note={isCurrent && !canAdvance ? advanceHint : null}>
      <WbButton variant="secondary" onClick={onSave} disabled={busy}>
        <Save size={13} aria-hidden="true" /> {busy ? 'Saving…' : 'Save'}
      </WbButton>
      {isCurrent && (
        <WbButton variant="success" onClick={onAdvance} disabled={busy || !canAdvance}>
          {advanceLabel} <ArrowRight size={13} aria-hidden="true" />
        </WbButton>
      )}
    </SubmitBar>
  )
}

// ── Stage 1: Prefeasibility Survey / DPR Preparation ──────────

export function PlanningStage({ disabled, isCurrent, onAdvance, ...props }) {
  const { stages, substages } = useMasters()
  // Only DPR Preparation can be skipped in this stage
  const rows = substagesOf(substages, stages, 'planning').map((row) => ({
    ...row,
    notApplicableLabel: nameKey(row.name) === nameKey('DPR Preparation') ? 'DPR Not Applicable' : null,
  }))
  const nextStage = 'Under Tendering'
  const table = useSubstages(rows, props)
  const s = useStageStatus()

  return (
    <div className="space-y-5">
      <SectionHeader icon={FileSearch} title="Prefeasibility Survey / DPR Preparation" subtitle="Planned and actual dates of each sub-stage, with its document" />
      <Alert type={s.status.type ?? 'info'}>{s.status.text}</Alert>
      <StageDateTable rows={rows} table={table} disabled={disabled} onRevised={s.succeed} />
      <StageFooter
        disabled={disabled}
        isCurrent={isCurrent}
        busy={s.busy}
        canAdvance={allDone(rows, table.value)}
        advanceLabel={`Submit & move to ${nextStage}`}
        advanceHint="Enter the actual end date of every sub-stage to move to tendering."
        onSave={() => s.run(table.save, 'Sub-stage dates saved.')}
        onAdvance={() =>
          s.run(async () => {
            await table.save()
            await onAdvance('tendering')
          }, `Moved to ${nextStage}.`)
        }
      />
    </div>
  )
}

// ── Stage 2: Under Tendering / Award of Contract ──────────────

export function TenderingStage({ disabled, isCurrent, onAdvance, ...props }) {
  const { project, saveProject } = props
  const { stages, substages } = useMasters()
  const tenderingRows = substagesOf(substages, stages, 'tendering')
  const nextStage = 'Under Implementation'
  const table = useSubstages(tenderingRows, props)
  const [techSanctionCost, setTechSanctionCost] = useState(project.techSanctionCost ?? '')
  const [awardedCost, setAwardedCost] = useState(project.awardedCost ?? '')
  const s = useStageStatus()
  const missing = missingMandatory(tenderingRows, table.value).map((name) => `${name} (actual dates)`)
  if (!(Number(techSanctionCost) > 0)) missing.push('Tech. Sanction Cost (₹ Cr)')
  if (!(Number(awardedCost) > 0)) missing.push('Awarded Cost (₹ Cr)')
  const canAdvance = missing.length === 0

  const save = async () => {
    await table.save()
    await saveProject({ techSanctionCost, awardedCost })
  }

  // These rows also take a cost
  const costInputs = {
    'Tech. Sanction obtained': { label: 'Tech. Sanction Cost (₹ Cr)', value: techSanctionCost, onChange: setTechSanctionCost, required: true },
    'Award of Contract': { label: 'Awarded Cost (₹ Cr)', value: awardedCost, onChange: setAwardedCost, required: true },
  }

  const mandatoryKeys = MANDATORY_TENDERING.map(nameKey)

  const rows = tenderingRows.map((row) => {
    const canSkip = CAN_BE_NOT_APPLICABLE.some((name) => nameKey(name) === nameKey(row.name))
    const r = {
      ...row,
      isMandatory: mandatoryKeys.includes(nameKey(row.name)),
      notApplicableLabel: canSkip ? 'Not Applicable' : null,
    }
    const cost = costInputs[r.name]
    if (!cost) return r
    return {
      ...r,
      extra: () => (
        <label className="mt-2 block text-[11px] font-semibold text-ink-dim">
          {cost.label} {cost.required && <span className="text-red-500">*</span>}
          <input
            type="number"
            min="0"
            step="0.01"
            value={cost.value}
            onChange={(e) => cost.onChange(e.target.value)}
            disabled={disabled}
            className={`${wbCellInput} mt-1 max-w-[200px]`}
          />
        </label>
      ),
    }
  })

  return (
    <div className="space-y-5">
      <SectionHeader icon={Award} title="Under Tendering / Award of Contract" subtitle="Tender schedule, award of contract and the awarded cost" />
      <Alert type={s.status.type ?? 'info'}>{s.status.text}</Alert>
      <StageDateTable rows={rows} table={table} disabled={disabled} onRevised={s.succeed} />
      <StageFooter
        disabled={disabled}
        isCurrent={isCurrent}
        busy={s.busy}
        canAdvance={canAdvance}
        advanceLabel={`Submit & move to ${nextStage}`}
        advanceHint={`Still required: ${missing.join(', ')}.`}
        onSave={() => s.run(save, 'Tendering details saved.')}
        onAdvance={() =>
          s.run(async () => {
            await table.save()
            await onAdvance('implementation', { techSanctionCost, awardedCost })
          }, `Moved to ${nextStage}.`)
        }
      />
    </div>
  )
}

// ── Stage 4: Project Completion ───────────────────────────────

export function CompletionStage({ project, saveProject, disabled, isCurrent, onAdvance }) {
  const { files, upload } = useProjectFiles()
  const [form, setForm] = useState({
    actualCompletionDate: project.actualCompletionDate ?? '',
    closureCost: project.closureCost ?? '',
  })
  const s = useStageStatus()
  const { stages } = useMasters()
  const done = currentStageKey(project, stages) === 'completion'
  const valid = form.actualCompletionDate && Number(form.closureCost) > 0

  return (
    <div className="space-y-5">
      <SectionHeader icon={ClipboardCheck} title="Project Completion" subtitle="Completion certificate, actual completion date and closure cost" />
      <Alert type={s.status.type ?? 'info'}>{s.status.text}</Alert>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-2 rounded-xl border border-ink/10 bg-ivory p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-dim">Completion Certificate</p>
          <FilePick
            files={files.filter((f) => f.category === 'completion_certificate')}
            disabled={disabled}
            accept=".pdf,.jpg,.jpeg,.png"
            label="Upload certificate"
            onPick={(picked) => upload('completion_certificate', picked)}
          />
        </div>
        <div className="rounded-xl border border-ink/10 bg-ivory p-4">
          <WbField label="Actual Completion Date" required>
            {(id) => (
              <input
                id={id}
                type="date"
                max={todayIso()}
                value={form.actualCompletionDate}
                onChange={(e) => setForm((f) => ({ ...f, actualCompletionDate: e.target.value }))}
                disabled={disabled}
                className={wbInput}
              />
            )}
          </WbField>
        </div>
        <div className="rounded-xl border border-ink/10 bg-ivory p-4">
          <WbField label="Closure Cost (₹ Cr)" required>
            {(id) => (
              <input
                id={id}
                type="number"
                min="0"
                step="0.01"
                value={form.closureCost}
                onChange={(e) => setForm((f) => ({ ...f, closureCost: e.target.value }))}
                disabled={disabled}
                className={wbInput}
              />
            )}
          </WbField>
        </div>
      </div>
      <StageFooter
        disabled={disabled}
        isCurrent={isCurrent && !done}
        busy={s.busy}
        canAdvance={valid}
        advanceLabel="Submit Completion"
        advanceHint="Enter the actual completion date and the closure cost to mark the project completed."
        onSave={() => s.run(() => saveProject(form), 'Completion details saved.')}
        onAdvance={() => s.run(() => onAdvance('completion', { ...form, physicalProgress: 100 }), 'Project marked as completed.')}
      />
    </div>
  )
}