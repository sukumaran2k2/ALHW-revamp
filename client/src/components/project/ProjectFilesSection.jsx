import { useEffect, useState } from 'react'
import { FileText, ImageIcon, Loader2, Plus } from 'lucide-react'
import { Alert } from '../ui'
import { formatDate, formatDateTime } from '../../lib/format'
import { scanFile } from '../../api/projects'
import { formatBytes, rowCode, useProjectFiles } from './projectFiles'
import { FilePick, Modal, RowActions, SectionHeader, WbButton, WbField, WbTable, wbInput } from './workbenchUi'

function Documents({ disabled }) {
  const { files, upload, open, remove } = useProjectFiles()
  const documents = files.filter((f) => f.category === 'document')
  const [adding, setAdding] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const close = () => {
    setAdding(null)
    setError('')
  }
  const run = async (fn) => {
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e.message)
    }
  }
  const submit = async () => {
  setError('')
  if (!adding.name.trim()) return setError('Document Name is required.')
  if (!adding.file) return setError('Choose the document to upload.')
  setBusy(true)
  try {
    await scanFile(adding.file) // throws if ClamAV finds a threat
    await upload('document', [adding.file], { title: adding.name.trim() })
    close()
  } catch (e) {
    setError(e.message)
  } finally {
    setBusy(false)
  }
   }
  return (
    <div className="space-y-4">
      <SectionHeader
        icon={FileText}
        title="Project Documents"
        subtitle="Agreements, reports and other project documents"
        actions={!disabled && <WbButton onClick={() => setAdding({ name: '', file: null })}><Plus size={13} aria-hidden="true" /> Add Document</WbButton>}
      />
      {!adding && <Alert type="error">{error}</Alert>}
      <WbTable
        rows={documents}
        empty="No documents added yet."
        columns={[
          { key: 'sl', label: 'Sl. No.', render: (_, i) => i + 1 },
          { key: 'id', label: 'Document ID', render: (r) => <span className="font-mono">{r.pending ? '-' : rowCode('DOC', r.id)}</span> },
          { key: 'title', label: 'Document Name', render: (r) => <span className="text-ink">{r.title}</span> },
          {
            key: 'file',
            label: 'File',
            render: (r) => (
              <button type="button" onClick={() => run(() => open(r))} className="text-left text-seal hover:underline">
                {r.originalName} <span className="text-ink-faint">({formatBytes(r.sizeBytes)})</span>
              </button>
            ),
          },
          { key: 'at', label: 'Added On', render: (r) => formatDateTime(r.createdAt) },
          { key: 'by', label: 'Added By', render: (r) => r.user?.userName ?? '-' },
          { key: 'a', label: 'Action', render: (r) => <RowActions disabled={disabled} onDelete={() => run(() => remove(r))} /> },
        ]}
      />
      {adding && (
        <Modal
          title="Add Document"
          onClose={close}
          footer={
            <>
              <WbButton variant="secondary" onClick={close}>Cancel</WbButton>
              <WbButton variant="success" onClick={submit} disabled={busy}>{busy ? 'Uploading…' : 'Submit'}</WbButton>
            </>
          }
        >
          <WbField label="Document Name" required>
            {(id) => <input id={id} value={adding.name} maxLength={200} onChange={(e) => setAdding({ ...adding, name: e.target.value })} className={wbInput} />}
          </WbField>
          <WbField label="Upload Document" required hint="PDF, Word, Excel or image, up to 10 MB">
            {(id) => (
              <input
                id={id}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
                onChange={(e) => setAdding({ ...adding, file: e.target.files[0] ?? null })}
                className="block w-full text-xs text-ink-dim file:mr-3 file:rounded-md file:border-0 file:bg-seal/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-seal"
              />
            )}
          </WbField>
          {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
        </Modal>
      )}
    </div>
  )
}

// A site image, fetched with the signed-in request and shown from memory
function SiteImage({ file }) {
  const { blob } = useProjectFiles()
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let objectUrl = null
    let cancelled = false
    blob(file)
      .then((b) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(b)
        setUrl(objectUrl)
      })
      .catch(() => {})
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [blob, file])
  return url ? (
    <img src={url} alt={file.originalName} className="h-28 w-full rounded-lg object-cover" />
  ) : (
    <div className="flex h-28 w-full items-center justify-center rounded-lg bg-slate/60">
      <Loader2 size={18} className="animate-spin text-ink-faint" aria-hidden="true" />
    </div>
  )
}

function Images({ disabled }) {
  const { files, upload, open, remove } = useProjectFiles()
  const images = files.filter((f) => f.category === 'image')
  const [error, setError] = useState('')
  const run = async (fn) => {
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <div className="space-y-4">
      <SectionHeader icon={ImageIcon} title="Project Site Images" subtitle="Photographs of the work at site (JPG, PNG or WebP, up to 10 MB each)" />
      <FilePick disabled={disabled} multiple accept=".jpg,.jpeg,.png,.webp" label="Upload images" onPick={(picked) => upload('image', picked)} />
      <Alert type="error">{error}</Alert>
      {images.length === 0 ? (
        <p className="rounded-lg border border-dashed border-ink/15 px-3 py-6 text-center text-xs text-ink-faint">No images uploaded yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {images.map((img) => (
            <li key={img.id} className="flex flex-col gap-1.5 rounded-xl border border-ink/10 bg-slate/40 p-2">
              <button type="button" onClick={() => run(() => open(img))} title={`Download ${img.originalName}`}>
                <SiteImage file={img} />
              </button>
              <span className="truncate text-[11px] text-ink-dim" title={img.originalName}>{img.originalName}</span>
              <div className="flex items-center justify-between text-[10px] text-ink-faint">
                <span>{formatDate(img.createdAt)}</span>
                {!disabled && (
                  <button type="button" onClick={() => run(() => remove(img))} className="font-medium text-red-600 hover:underline">
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Documents and site images of the project. Uploads and removals are saved at
// once, or with the project while it is being added.
export default function ProjectFilesSection({ disabled }) {
  return (
    <div className="space-y-8">
      <Documents disabled={disabled} />
      <Images disabled={disabled} />
    </div>
  )
}
