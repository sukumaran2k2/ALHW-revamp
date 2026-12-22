import { useState } from 'react'
import { Building2, ChevronLeft, ChevronRight, FileText, History, Landmark, MapPin, Pencil, Save } from 'lucide-react'
import { Alert } from '../ui'
import { formatCrore } from '../../lib/projectStatus'
import { formatDateTime } from '../../lib/format'
import { reviseProjectCost } from '../../api/projects'
import { useMasters, withCurrent } from '../../stores/useMasterStore'
import ProjectFilesSection from './ProjectFilesSection'
import { Modal, SectionHeader, SelectInput, SubmitBar, WbButton, WbField, WbTable, wbInput } from './workbenchUi'

const SECTIONS = [
  { key: 'general', label: 'General Details', icon: Building2 },
  { key: 'funding', label: 'Funding & Department', icon: Landmark },
  { key: 'location', label: 'Location & Schedule', icon: MapPin },
  { key: 'files', label: 'Documents & Images', icon: FileText },
]

// Required fields of the old portal's form, by section. List each field once, under
// the section that shows it: its error opens that section.
const REQUIRED = {
  general: {
    name: 'Project Name',
    referenceNumber: 'Project Reference Number',
    cost: 'Project Cost',
    expectedStartDate: 'Expected Start Date',
    expectedEndDate: 'Expected End Date',
    brief: 'Project Brief',
  },
  funding: { fundingCategory: 'Funding Agency Category', plan: 'Plan', division: 'Division', department: 'Department' },
  location: {
    islandGroup: 'Island Group',
    island: 'Island',
    latitude: 'Latitude',
    longitude: 'Longitude',
  },
}

// Fields of the form, all stored on the project
const FIELDS = [
  'name',
  'cost',
  'criticality',
  'remarks',
  'referenceNumber',
  'brief',
  'fundingCategory',
  'fundingAgency',
  'plan',
  'division',
  'department',
  'islandGroup',
  'island',
  'latitude',
  'longitude',
  'expectedStartDate',
  'expectedEndDate',
]

const toForm = (project) => ({
  ...Object.fromEntries(FIELDS.map((key) => [key, project[key] ?? ''])),
  criticality: project.criticality ?? 'Not Available',
  // Projects entered before the Island field have only the free-text location
  island: project.island ?? '',
})

function validate(form) {
  const errors = {}
  for (const [section, fields] of Object.entries(REQUIRED)) {
    for (const [key, label] of Object.entries(fields)) {
      if (String(form[key] ?? '').trim() === '') errors[key] = { section, text: `${label} is required.` }
    }
  }
  if (form.cost !== '' && !(Number(form.cost) > 0)) errors.cost = { section: 'general', text: 'Project Cost must be more than 0.' }
  const lat = Number(form.latitude)
  const lng = Number(form.longitude)
  if (form.latitude !== '' && !(lat >= -90 && lat <= 90)) errors.latitude = { section: 'location', text: 'Latitude must be between -90 and 90.' }
  if (form.longitude !== '' && !(lng >= -180 && lng <= 180)) errors.longitude = { section: 'location', text: 'Longitude must be between -180 and 180.' }
  if (form.expectedStartDate && form.expectedEndDate && form.expectedEndDate < form.expectedStartDate) {
    errors.expectedEndDate = { section: 'general', text: 'Expected End Date cannot be before the Expected Start Date.' }
  }
  return errors
}

