import { Fragment, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays, Camera, ChevronRight, Download, FileText, Layers, Loader2, MapPin, Pencil } from 'lucide-react'
import { downloadProjectFile, getProject, getProjectRecords } from '../api/projects'
import { Alert, StatusBadge } from '../components/ui'
import { useMasters } from '../stores/useMasterStore'
import { saveBlob } from '../lib/download'
import { formatDate } from '../lib/format'
import { isDropped } from '../lib/projectActive'
import { formatCrore, projectStatus } from '../lib/projectStatus'
import { currentStageKey, todayIso } from '../lib/projectWorkflow'

const TABS = [
  { key: 'planning', label: 'Planning & Sanctioning', stageName: 'Project Planning' },
  { key: 'tendering', label: 'Under Tendering', stageName: 'Under Tendering' },
  { key: 'implementation', label: 'Under Implementation' },
  { key: 'completion', label: 'Completed' },
]

const STATUS = {
  onTime: { label: 'On Time', dot: 'bg-emerald-500' },
  delayed: { label: 'Delayed', dot: 'bg-red-500' },
  na: { label: 'Not Applicable', dot: 'bg-blue-500' },
  pending: { label: 'Pending', dot: 'bg-gray-400' },
}

const isEmpty = (v) => v === null || v === undefined || v === ''
const text = (v) => (isEmpty(v) ? '-' : v)
const date = (v) => (isEmpty(v) ? '-' : formatDate(v))
const money = (v) => (isEmpty(v) ? '-' : formatCrore(v))
const percent = (v) => (isEmpty(v) ? '-' : `${v}%`)
const day = (v) => (v ? String(v).slice(0, 10) : '')

// Compares the actual end date (or today, while open) with the planned end date
function substageStatus(row) {
  if (row.notApplicable) return 'na'
  const planned = day(row.plannedEnd)
  const actual = day(row.actualEnd)
  if (planned && (actual || todayIso()) > planned) return 'delayed'
  return actual ? 'onTime' : 'pending'
}

const HEADER_BG = { background: 'linear-gradient(120deg, var(--color-brown) 0%, var(--color-brown-deep) 100%)' }

function Card({ icon: Icon, title, className = '', children }) {
  return (
    <div className={`flex flex-col overflow-hidden rounded-xl border border-ink/10 bg-ivory shadow-sm ${className}`}>
      <h2 className="flex items-center gap-2 px-3 py-2 text-xs font-bold uppercase tracking-wider text-white" style={HEADER_BG}>
        <Icon size={14} aria-hidden="true" /> {title}
      </h2>
      <div className="flex-1 p-3">{children}</div>
    </div>
  )
}

const Tile = ({ label, value }) => (
  <div className="rounded-lg border border-ink/10 bg-ivory px-3 py-1.5">
    <dt className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">{label}</dt>
    <dd className="break-words text-sm font-semibold text-ink">{value}</dd>
  </div>
)

const Empty = ({ children }) => (
  <p className="rounded-lg border border-dashed border-ink/15 px-3 py-3 text-center text-xs text-ink-faint">{children}</p>
)

