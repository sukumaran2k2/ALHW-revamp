import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { ReviewDropModal } from '../components/DropModals'
import DataTable from '../components/DataTable'
import { Alert, PageTitle, StatusBadge } from '../components/ui'
import { formatDateTime } from '../lib/format'
import { listDropRequests } from '../api/projects'
import { useAuthStore } from '../stores/useAuthStore'
import { useProjectStore } from '../stores/useProjectStore'
import { canDecideDropRequest } from '../constants/roles'
import { DROP_REQUEST_TONES } from '../lib/projectStatus'

const STATUSES = ['Pending', 'Approved', 'Rejected', 'All']

export default function DropRequestsPage() {
  const user = useAuthStore((s) => s.user)
  const isDecider = canDecideDropRequest(user)
  const fetchProjects = useProjectStore((s) => s.fetchProjects)

  const [status, setStatus] = useState(isDecider ? 'Pending' : 'All')
  // What was loaded, and for which filter: a result for another filter counts as still loading
  const [loaded, setLoaded] = useState({ status: null, requests: [], error: '' })

  // The request being decided in the review window, and the result to show
  const [reviewing, setReviewing] = useState(null)
  const [notice, setNotice] = useState('')
  const [version, setVersion] = useState(0) // bumped to load again after a decision

  useEffect(() => {
    let cancelled = false
    listDropRequests({ status: status === 'All' ? undefined : status })
      .then((requests) => !cancelled && setLoaded({ status, requests, error: '' }))
      .catch((err) => !cancelled && setLoaded({ status, requests: [], error: err.message }))
    return () => {
      cancelled = true
    }
  }, [status, version])

  const loading = loaded.status !== status
  const { requests, error } = loaded

  const rows = useMemo(
    () =>
      requests.map((r) => ({
        ...r,
        projectCode: r.project?.projectCode,
        projectName: r.project?.name,
        requesterName: r.requester?.userName,
        raisedOn: formatDateTime(r.createdAt),
        decision: r.decider ? `${r.decider.userName}, ${formatDateTime(r.decidedAt)}` : '-',
      })),
    [requests]
  )

  const columns = [
    { key: '_sno', label: 'S.No', sortable: false, noExport: true, render: (row) => <span className="text-ink-faint">{row._idx + 1}</span> },
    {
      key: 'projectCode',
      label: 'Project ID',
      sortable: true,
      render: (row) => (
        <Link to={`/projects/${row.projectId}`} className="font-medium text-seal hover:underline">
          {row.projectCode}
        </Link>
      ),
    },
    {
      key: 'projectName',
      label: 'Project Name',
      sortable: true,
      render: (row) => (
        <span className="line-clamp-2 max-w-xs" title={row.projectName}>
          {row.projectName}
        </span>
      ),
    },
    {
      key: 'reason',
      label: 'Reason',
      sortable: false,
      render: (row) => (
        <span className="line-clamp-2 max-w-xs" title={row.reason}>
          {row.reason}
        </span>
      ),
    },
    { key: 'requesterName', label: 'Raised By', sortable: true },
    { key: 'raisedOn', label: 'Raised On', sortable: false },
    { key: 'status', label: 'Status', sortable: true, render: (row) => <StatusBadge tone={DROP_REQUEST_TONES[row.status]}>{row.status}</StatusBadge> },
    { key: 'decision', label: 'Decided By', sortable: false },
    {
      key: 'decisionRemarks',
      label: 'Remarks',
      sortable: false,
      render: (row) =>
        row.decisionRemarks ? (
          <span className="line-clamp-2 max-w-xs" title={row.decisionRemarks}>
            {row.decisionRemarks}
          </span>
        ) : (
          '-'
        ),
    },
    {
      key: '_action',
      label: 'Action',
      sortable: false,
      noExport: true,
      render: (row) =>
        isDecider && row.status === 'Pending' ? (
          <button type="button" onClick={() => setReviewing(row)} className="text-xs font-semibold text-seal hover:underline" aria-label={`Review ${row.projectCode}`}>
            Review
          </button>
        ) : (
          <Link to={`/projects/${row.projectId}`} className="text-xs font-semibold text-seal hover:underline">
            View
          </Link>
        ),
    },
  ]

  const statusSlot = (
    <div className="flex h-8 items-center gap-1.5 rounded border border-ink/12 bg-ivory px-2.5">
      <label htmlFor="drop-status-filter" className="text-xs font-medium text-ink-faint">
        Status:
      </label>
      <select
        id="drop-status-filter"
        value={status}
        onChange={(e) => setStatus(e.target.value)}
        className="cursor-pointer bg-transparent text-xs font-semibold text-ink focus:outline-none"
      >
        {STATUSES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </div>
  )

  return (
    <section className="p-3 sm:p-5 lg:p-6">
      <PageTitle
        title="Drop Requests"
        subtitle={isDecider ? 'Requests from Nodal Officers to drop projects' : 'Drop requests you have raised'}
        actions={
          <Link to="/projects" className="flex items-center gap-1.5 text-sm font-medium text-seal hover:underline">
            <ArrowLeft size={14} aria-hidden="true" /> Back to Project List
          </Link>
        }
      />
      <div className="rounded-xl border border-ink/10 bg-ivory p-3 shadow-sm sm:p-5">
        <Alert type="success" className="mb-3">
          {notice}
        </Alert>
        <Alert type="error" className="mb-3">
          {error}
        </Alert>
        {loading ? (
          <p className="py-8 text-center text-sm text-ink-dim">Loading requests…</p>
        ) : (
          <DataTable title="Drop Requests" columns={columns} data={rows} filterSlot={statusSlot} />
        )}
      </div>
      {reviewing && (
        <ReviewDropModal
          project={reviewing.project}
          request={reviewing}
          onClose={() => setReviewing(null)}
          onDecided={(decision) => {
            setNotice(`${reviewing.projectCode}: ${decision === 'approve' ? 'project dropped.' : 'drop request rejected.'}`)
            setReviewing(null)
            setVersion((v) => v + 1)
            fetchProjects({ force: true }) // moves an approved project to the Dropped tab
          }}
        />
      )}
    </section>
  )
}