function CostRevisionModals({ mode, cost, revisions, onRevise, onClose }) {
  const [form, setForm] = useState({ cost: '', remarks: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (mode === 'history') {
    return (
      <Modal title="Cost revision history" onClose={onClose} size="max-w-2xl" footer={<WbButton variant="secondary" onClick={onClose}>Close</WbButton>}>
        <WbTable
          columns={[
            { key: 'sl', label: 'Sl. No.', render: (_, i) => i + 1 },
            { key: 'previous', label: 'Previous Cost (₹ Cr)', render: (r) => formatCrore(r.previousCost) },
            { key: 'cost', label: 'Revised Cost (₹ Cr)', render: (r) => formatCrore(r.revisedCost) },
            { key: 'remarks', label: 'Remarks' },
            { key: 'at', label: 'Revised On', render: (r) => formatDateTime(r.createdAt) },
            { key: 'by', label: 'Revised By', render: (r) => r.user?.userName ?? '-' },
          ]}
          rows={revisions}
          empty="The cost has not been revised."
        />
      </Modal>
    )
  }
  const save = async () => {
    if (!(Number(form.cost) > 0)) return setError('Give the revised cost (more than 0).')
    if (!form.remarks.trim()) return setError('Give a remark for the revision.')
    setBusy(true)
    try {
      await onRevise({ cost: Number(form.cost), remarks: form.remarks.trim() })
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Revise Cost"
      subtitle={`Current cost: ${formatCrore(cost)} Cr`}
      onClose={onClose}
      footer={
        <>
          <WbButton variant="secondary" onClick={onClose}>Cancel</WbButton>
          <WbButton variant="success" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Revise'}</WbButton>
        </>
      }
    >
      <WbField label="Revised Cost (₹ Cr)" required>
        {(id) => <input id={id} type="number" min="0" step="0.01" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} className={wbInput} />}
      </WbField>
      <WbField label="Remarks" required>
        {(id) => <input id={id} value={form.remarks} maxLength={300} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={wbInput} />}
      </WbField>
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
    </Modal>
  )
}

// The Project Details form. Without a project it is the form for a new one:
// each section is checked before the next opens, and the last one submits.
export default function DetailsStage({ project, records, updateRecords, saveProject, onSaved, disabled }) {
  const isNew = !project
  const [form, setForm] = useState(() => toForm(project ?? {}))
  const [section, setSection] = useState('general')
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState({ type: null, text: '' })
  const [saving, setSaving] = useState(false)
  const [costModal, setCostModal] = useState(null)
  const masters = useMasters()

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }))
  const onInput = (key) => (e) => set(key)(e.target.value)
  const err = (key) => errors[key] && <p className="mt-1 text-[11px] font-semibold text-red-600">{errors[key].text}</p>
  const sectionErrors = (key) => Object.values(errors).filter((e) => e.section === key).length
  const idx = SECTIONS.findIndex((s) => s.key === section)

  // Shows the problems found and opens the first section that has one; true when there are none
  const passes = (found, purpose) => {
    setErrors(found)
    const first = Object.values(found)[0]
    if (first) {
      setSection(first.section)
      setStatus({ type: 'error', text: `Please correct ${Object.keys(found).length} field(s) before ${purpose}.` })
    }
    return !first
  }

  const goTo = (target) => {
    if (isNew && target > idx) {
      const before = SECTIONS.slice(0, target).map((s) => s.key)
      const found = Object.fromEntries(Object.entries(validate(form)).filter(([, e]) => before.includes(e.section)))
      if (!passes(found, 'going to the next section')) return
      setStatus({ type: null, text: '' })
    }
    setSection(SECTIONS[target].key)
  }

  const save = async () => {
    if (!passes(validate(form), 'saving')) return
    setSaving(true)
    setStatus({ type: null, text: '' })
    try {
      // location is the older free-text place; it follows the island
      await saveProject({ ...form, name: form.name.trim() })
      setStatus({ type: 'success', text: 'Project details saved.' })
    } catch (e) {
      setStatus({ type: 'error', text: e.message })
    } finally {
      setSaving(false)
    }
  }

  // Errors stay in the modal; success closes it
  const revise = async (revision) => {
    const { project: saved, costRevisions } = await reviseProjectCost(project.id, revision)
    onSaved(saved)
    updateRecords({ costRevisions })
    set('cost')(saved.cost)
    setCostModal(null)
    setStatus({ type: 'success', text: 'Project cost revised.' })
  }

  return (
    <div className="space-y-5">
      <Alert type={status.type ?? 'info'}>{status.text}</Alert>
      {masters.error && <Alert type="error">Could not load the choice lists: {masters.error}</Alert>}

      <div role="tablist" aria-label="Project details sections" className="flex overflow-x-auto overflow-y-hidden border-b border-ink/10">
        {SECTIONS.map((s, i) => {
          const active = s.key === section
          const count = sectionErrors(s.key)
          return (
            <button
              key={s.key}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => goTo(i)}
              className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider ${
                count ? 'border-red-500 text-red-600' : active ? 'rounded-t-lg border-seal bg-seal/10 text-seal' : 'border-transparent text-ink-faint hover:text-ink'
              }`}
            >
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${active ? 'bg-seal text-cream' : 'bg-ink/10'}`}>{`0${i + 1}`}</span>
              {s.label}
              {count > 0 && <span className="rounded-full bg-red-600 px-1.5 text-[9px] text-white">{count}</span>}
            </button>
          )
        })}
      </div>

      {section === 'general' && (
        <div className="space-y-4">
          <SectionHeader icon={Building2} title="General Details" subtitle="Name, reference, cost and scope of the project" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <WbField label="Project Name" required className="md:col-span-2">
              {(id) => (
                <>
                  <textarea id={id} rows={2} value={form.name} onChange={onInput('name')} maxLength={500} disabled={disabled} className={wbInput} />
                  {err('name')}
                </>
              )}
            </WbField>
            <WbField label={<>Project Reference Number</>} required>
              {(id) => (
                <>
                  <input id={id} value={form.referenceNumber} onChange={onInput('referenceNumber')} maxLength={100} disabled={disabled} className={wbInput} />
                  {err('referenceNumber')}
                </>
              )}
            </WbField>
            <WbField label="Project Cost (₹ Cr)" required hint={isNew ? undefined : 'Change an approved cost with Revise, so the change is recorded.'}>
              {(id) => (
                <>
                  <div className="flex gap-2">
                    <input id={id} type="number" min="0" step="0.01" value={form.cost} onChange={onInput('cost')} disabled={disabled} className={wbInput} />
                    {!isNew && (
                      <>
                        <WbButton variant="pillInfo" size="sm" disabled={disabled} onClick={() => setCostModal('revise')}>
                          <Pencil size={11} aria-hidden="true" /> Revise
                        </WbButton>
                        <WbButton variant="pillSuccess" size="sm" onClick={() => setCostModal('history')}>
                          <History size={11} aria-hidden="true" /> History
                        </WbButton>
                      </>
                    )}
                  </div>
                  {err('cost')}
                </>
              )}
            </WbField>
                        <WbField label="Expected Start Date" required>
              {(id) => (
                <>
                  <input id={id} type="date" value={form.expectedStartDate} onChange={onInput('expectedStartDate')} disabled={disabled} className={wbInput} />
                  {err('expectedStartDate')}
                </>
              )}
            </WbField>
            <WbField label="Expected End Date" required>
              {(id) => (
                <>
                  <input id={id} type="date" min={form.expectedStartDate || undefined} value={form.expectedEndDate} onChange={onInput('expectedEndDate')} disabled={disabled} className={wbInput} />
                  {err('expectedEndDate')}
                </>
              )}
            </WbField>
            <WbField label="Criticality" required>
              {(id) => <SelectInput id={id} value={form.criticality} onChange={set('criticality')} options={withCurrent(masters.criticalities, form.criticality)} disabled={disabled} />}
            </WbField>
            <WbField label="Remarks">
              {(id) => <input id={id} value={form.remarks} onChange={onInput('remarks')} maxLength={1000} disabled={disabled} className={wbInput} />}
            </WbField>
            <WbField label={<>Project Brief</>} required className="md:col-span-2">
              {(id) => (
                <>
                  <textarea id={id} rows={3} value={form.brief} onChange={onInput('brief')} maxLength={2000} disabled={disabled} className={wbInput} />
                  {err('brief')}
                </>
              )}
            </WbField>
           
          </div>
        </div>
      )}

            {section === 'funding' && (
            <div className="space-y-4">
              <SectionHeader icon={Landmark} title="Funding & Department" subtitle="Who funds the project and under which plan" />
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <WbField label="Funding Agency Category" required>
                  {(id) => (
                    <>
                      <SelectInput
                        id={id}
                        value={form.fundingCategory}
                        onChange={(v) => setForm((f) => ({ ...f, fundingCategory: v, fundingAgency: '' }))}
                        options={withCurrent(masters.fundingCategories, form.fundingCategory)}
                        disabled={disabled}
                      />
                      {err('fundingCategory')}
                    </>
                  )}
                </WbField>
                <WbField label="Funding Agency">
                  {(id) => (
                    <SelectInput
                      id={id}
                      value={form.fundingAgency}
                      onChange={set('fundingAgency')}
                      options={withCurrent(
                        (masters.fundingAgencyList ?? []).filter((a) => a.category === form.fundingCategory).map((a) => a.name),
                        form.fundingAgency
                      )}
                      placeholder="-- Select Funding Agency --"
                      disabled={disabled || !form.fundingCategory}
                    />
                  )}
                </WbField>
                {[
                  ['plan', 'Plan', masters.plans],
                  ['division', 'Division', masters.divisions],
                  ['department', 'Department', masters.departments],
                ].map(([key, label, options]) => (
                  <WbField key={key} label={label} required>
                    {(id) => (
                      <>
                        <SelectInput id={id} value={form[key]} onChange={set(key)} options={withCurrent(options, form[key])} disabled={disabled} />
                        {err(key)}
                      </>
                    )}
                  </WbField>
                ))}
              </div>
            </div>
          )}

      {section === 'location' && (
        <div className="space-y-4">
          <SectionHeader icon={MapPin} title="Location & Schedule" subtitle="Where the work is and when it is expected to run" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <WbField label={<>Island Group</>} required>
              {(id) => (
                <>
                  <SelectInput id={id} value={form.islandGroup} onChange={set('islandGroup')} options={withCurrent(masters.islandGroups, form.islandGroup)} disabled={disabled} />
                  {err('islandGroup')}
                </>
              )}
            </WbField>
            <WbField label={<>Island</>} required>
              {(id) => (
                <>
                  <SelectInput id={id} value={form.island} onChange={set('island')} options={withCurrent(masters.islands, form.island)} disabled={disabled} />
                  {err('island')}
                </>
              )}
            </WbField>
            <WbField label={<>Latitude</>} required>
              {(id) => (
                <>
                  <input id={id} type="number" step="0.000001" min="-90" max="90" value={form.latitude} onChange={onInput('latitude')} disabled={disabled} className={wbInput} />
                  {err('latitude')}
                </>
              )}
            </WbField>
            <WbField label={<>Longitude</>} required>
              {(id) => (
                <>
                  <input id={id} type="number" step="0.000001" min="-180" max="180" value={form.longitude} onChange={onInput('longitude')} disabled={disabled} className={wbInput} />
                  {err('longitude')}
                </>
              )}
            </WbField>
           
          </div>
        </div>
      )}

      {section === 'files' && <ProjectFilesSection disabled={disabled} />}

      <SubmitBar>
        {idx > 0 && (
          <WbButton variant="secondary" onClick={() => goTo(idx - 1)} className="mr-auto">
            <ChevronLeft size={13} aria-hidden="true" /> Previous: {SECTIONS[idx - 1].label}
          </WbButton>
        )}
        {idx < SECTIONS.length - 1 && (
          <WbButton variant="secondary" onClick={() => goTo(idx + 1)}>
            Next: {SECTIONS[idx + 1].label} <ChevronRight size={13} aria-hidden="true" />
          </WbButton>
        )}
        {!disabled && (!isNew || idx === SECTIONS.length - 1) && (
          <WbButton variant="success" onClick={save} disabled={saving}>
            <Save size={13} aria-hidden="true" /> {saving ? 'Saving…' : isNew ? 'Create Project' : 'Update Project Details'}
          </WbButton>
        )}
      </SubmitBar>

      {costModal && (
        <CostRevisionModals mode={costModal} cost={form.cost} revisions={records.costRevisions ?? []} onRevise={revise} onClose={() => setCostModal(null)} />
      )}
    </div>
  )
}