function LocationMap({ latitude, longitude }) {
  const lat = Number(latitude)
  const lng = Number(longitude)
  if (isEmpty(latitude) || isEmpty(longitude) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return <Empty>No map location for this project.</Empty>
  }
  const d = 0.05
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`
  return <iframe title="Project location" src={src} loading="lazy" className="h-36 w-full rounded-lg border border-ink/10" />
}

// A site image, fetched with the signed-in request and shown from memory
function Photo({ projectId, file, onOpen }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let objectUrl = null
    let cancelled = false
    downloadProjectFile(projectId, file.id)
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch(() => {})
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [projectId, file.id])

  return (
    <button type="button" onClick={() => onOpen(file)} title={`Download ${file.originalName}`} className="block w-full">
      {url ? (
        <img src={url} alt={file.originalName} className="h-24 w-full rounded-lg object-cover" />
      ) : (
        <span className="flex h-24 items-center justify-center rounded-lg bg-slate/60 text-xs text-ink-faint">{file.originalName}</span>
      )}
    </button>
  )
}

function DateCard({ index, title, status, lines }) {
  return (
    <li className="relative pt-8">
      <span className="absolute left-0 right-0 top-3 h-0.5 bg-seal/30" aria-hidden="true" />
      <span className="absolute left-1/2 top-0 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border-2 border-seal bg-ivory text-[11px] font-bold text-seal">
        {index}
      </span>
      <div className="mx-1 h-full rounded-lg border border-ink/10 bg-slate/30 p-2 text-center">
        <p className="border-b border-ink/10 pb-1 text-xs font-bold text-ink">{title}</p>
        {lines.map(([label, value]) => (
          <p key={label} className="mt-1 text-[11px] text-ink-faint">
            {label}
            <span className="block font-semibold text-ink">{value}</span>
          </p>
        ))}
        {status && (
          <p className="mt-1 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-ink-dim">
            <span className={`h-2 w-2 rounded-full ${STATUS[status].dot}`} aria-hidden="true" /> {STATUS[status].label}
          </p>
        )}
      </div>
    </li>
  )
}

const range = (start, end) => (start || end ? `${date(start)} – ${date(end)}` : '-')

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// Status of one stage for payment, from its dates
function milestoneStageStatus(stage) {
  const target = day(stage.targetEnd)
  const actual = day(stage.actualEnd)
  if (actual) return target && actual > target ? 'Completed late' : 'Completed'
  if (target && todayIso() > target) return 'Delayed'
  return stage.actualStart ? 'In progress' : 'Not started'
}

function SimpleTable({ headings, children }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-ink/10">
      <table className="min-w-full text-xs">
        <thead className="text-left text-[11px] uppercase tracking-wider text-white" style={HEADER_BG}>
          <tr>
            {headings.map((h) => (
              <th key={h} className="whitespace-nowrap px-3 py-2">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/8">{children}</tbody>
      </table>
    </div>
  )
}

const td = 'px-3 py-2 text-ink-dim'

function Implementation({ milestones = [], expenditures = [] }) {
  const rows = [...expenditures].sort(
    (a, b) => String(b.financialYear).localeCompare(String(a.financialYear)) || ((Number(b.month) + 8) % 12) - ((Number(a.month) + 8) % 12)
  )
  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-seal">Milestones</h3>
        {milestones.length ? (
          <SimpleTable headings={['Milestone / Stage for payment', 'Weightage (%)', 'Target Start', 'Target End', 'Actual Start', 'Actual End', 'Status']}>
            {milestones.map((m, i) => (
              <Fragment key={m.id}>
                <tr className="bg-slate/40">
                  <td className="px-3 py-2 font-bold text-ink">M{i + 1}. {m.milestoneName}</td>
                  <td className="px-3 py-2 font-bold text-ink">{Number(m.weightage).toFixed(2)}</td>
                  <td className={td} colSpan={5}>{m.stages?.length ? '' : 'No stages added'}</td>
                </tr>
                {(m.stages ?? []).map((st) => (
                  <tr key={st.id}>
                    <td className="py-2 pl-8 pr-3 text-ink">{st.milestoneSubStageName}</td>
                    <td className={td}>{Number(st.weightage).toFixed(2)}</td>
                    <td className={td}>{date(st.targetStart)}</td>
                    <td className={td}>{date(st.targetEnd)}</td>
                    <td className={td}>{date(st.actualStart)}</td>
                    <td className={td}>{date(st.actualEnd)}</td>
                    <td className={td}>{milestoneStageStatus(st)}</td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </SimpleTable>
        ) : (
          <Empty>No milestones added yet.</Empty>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-seal">Expenditure</h3>
        {rows.length ? (
          <SimpleTable headings={['S.No', 'Month', 'Financial Year', 'Cost (₹ Cr)']}>
            {rows.map((e, i) => (
              <tr key={e.id}>
                <td className={td}>{i + 1}</td>
                <td className={td}>{MONTHS[Number(e.month) - 1] ?? '-'}</td>
                <td className={td}>{e.financialYear}</td>
                <td className="tnum px-3 py-2 font-semibold text-ink">{money(e.amount)}</td>
              </tr>
            ))}
          </SimpleTable>
        ) : (
          <Empty>No expenditure added yet.</Empty>
        )}
      </div>
    </div>
  )
}

function Timeline({ project, records, stages, substages }) {
  const [tab, setTab] = useState(() => currentStageKey(project) ?? 'planning')
  const current = TABS.find((t) => t.key === tab) ?? TABS[0]
  let cards = []

  if (current.stageName) {
    const stage = stages.find((s) => s.name?.trim().toLowerCase() === current.stageName.toLowerCase())
    cards = substages
      .filter((s) => stage && Number(s.stageId ?? s.stage_id) === Number(stage.id))
      .map((s) => {
        const row = records.substages?.[String(s.id)] ?? {}
        return {
          key: s.id,
          title: s.name,
          status: substageStatus(row),
          lines: [
            ['Target Date', range(row.plannedStart, row.plannedEnd)],
            ['Actual Date', range(row.actualStart, row.actualEnd)],
          ],
        }
      })
  } else if (project.actualCompletionDate) {
    cards = [
      {
        key: 'completion',
        title: 'Project Completion',
        lines: [
          ['Actual Completion Date', date(project.actualCompletionDate)],
          ['Closure Cost (₹ Cr)', money(project.closureCost)],
        ],
      },
    ]
  }

  return (
    <Card icon={CalendarDays} title="Timeline">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 pb-2">
        <div role="tablist" aria-label="Timeline stages" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={t.key === current.key}
              onClick={() => setTab(t.key)}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider ${
                t.key === current.key ? 'bg-seal text-cream' : 'bg-slate/60 text-ink-dim hover:bg-slate'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <ul className="flex flex-wrap gap-3 text-[11px] text-ink-dim">
          {Object.values(STATUS).map((s) => (
            <li key={s.label} className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${s.dot}`} aria-hidden="true" /> {s.label}
            </li>
          ))}
        </ul>
      </div>

      {current.key === 'implementation' ? (
        <Implementation milestones={records.milestones} expenditures={records.expenditures} />
      ) : cards.length ? (
        <div className="overflow-x-auto pb-2">
          <ol className="grid auto-cols-[minmax(160px,1fr)] grid-flow-col">
            {cards.map(({ key, ...card }, i) => (
              <DateCard key={key} index={i + 1} {...card} />
            ))}
          </ol>
        </div>
      ) : (
        <Empty>Nothing recorded for this stage yet.</Empty>
      )}
    </Card>
  )
}

