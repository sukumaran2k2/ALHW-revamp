import { useState, useMemo, useEffect } from 'react'
import { UserPlus, Edit2, KeyRound, Users, UserCheck, UserX, ShieldCheck, RotateCcw } from 'lucide-react'
import DataTable, { Toggle } from '../components/DataTable'
import { EditUserModal, AddUserModal } from '../components/UserFormModal'
import { Alert, PageTitle, StatusBadge } from '../components/ui'
import { primaryBg } from '../components/styles'
import { listUsers, createUser, updateUser, setUserStatus, sendResetLink } from '../api/users'
import { useAuthStore } from '../stores/useAuthStore'
import { ALL_ROLES,ROLES } from '../constants/roles'
import { useMasters } from '../stores/useMasterStore'

const ROLE_TONES = { [ROLES.SUPER_ADMIN]: 'danger', [ROLES.ADMIN]: 'warning', [ROLES.NODAL_OFFICER]: 'info' }
const STATUS_FILTERS = ['All', 'Active', 'Inactive']

const initials = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || '?'

// ── Small presentational pieces ────────────────────────────────
function StatCard({ icon: Icon, label, value, tone, active, onClick }) {
  const tones = {
    seal: 'bg-seal/10 text-seal',
    sea: 'bg-sea/10 text-sea',
    faint: 'bg-ink/5 text-ink-dim',
    amber: 'bg-amber-500/10 text-amber-600',
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center gap-3 rounded-xl border bg-ivory p-3 text-left shadow-sm transition-all sm:p-4 ${
        active ? 'border-seal ring-1 ring-seal/30' : 'border-ink/10 hover:border-ink/20 hover:shadow'
      }`}
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}>
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-xl font-semibold leading-tight text-ink">{value}</span>
        <span className="block truncate text-xs text-ink-faint">{label}</span>
      </span>
    </button>
  )
}

function IconAction({ onClick, disabled, title, label, hover, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={label}
      className={`flex h-7 w-7 items-center justify-center rounded-md border border-ink/10 text-ink-dim transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${hover}`}
    >
      {children}
    </button>
  )
}

// ── Page ───────────────────────────────────────────────────────
export default function UserList() {
  const { userRoles: roles, error: mastersError } = useMasters()
  const currentUserId = useAuthStore((s) => s.user?.id)
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState({ type: null, text: '' })
  const [roleFilter, setRoleFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [editTarget, setEditTarget] = useState(null)
  const [showAdd, setShowAdd] = useState(false)

  const report = (type, text) => setFeedback({ type, text })

  useEffect(() => {
    listUsers()
      .then(setUsers)
      .catch((err) => report('error', `Could not load users: ${err.message}`))
      .finally(() => setLoading(false))
  }, [])

  const replaceUser = (saved) => setUsers((prev) => prev.map((u) => (u.id === saved.id ? saved : u)))

  const handleRowUpdate = async (updated) => {
    const previous = users
    replaceUser(updated)
    try {
      replaceUser(await setUserStatus(updated.id, updated.active))
      report('success', `${updated.userName} is now ${updated.active ? 'active' : 'inactive'}.`)
    } catch (err) {
      setUsers(previous)
      report('error', `Could not update status: ${err.message}`)
    }
  }

  // Return true/false so the modal knows whether to close.
  const handleSaveEdit = async (updated) => {
    try {
      replaceUser(
        await updateUser(updated.id, {
          userName: updated.userName,
          designation: updated.designation,
          email: updated.email,
          phone: updated.phone,
          role: updated.role,
        })
      )
      report('success', `Saved changes for ${updated.userName}.`)
      return true
    } catch (err) {
      report('error', `Could not save changes: ${err.message}`)
      return false
    }
  }

  const handleAddUser = async (form) => {
  try {
    const { emailSent, ...created } = await createUser(form)
    setUsers((prev) => [...prev, created])
    report(
      emailSent ? 'success' : 'warning',
      emailSent
        ? `Created ${created.userName}. The login details have been emailed to ${created.email}.`
        : `Created ${created.userName} (${created.email}), but the welcome email could not be sent. Check the server's email settings.`
    )
    return true
  } catch (err) {
    report('error', `Could not add user: ${err.message}`)
    return false
  }
}

  const handleSendResetLink = async (row) => {
    try {
      const { sent, message } = await sendResetLink(row.id)
      report(sent ? 'success' : 'warning', message)
    } catch (err) {
      report('error', `Could not send the reset link: ${err.message}`)
    }
  }

  const stats = useMemo(() => {
    const active = users.filter((u) => u.active).length
    const admins = users.filter((u) => u.role === ROLES.ADMIN || u.role === ROLES.SUPER_ADMIN).length
    return { total: users.length, active, inactive: users.length - active, admins }
  }, [users])

  const filtered = useMemo(
    () =>
      users.filter(
        (u) =>
          (roleFilter === 'All' || u.role === roleFilter) &&
          (statusFilter === 'All' || (statusFilter === 'Active' ? u.active : !u.active))
      ),
    [users, roleFilter, statusFilter]
  )

  const hasFilters = roleFilter !== 'All' || statusFilter !== 'All'
  const clearFilters = () => {
    setRoleFilter('All')
    setStatusFilter('All')
  }

  const columns = [
    { key: '_sno', label: 'S.No', sortable: false, noExport: true, render: (row) => <span className="text-ink-faint">{row._idx + 1}</span> },
    {
      key: 'userName',
      label: 'User',
      sortable: true,
      render: (row) => (
        <div className="flex min-w-[180px] items-center gap-2.5">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
              row.active ? 'bg-seal/12 text-seal' : 'bg-ink/8 text-ink-faint'
            }`}
            aria-hidden="true"
          >
            {initials(row.userName)}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 font-medium text-ink">
              <span className="truncate">{row.userName}</span>
              {row.id === currentUserId && (
                <span className="rounded bg-seal/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-seal">You</span>
              )}
            </span>
            <span className="block truncate font-mono text-[11px] text-ink-faint">{row.loginId}</span>
          </span>
        </div>
      ),
    },
    { key: 'loginId', label: 'Login ID', sortable: true, hidden: true },
    { key: 'designation', label: 'Designation', sortable: true, render: (row) => <span className="text-ink-dim">{row.designation}</span> },
    { key: 'role', label: 'Role', sortable: true, render: (row) => <StatusBadge tone={ROLE_TONES[row.role]}>{row.role}</StatusBadge> },
    {
      key: 'email',
      label: 'Contact',
      sortable: true,
      render: (row) => (
        <div className="min-w-0 text-xs leading-5">
          <a href={`mailto:${row.email}`} className="block truncate text-ink hover:text-seal hover:underline">
            {row.email}
          </a>
          <span className="block text-ink-faint">{row.phone}</span>
        </div>
      ),
    },
    { key: 'phone', label: 'Phone', sortable: false, hidden: true },
    {
      key: 'active',
      label: 'Status',
      sortable: true,
      render: (row, updateRow) => (
        <div className="flex items-center gap-2">
          {row.id !== currentUserId && (
            <Toggle
              checked={row.active}
              onChange={() => updateRow({ ...row, active: !row.active })}
              label={`Toggle status for ${row.userName}`}
            />
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              row.active ? 'bg-sea/10 text-sea' : 'bg-ink/5 text-ink-faint'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${row.active ? 'bg-sea' : 'bg-ink-faint'}`} />
            {row.active ? 'Active' : 'Inactive'}
          </span>
        </div>
      ),
    },
    {
      key: '_actions',
      label: 'Actions',
      sortable: false,
      noExport: true,
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <IconAction
            onClick={() => setEditTarget(row)}
            title={`Edit ${row.userName}`}
            label={`Edit ${row.userName}`}
            hover="hover:border-seal/40 hover:bg-seal/10 hover:text-seal"
          >
            <Edit2 size={13} strokeWidth={1.8} />
          </IconAction>
          <IconAction
            onClick={() => handleSendResetLink(row)}
            disabled={!row.active}
            title={row.active ? `Email a password reset link to ${row.userName}` : 'Activate the account first'}
            label={`Email a password reset link to ${row.userName}`}
            hover="hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-600"
          >
            <KeyRound size={13} strokeWidth={1.8} />
          </IconAction>
        </div>
      ),
    },
  ].filter((c) => !c.hidden)

  const filterSlot = (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Filter by status" className="flex h-8 items-center rounded border border-ink/12 bg-ivory p-0.5">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            aria-pressed={statusFilter === s}
            className={`h-full rounded-sm px-2.5 text-xs font-semibold transition-colors ${
              statusFilter === s ? 'bg-seal text-cream' : 'text-ink-dim hover:bg-ink/5'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="flex h-8 items-center gap-1.5 rounded border border-ink/12 bg-ivory px-2.5">
        <label htmlFor="role-filter" className="text-xs font-medium text-ink-faint">
          Role:
        </label>
        <select
          id="role-filter"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="cursor-pointer bg-transparent text-xs font-semibold text-ink focus:outline-none"
        >
          <option value="All">All Roles</option>
          {ALL_ROLES.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </div>

      {hasFilters && (
        <button
          type="button"
          onClick={clearFilters}
          title="Reset filters"
          aria-label="Reset filters"
          className="flex h-8 w-8 items-center justify-center rounded border border-ink/12 bg-ivory text-ink-dim transition-colors hover:border-seal/40 hover:bg-seal/10 hover:text-seal"
        >
          <RotateCcw size={14} strokeWidth={1.8} />
        </button>
      )}
    </div>
  )

  const addUserBtn = (
    <button
      type="button"
      onClick={() => setShowAdd(true)}
      className="flex h-8 items-center gap-1.5 rounded border border-transparent px-3 text-xs font-semibold text-cream shadow-sm transition-opacity hover:opacity-90"
      style={primaryBg}
    >
      <UserPlus size={13} strokeWidth={1.8} aria-hidden="true" />
      Add User
    </button>
  )

  return (
    <section className="p-3 sm:p-5 lg:p-6">
      <PageTitle title="User Management" subtitle="Manage system users, roles and access" />

      {/* Summary cards — click to filter */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Users} label="Total users" value={stats.total} tone="seal" active={!hasFilters} onClick={clearFilters} />
        <StatCard
          icon={UserCheck}
          label="Active"
          value={stats.active}
          tone="sea"
          active={statusFilter === 'Active' && roleFilter === 'All'}
          onClick={() => {
            setRoleFilter('All')
            setStatusFilter('Active')
          }}
        />
        <StatCard
          icon={UserX}
          label="Inactive"
          value={stats.inactive}
          tone="faint"
          active={statusFilter === 'Inactive' && roleFilter === 'All'}
          onClick={() => {
            setRoleFilter('All')
            setStatusFilter('Inactive')
          }}
        />
        <StatCard
          icon={ShieldCheck}
          label="Admins & Super Admins"
          value={stats.admins}
          tone="amber"
          active={roleFilter === ROLES.ADMIN && statusFilter === 'All'}
          onClick={() => {
            setStatusFilter('All')
            setRoleFilter(ROLES.ADMIN)
          }}
        />
      </div>

      <div className="rounded-xl border border-ink/10 bg-ivory p-3 shadow-sm sm:p-5">
        {feedback.text && (
          <Alert type={feedback.type ?? 'info'} className="mb-3">
            {feedback.text}
          </Alert>
        )}

        {loading ? (
          <div className="space-y-2 py-2" aria-busy="true" aria-label="Loading users">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-ink/5" />
            ))}
          </div>
        ) : (
          <>
            <DataTable
              title={`User List (${filtered.length}${hasFilters ? ` of ${users.length}` : ''})`}
              columns={columns}
              data={filtered}
              filterSlot={filterSlot}
              toolbarActions={addUserBtn}
              onRowUpdate={handleRowUpdate}
            />
            {filtered.length === 0 && users.length > 0 && (
              <p className="py-6 text-center text-sm text-ink-dim">
                No users match these filters.{' '}
                <button type="button" onClick={clearFilters} className="font-medium text-seal hover:underline">
                  Clear filters
                </button>
              </p>
            )}
          </>
        )}
      </div>

      {editTarget && (
        <EditUserModal
          user={editTarget}
          isSelf={editTarget.id === currentUserId}
          onClose={() => setEditTarget(null)}
          onSave={handleSaveEdit}
        />
      )}

      {showAdd && <AddUserModal onClose={() => setShowAdd(false)} onSave={handleAddUser} />}
    </section>
  )
}