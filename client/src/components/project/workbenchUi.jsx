import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { History, Loader2, Paperclip, Pencil, Trash2, Upload, X } from 'lucide-react'
import { todayIso } from '../../lib/projectWorkflow'
import { formatBytes, useProjectFiles } from './projectFiles'

// Building blocks of the project stage workbench (layout after the
// Sagarmanthan Portal's stage workbench, in ALHW's colours)

export const wbInput =
  'w-full rounded-lg border border-ink/15 bg-slate/40 px-3 py-2 text-sm text-ink placeholder-ink-faint transition-colors focus:border-seal focus:bg-ivory focus:outline-none focus:ring-2 focus:ring-seal/20 disabled:cursor-not-allowed disabled:bg-ink/5 disabled:text-ink-dim'
export const wbCellInput =
  'w-full min-w-[130px] rounded-md border border-ink/15 bg-ivory px-2 py-1.5 text-xs text-ink focus:border-seal focus:outline-none focus:ring-2 focus:ring-seal/20 disabled:cursor-not-allowed disabled:bg-ink/5 disabled:text-ink-dim'
const btnBase = 'inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50'

export function WbButton({ variant = 'primary', size = 'md', className = '', children, ...props }) {
  const variants = {
    primary: 'bg-seal text-cream hover:bg-brown',
    success: 'bg-sea text-white hover:opacity-90',
    secondary: 'border border-ink/15 bg-ivory text-ink hover:bg-slate',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    pillInfo: 'border border-seal/25 bg-seal/10 text-seal hover:bg-seal/15',
    pillSuccess: 'border border-sea/25 bg-sea/10 text-sea hover:bg-sea/15',
    pillDanger: 'border border-red-500/25 bg-red-500/10 text-red-600 hover:bg-red-500/15',
  }
  const sizes = { md: 'px-4 py-2', sm: 'px-2.5 py-1.5 text-[11px]' }
  return (
    <button type="button" {...props} className={`${btnBase} ${variants[variant]} ${sizes[size]} ${className}`}>
      {children}
    </button>
  )
}

export function SectionHeader({ icon: Icon, title, subtitle, actions }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/8 pb-3">
      <div className="flex items-center gap-2.5">
        {Icon && (
          <div className="rounded-lg bg-seal/10 p-2 text-seal">
            <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
          </div>
        )}
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wide text-seal">{title}</h3>
          {subtitle && <p className="text-xs text-ink-faint">{subtitle}</p>}
        </div>
      </div>
      {actions}
    </div>
  )
}

// A labelled control; children gets the input id
export function WbField({ label, required, hint, className = '', children }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-dim">
        {label}
        {required && <span className="ml-0.5 text-red-500" aria-hidden="true">*</span>}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-[11px] text-ink-faint">{hint}</p>}
    </div>
  )
}

export function SelectInput({
  id,
  value,
  onChange,
  options = [],
  disabled,
  placeholder = '-- Select --',
  required,
}) {
  return (
    <select
      id={id}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      required={required}
      className={wbInput}
    >
      <option value="">{placeholder}</option>

      {options.map((option, index) => {
        const optionValue =
          typeof option === 'object'
            ? option.value ?? option.id ?? ''
            : option

        const optionLabel =
          typeof option === 'object'
            ? option.label ?? option.name ?? option.value ?? ''
            : option

        return (
          <option key={`${optionValue}-${index}`} value={String(optionValue)}>
            {String(optionLabel)}
          </option>
        )
      })}
    </select>
  )
}

// Highlighted card for a question or a key input
export const HighlightCard = ({ className = '', children }) => (
  <div className={`space-y-3 rounded-xl border border-amber-300/60 bg-amber-50 p-4 dark:bg-amber-500/10 ${className}`}>{children}</div>
)

export function SubmitBar({ children, note }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-ink/8 pt-4">
      {note && <span className="mr-auto text-xs text-ink-faint">{note}</span>}
      {children}
    </div>
  )
}

// ── Modal ─────────────────────────────────────────────────────

export function Modal({ title, subtitle, onClose, footer, size = 'max-w-lg', children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`w-full ${size} rounded-2xl border border-ink/10 bg-ivory shadow-2xl`}>
        <div className="flex items-start justify-between gap-3 border-b border-ink/10 px-5 py-4">
          <div>
            <h3 className="text-sm font-bold text-ink">{title}</h3>
            {subtitle && <p className="mt-1 text-xs text-ink-faint">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-faint hover:bg-slate hover:text-ink">
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-ink/10 px-5 py-4">{footer}</div>}
      </div>
    </div>,
    document.body
  )
}