// One project on one page, to read only
export default function ProjectViewPage() {
  const { id } = useParams()
  const masters = useMasters()
  const [loaded, setLoaded] = useState({ id: null, project: null, records: null, error: '' })
  const [fileError, setFileError] = useState('')

  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), getProjectRecords(id)])
      .then(([project, records]) => !cancelled && setLoaded({ id, project, records, error: '' }))
      .catch((err) => !cancelled && setLoaded({ id, project: null, records: null, error: err.message }))
    return () => {
      cancelled = true
    }
  }, [id])

  const current = loaded.id === id ? loaded : null
  const error = current?.error || (masters.error && `Could not load the choice lists: ${masters.error}`)

  if (error) {
    return (
      <section className="space-y-3 p-3">
        <Alert type="error">{error}</Alert>
        <Link to="/projects" className="text-sm font-medium text-seal hover:underline">Back to Project List</Link>
      </section>
    )
  }

  if (!current?.project || !masters.ready) {
    return (
      <p className="flex items-center justify-center gap-2 py-16 text-sm text-ink-dim">
        <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Loading project…
      </p>
    )
  }

  const { project, records } = current
  const { label, tone } = projectStatus(project)
  const readOnly = isDropped(project) || currentStageKey(project) === 'completion'
  const images = records.files.filter((f) => f.category === 'image')
  const documents = records.files.filter((f) => f.category !== 'image')
  const spent = (records.expenditures ?? []).reduce((sum, e) => sum + (Number(e.amount) || 0), 0)

  const open = async (file) => {
    setFileError('')
    try {
      saveBlob(await downloadProjectFile(id, file.id), file.originalName)
    } catch (e) {
      setFileError(e.message)
    }
  }

  return (
    <section className="space-y-3 p-3">
      <div className="flex flex-col justify-between gap-2 rounded-xl px-4 py-3 text-white shadow-sm sm:flex-row sm:items-center" style={HEADER_BG}>
        <div className="min-w-0">
          <h1 className="text-base font-bold leading-snug">{project.name}</h1>
          <p className="text-xs opacity-75">Project ID: {project.projectCode}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link to="/projects" className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20">
            <ArrowLeft size={13} aria-hidden="true" /> Back to List
          </Link>
          {!readOnly && (
            <Link to={`/projects/${project.id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-white/90">
              <Pencil size={13} aria-hidden="true" /> Edit Project
            </Link>
          )}
        </div>
      </div>

      {fileError && <Alert type="error">{fileError}</Alert>}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card icon={Layers} title="Project Details" className="xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="min-w-0 flex-1 whitespace-pre-wrap text-xs text-ink-dim">{project.brief}</p>
            <p className="flex flex-wrap items-center gap-3 text-xs font-semibold text-seal">
              <span>Physical Progress: {percent(project.physicalProgress)}</span>
              <span>Financial Progress: {percent(project.financialProgress)}</span>
              <StatusBadge tone={tone}>{label}</StatusBadge>
            </p>
          </div>

          <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Reference Number" value={text(project.referenceNumber)} />
            <Tile label="Plan" value={text(project.plan)} />
            <Tile label="Division" value={text(project.division)} />
            <Tile label="Department" value={text(project.department)} />
            <Tile label="Criticality" value={text(project.criticality)} />
            <Tile label="Expected Start Date" value={date(project.expectedStartDate)} />
            <Tile label="Expected End Date" value={date(project.expectedEndDate)} />
            <Tile label="Remarks" value={text(project.remarks)} />
            <Tile label="Funding Agency Category" value={text(project.fundingCategory)} />
            <Tile label="Funding Agency" value={text(project.fundingAgency)} />
          </dl>

          <dl className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-sea/30 bg-sea/10 px-3 py-2 lg:grid-cols-5">
            {[
              ['Project Cost', money(project.cost)],
              ['Tech. Sanction Cost', money(project.techSanctionCost)],
              ['Awarded Cost', money(project.awardedCost)],
              ['Expenditure', formatCrore(spent)],
              ['Closure Cost', money(project.closureCost)],
            ].map(([name, value]) => (
              <div key={name}>
                <dt className="text-[11px] text-ink-dim">{name} (₹ Cr)</dt>
                <dd className="tnum text-sm font-bold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card icon={MapPin} title="Project Location">
          <dl className="mb-2 grid grid-cols-2 gap-2">
            <Tile label="Island Group" value={text(project.islandGroup)} />
            <Tile label="Island" value={text(project.island)} />
            <Tile label="Latitude" value={text(project.latitude)} />
            <Tile label="Longitude" value={text(project.longitude)} />
          </dl>
          <LocationMap latitude={project.latitude} longitude={project.longitude} />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card icon={Camera} title="Project Photos">
          {images.length ? (
            <ul className="grid grid-cols-3 gap-2">
              {images.map((file) => (
                <li key={file.id}>
                  <Photo projectId={id} file={file} onOpen={open} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No project photos available.</Empty>
          )}
        </Card>

        <Card icon={FileText} title="Project Documents">
          {documents.length ? (
            <ul className="max-h-40 space-y-1.5 overflow-y-auto">
              {documents.map((file) => (
                <li key={file.id}>
                  <button type="button" onClick={() => open(file)} className="flex w-full items-center gap-2 rounded-lg border border-ink/10 bg-slate/30 px-3 py-1.5 text-left text-xs text-ink hover:bg-slate/60">
                    <ChevronRight size={12} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{file.title || file.originalName}</span>
                    <Download size={13} className="text-seal" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No documents available.</Empty>
          )}
        </Card>
      </div>

      <Timeline project={project} records={records} stages={masters.stages} substages={masters.substages} />
    </section>
  )
}