// ── Confirm dialog (in place of window.confirm) ───────────────

// A destructive action to confirm. Focus starts on Cancel, so Enter does not delete.
export function ConfirmDialog({ title, subtitle, confirmLabel = 'Delete', onConfirm, onClose, children }) {
  return (
    <Modal
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <>
          <WbButton variant="secondary" onClick={onClose} autoFocus>
            Cancel
          </WbButton>
          <WbButton variant="danger" onClick={onConfirm}>
            <Trash2 size={13} aria-hidden="true" /> {confirmLabel}
          </WbButton>
        </>
      }
    >
      {children}
    </Modal>
  )
}

// ── Simple table (stage tables, modal history) ────────────────

export function WbTable({ columns, rows, empty = 'No records yet.', rowKey = (r, i) => r.id ?? i }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-ink/10">
      <table className="min-w-full text-xs">
        <thead>
          <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-cream" style={{ background: 'linear-gradient(90deg, var(--color-brown) 0%, var(--color-brown-deep) 100%)' }}>
            {columns.map((c) => (
              <th key={c.key} className={`whitespace-nowrap px-3 py-2.5 ${c.align === 'right' ? 'text-right' : ''}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/8">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-ink-faint">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((r, i) => (
              <tr key={rowKey(r, i)} className={`align-top ${i % 2 ? 'bg-slate/30' : 'bg-ivory'}`}>
                {columns.map((c) => (
                  <td key={c.key} className={`px-3 py-2.5 text-ink-dim ${c.align === 'right' ? 'text-right' : ''}`}>
                    {c.render ? c.render(r, i) : (r[c.key] ?? '-')}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}

// ── Uploaded files ────────────────────────────────────────────
//
// Lists files already uploaded (each opens on click) and uploads new ones:
// onPick(File[]) uploads them and may throw, which is shown here.

export function FilePick({ files = [], onPick, accept, disabled, label = 'Upload', multiple = false }) {
  const id = useId()
  const { open, remove } = useProjectFiles()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (fn) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1.5">
      {!disabled && (
        <label
          htmlFor={id}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-seal/25 bg-seal/10 px-2.5 py-1.5 text-[11px] font-semibold text-seal hover:bg-seal/15 ${
            busy ? 'pointer-events-none opacity-60' : ''
          }`}
        >
          {busy ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Upload size={12} aria-hidden="true" />}
          {busy ? 'Working…' : label}
        </label>
      )}
      <input
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled || busy}
        className="sr-only"
        onChange={(e) => {
          const picked = [...e.target.files]
          e.target.value = ''
          if (picked.length) run(() => onPick(picked))
        }}
      />
      {files.length > 0 && (
        <ul className="space-y-0.5">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-1 text-[11px] text-ink-dim">
              <Paperclip size={11} className="shrink-0" aria-hidden="true" />
              <button type="button" onClick={() => run(() => open(f))} className="max-w-[180px] truncate text-left text-seal hover:underline" title={`${f.originalName} (${formatBytes(f.sizeBytes)})`}>
                {f.originalName}
              </button>
              {!disabled && (
                <button type="button" onClick={() => run(() => remove(f))} className="rounded p-0.5 text-red-600 hover:bg-red-500/10" aria-label={`Remove ${f.originalName}`}>
                  <X size={11} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-[11px] font-semibold text-red-600">{error}</p>}
    </div>
  )
}

// ── Sub-stage date table (planned / actual) ───────────────────
//
// value: { [rowKey]: { plannedStart, plannedEnd, actualStart, actualEnd, notApplicable } }
// saved: the same, as last saved. A saved planned date is read-only: it changes
// with onRevise(row); onHistory(row) shows its changes.
// Each row's documents are uploaded files of category "substage".

export function SubStageTable({
  rows,
  value = {},
  saved = {},
  onChange,
  onRevise,
  onHistory,
  disabled,
}) {
  const { files, upload } = useProjectFiles()

  // Use database sub-stage ID as the identity
  const rowValue = (id) => value[String(id)] ?? {}

  const setRow = (id, changes) => {
    const key = String(id)

    onChange({
      ...value,
      [key]: {
        ...rowValue(key),
        ...changes,
      },
    })
  }

  const dateCell = (row, field, extra = {}) => {
    const id = String(row.id)
    const v = rowValue(id)

    return (
      <input
        type="date"
        aria-label={`${row.name} ${field}`}
        value={v[field] ?? ''}
        onChange={(e) => setRow(id, { [field]: e.target.value })}
        disabled={disabled || v.notApplicable || extra.disabled}
        min={extra.min}
        max={extra.max}
        className={wbCellInput}
      />
    )
  }

  const th =
    'border-l border-cream/15 px-3 py-2 text-center font-semibold first:border-l-0'

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-ink/10">
        <table className="min-w-full text-xs">
          <thead
            className="text-[11px] uppercase tracking-wider text-cream"
            style={{
              background:
                'linear-gradient(90deg, var(--color-brown) 0%, var(--color-brown-deep) 100%)',
            }}
          >
            <tr>
              <th rowSpan={2} className={`${th} text-left`}>
                Sub-Stages
              </th>
              <th colSpan={3} className={th}>
                Planned Date
              </th>
              <th colSpan={2} className={th}>
                Actual Date
              </th>
            </tr>

            <tr className="text-[10px]">
              {['Start Date', 'End Date', 'Revision', 'Start Date', 'End Date'].map(
                (h, i) => (
                  <th key={i} className={th}>
                    {h}
                  </th>
                )
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-ink/8">
            {rows.map((row, i) => {
              const id = String(row.id)
              const v = rowValue(id)
              const planned = saved[id] ?? {}
              const hasPlanned = !!(
                planned.plannedStart || planned.plannedEnd
              )

              return (
                <tr
                  key={row.id}
                  className={`align-top ${i % 2 ? 'bg-slate/30' : 'bg-ivory'}`}
                >
                  <td className="min-w-[210px] px-3 py-3">
                    <p className="font-semibold text-ink">
                      {row.name}
                      {row.isMandatory && <span className="ml-0.5 text-red-500" title="Actual dates are required">*</span>}
                    </p>

                    {row.notApplicableLabel && (
                      <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-dim">
                        <input
                          type="checkbox"
                          checked={!!v.notApplicable}
                          disabled={disabled}
                          onChange={(e) =>
                            setRow(id, {
                              notApplicable: e.target.checked,
                            })
                          }
                          className="accent-seal"
                        />
                        {row.notApplicableLabel}
                      </label>
                    )}

                    <div className="mt-2 border-t border-ink/8 pt-2">
                      <FilePick
                        files={files.filter(
                          (f) =>
                            f.category === 'substage' &&
                            Number(f.substageId) === Number(row.id)
                        )}
                        disabled={disabled || v.notApplicable}
                        label="Upload document"
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
                        onPick={(picked) =>
                          upload('substage', picked, {
                            substage: row.id,
                          })
                        }
                      />
                    </div>

                    {row.extra?.(v, (changes) => setRow(id, changes))}
                  </td>

                  <td className="px-2 py-3">
                    {dateCell(row, 'plannedStart', {
                      disabled: !!planned.plannedStart,
                    })}
                  </td>

                  <td className="px-2 py-3">
                    {dateCell(row, 'plannedEnd', {
                      min: v.plannedStart,
                      disabled: !!planned.plannedEnd,
                    })}
                  </td>

                  <td className="px-2 py-3">
                    <div className="flex justify-center gap-1.5">
                      {!disabled && (
                        <WbButton
                          variant="pillInfo"
                          size="sm"
                          disabled={v.notApplicable || !hasPlanned}
                          title={
                            hasPlanned
                              ? undefined
                              : 'Save the planned dates first'
                          }
                          onClick={() => onRevise(row)}
                          aria-label={`Revise planned dates of ${row.name}`}
                        >
                          <Pencil size={11} aria-hidden="true" /> Revise
                        </WbButton>
                      )}

                      <WbButton
                        variant="pillSuccess"
                        size="sm"
                        onClick={() => onHistory(row)}
                        aria-label={`Planned date history of ${row.name}`}
                      >
                        <History size={11} aria-hidden="true" /> History
                      </WbButton>
                    </div>
                  </td>

                  <td className="px-2 py-3">
                    {dateCell(row, 'actualStart', { max: todayIso() })}
                  </td>

                  <td className="px-2 py-3">
                    {dateCell(row, 'actualEnd', {
                      min: v.actualStart,
                      max: todayIso(),
                    })}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}


// Edit and delete buttons of a table row
export const RowActions = ({ disabled, onEdit, onDelete }) =>
  disabled ? null : (
    <div className="flex gap-1">
      {onEdit && (
        <button type="button" onClick={onEdit} className="rounded p-1 text-amber-700 hover:bg-amber-500/10" aria-label="Edit">
          <Pencil size={13} />
        </button>
      )}
      <button type="button" onClick={onDelete} className="rounded p-1 text-red-600 hover:bg-red-500/10" aria-label="Delete">
        <Trash2 size={13} />
      </button>
    </div>
  )