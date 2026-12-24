import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import { APP_ROLE_LABELS, getInitials, type AppRole } from '../lib/types'
import { CloseIcon, PlusIcon } from '../components/Icons'
import Tooltip from '../components/Tooltip'

type ManagedUser = {
  user_id: string
  email: string
  full_name: string | null
  role: AppRole | null
  created_at: string
  last_sign_in_at: string | null
  email_confirmed_at: string | null
  banned_until: string | null
}

type AddMode = 'create' | 'invite'

type AddFormState = {
  mode: AddMode
  email: string
  password: string
  full_name: string
  role: AppRole
}

const ROLE_OPTIONS: AppRole[] = ['viewer', 'editor', 'admin']

const emptyForm: AddFormState = {
  mode: 'create',
  email: '',
  password: '',
  full_name: '',
  role: 'viewer',
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Never'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function isBanned(bannedUntil: string | null): boolean {
  if (!bannedUntil) return false
  return new Date(bannedUntil).getTime() > Date.now()
}

async function extractFunctionError(err: unknown): Promise<string> {
  if (err && typeof err === 'object' && 'context' in err) {
    const ctx = (err as { context?: unknown }).context
    if (ctx instanceof Response) {
      try {
        const body = (await ctx.json()) as { error?: string; message?: string }
        if (body.error) return body.error
        if (body.message) return body.message
      } catch {
        // fall through to generic message
      }
      if (ctx.status === 404) {
        return 'The "manage-users" Edge Function is not deployed yet. Complete Step 2 in Supabase → Edge Functions.'
      }
    }
  }
  if (err instanceof Error) return err.message
  return 'Request failed. Please try again.'
}

export default function UsersPage({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [rpcMissing, setRpcMissing] = useState(false)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole | 'none'>('all')
  const [busyUserId, setBusyUserId] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState<AddFormState>(emptyForm)
  const [saving, setSaving] = useState(false)

  async function loadUsers() {
    setLoading(true)
    setError(null)
    const { data, error: rpcError } = await supabase.rpc('admin_list_users')

    if (rpcError) {
      if (
        rpcError.message.toLowerCase().includes('could not find the function') ||
        rpcError.message.toLowerCase().includes('does not exist')
      ) {
        setRpcMissing(true)
      } else {
        setError(rpcError.message)
      }
      setLoading(false)
      return
    }

    setRpcMissing(false)
    setUsers((data as ManagedUser[]) ?? [])
    setLoading(false)
  }

  useEffect(() => {
    let active = true

    async function init() {
      const { data, error: rpcError } = await supabase.rpc('admin_list_users')
      if (!active) return

      if (rpcError) {
        if (
          rpcError.message.toLowerCase().includes('could not find the function') ||
          rpcError.message.toLowerCase().includes('does not exist')
        ) {
          setRpcMissing(true)
        } else {
          setError(rpcError.message)
        }
        setLoading(false)
        return
      }

      setRpcMissing(false)
      setUsers((data as ManagedUser[]) ?? [])
      setLoading(false)
    }

    init()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!modalOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setModalOpen(false)
        setForm(emptyForm)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [modalOpen])

  const counts = useMemo(() => {
    let admins = 0
    let editors = 0
    let viewers = 0
    for (const u of users) {
      if (u.role === 'admin') admins += 1
      else if (u.role === 'editor') editors += 1
      else if (u.role === 'viewer') viewers += 1
    }
    return { total: users.length, admins, editors, viewers }
  }, [users])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter((u) => {
      if (roleFilter === 'none' && u.role !== null) return false
      if (roleFilter !== 'all' && roleFilter !== 'none' && u.role !== roleFilter) return false
      if (!q) return true
      return (
        u.email.toLowerCase().includes(q) ||
        (u.full_name ?? '').toLowerCase().includes(q)
      )
    })
  }, [users, search, roleFilter])

  function openAddModal() {
    setForm(emptyForm)
    setError(null)
    setNotice(null)
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setForm(emptyForm)
  }

  async function handleRoleChange(user: ManagedUser, newRole: AppRole) {
    if (user.role === newRole) return
    setBusyUserId(user.user_id)
    setError(null)
    setNotice(null)

    const { error: rpcError } = await supabase.rpc('admin_set_user_role', {
      target_user_id: user.user_id,
      new_role: newRole,
    })

    if (rpcError) {
      setError(rpcError.message)
      setBusyUserId(null)
      return
    }

    setBusyUserId(null)
    setNotice(`Updated ${user.email} to ${APP_ROLE_LABELS[newRole]}.`)
    await loadUsers()
  }

  async function handleToggleBan(user: ManagedUser) {
    const currentlyBanned = isBanned(user.banned_until)
    const promptText = currentlyBanned
      ? `Restore sign-in access for ${user.email}?`
      : `Suspend ${user.email}? They will be blocked from signing in until restored.`

    if (!window.confirm(promptText)) return

    setBusyUserId(user.user_id)
    setError(null)
    setNotice(null)

    const { error: fnError } = await supabase.functions.invoke('manage-users', {
      body: { action: 'set_banned', user_id: user.user_id, banned: !currentlyBanned },
    })

    if (fnError) {
      setError(await extractFunctionError(fnError))
      setBusyUserId(null)
      return
    }

    setBusyUserId(null)
    setNotice(currentlyBanned ? `Restored ${user.email}.` : `Suspended ${user.email}.`)
    await loadUsers()
  }

  async function handleDeleteUser(user: ManagedUser) {
    if (
      !window.confirm(
        `Permanently delete ${user.email}? This removes their login and profile immediately.`
      )
    ) {
      return
    }

    setBusyUserId(user.user_id)
    setError(null)
    setNotice(null)

    const { error: fnError } = await supabase.functions.invoke('manage-users', {
      body: { action: 'delete', user_id: user.user_id },
    })

    if (fnError) {
      setError(await extractFunctionError(fnError))
      setBusyUserId(null)
      return
    }

    setBusyUserId(null)
    setNotice(`Deleted ${user.email}.`)
    await loadUsers()
  }

  async function handleAddUser(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setNotice(null)

    const email = form.email.trim().toLowerCase()
    if (!email) {
      setError('Email address is required.')
      return
    }
    if (form.mode === 'create' && form.password.length < 8) {
      setError('Temporary password must be at least 8 characters.')
      return
    }

    setSaving(true)

    const payload =
      form.mode === 'create'
        ? {
            action: 'create',
            email,
            password: form.password,
            full_name: form.full_name.trim(),
            role: form.role,
          }
        : {
            action: 'invite',
            email,
            full_name: form.full_name.trim(),
            role: form.role,
            redirectTo: window.location.origin,
          }

    const { error: fnError } = await supabase.functions.invoke('manage-users', {
      body: payload,
    })

    if (fnError) {
      setError(await extractFunctionError(fnError))
      setSaving(false)
      return
    }

    const successMsg =
      form.mode === 'create'
        ? `Created ${email} as ${APP_ROLE_LABELS[form.role]}. Share the temporary password securely.`
        : `Sent an invite email to ${email} (${APP_ROLE_LABELS[form.role]}).`

    setSaving(false)
    closeModal()
    setNotice(successMsg)
    await loadUsers()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Users &amp; Roles
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Manage staff logins and permissions without leaving the dashboard
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          disabled={rpcMissing}
          className="emis-btn-primary"
        >
          <PlusIcon className="h-4 w-4" />
          Add User
        </button>
      </div>

      {rpcMissing && (
        <div className="emis-alert-info">
          Run <strong>004_user_management.sql</strong> in Supabase → SQL Editor first to load user
          accounts and enable role changes.
        </div>
      )}

      {error && !modalOpen && <div className="emis-alert-error">{error}</div>}

      {notice && (
        <div
          className="rounded-2xl px-4 py-3 text-sm font-medium"
          style={{
            backgroundColor: 'var(--success-bg)',
            color: 'var(--success-text)',
          }}
        >
          {notice}
        </div>
      )}

      {/* Summary Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Total Accounts', value: counts.total, soft: true },
          { label: 'Admins', value: counts.admins, soft: false },
          { label: 'Editors', value: counts.editors, soft: false },
          { label: 'Viewers', value: counts.viewers, soft: false },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-3xl border p-5"
            style={{
              backgroundColor: card.soft ? 'var(--accent-soft)' : 'var(--bg-card)',
              borderColor: card.soft ? 'transparent' : 'var(--border-subtle)',
            }}
          >
            <p
              className="text-xs font-semibold"
              style={{ color: card.soft ? 'var(--accent-soft-muted)' : 'var(--text-muted)' }}
            >
              {card.label}
            </p>
            <p
              className="mt-2 text-3xl font-bold tracking-tight"
              style={{ color: card.soft ? 'var(--accent-soft-text)' : 'var(--text-primary)' }}
            >
              {loading ? '—' : card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="emis-card overflow-hidden p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Staff Accounts{' '}
            <span
              className="ml-1 rounded-full px-2 py-0.5 text-xs"
              style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
            >
              {filtered.length}
            </span>
          </span>

          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | AppRole | 'none')}
              className="emis-input py-1.5 text-xs sm:w-40"
            >
              <option value="all">All Roles</option>
              <option value="admin">Admins</option>
              <option value="editor">Editors</option>
              <option value="viewer">Viewers</option>
              <option value="none">No Role</option>
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search email or name..."
              className="emis-input py-1.5 text-xs sm:w-60"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading users...
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {rpcMissing ? 'Waiting for 004_user_management.sql.' : 'No accounts match your filter.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead
                className="text-[11px] uppercase tracking-wider"
                style={{ backgroundColor: 'var(--bg-table-head)', color: 'var(--text-muted)' }}
              >
                <tr>
                  <th className="rounded-l-xl px-4 py-2.5 font-semibold">User</th>
                  <th className="px-4 py-2.5 font-semibold">Role</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">Last Sign-In</th>
                  <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => {
                  const isSelf = user.user_id === currentUserId
                  const banned = isBanned(user.banned_until)
                  const pending = !user.email_confirmed_at
                  const busy = busyUserId === user.user_id
                  const displayName = user.full_name || user.email.split('@')[0]

                  return (
                    <tr
                      key={user.user_id}
                      className="border-b transition last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.backgroundColor = 'var(--bg-table-hover)')
                      }
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent-soft-text)',
                            }}
                          >
                            {getInitials(displayName)}
                          </div>
                          <div className="min-w-0">
                            <p
                              className="flex items-center gap-2 font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              <span className="truncate">{displayName}</span>
                              {isSelf && (
                                <span
                                  className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                                  style={{
                                    backgroundColor: 'var(--badge-bg)',
                                    color: 'var(--badge-text)',
                                  }}
                                >
                                  You
                                </span>
                              )}
                            </p>
                            <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                              {user.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        {isSelf ? (
                          <Tooltip label="You cannot demote yourself" side="top">
                            <span
                              className="inline-block rounded-full px-3 py-1 text-xs font-semibold"
                              style={{
                                backgroundColor: 'var(--badge-bg)',
                                color: 'var(--badge-text)',
                              }}
                            >
                              {user.role ? APP_ROLE_LABELS[user.role] : 'No Role'}
                            </span>
                          </Tooltip>
                        ) : (
                          <select
                            aria-label={`Role for ${user.email}`}
                            disabled={busy}
                            value={user.role ?? ''}
                            onChange={(e) => {
                              const next = e.target.value as AppRole
                              if (next) void handleRoleChange(user, next)
                            }}
                            className="emis-input w-32 py-1.5 text-xs font-medium"
                          >
                            {user.role === null && (
                              <option value="" disabled>
                                No Role
                              </option>
                            )}
                            {ROLE_OPTIONS.map((r) => (
                              <option key={r} value={r}>
                                {APP_ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        {banned ? (
                          <span
                            className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--danger-bg)',
                              color: 'var(--danger-text)',
                            }}
                          >
                            Suspended
                          </span>
                        ) : pending ? (
                          <span
                            className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--badge-bg)',
                              color: 'var(--badge-text)',
                            }}
                          >
                            Pending Invite
                          </span>
                        ) : (
                          <span
                            className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--success-bg)',
                              color: 'var(--success-text)',
                            }}
                          >
                            Active
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {formatDate(user.last_sign_in_at)}
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        {isSelf ? (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            Protected
                          </span>
                        ) : (
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleBan(user)}
                              className="emis-btn-secondary py-1 text-xs"
                            >
                              {banned ? 'Restore' : 'Suspend'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteUser(user)}
                              className="emis-btn-danger"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add User Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop)' }}
          onClick={closeModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-user-modal-title"
        >
          <div
            className="emis-card w-full max-w-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between border-b px-6 py-4"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <h3
                id="add-user-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Add Staff Account
              </h3>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="emis-btn-secondary h-8 w-8 p-0"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddUser} className="space-y-4 p-6">
              {error && <div className="emis-alert-error">{error}</div>}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, mode: 'create' }))}
                  className={
                    form.mode === 'create'
                      ? 'emis-btn-primary py-1.5 text-xs'
                      : 'emis-btn-secondary py-1.5 text-xs'
                  }
                >
                  Create with Password
                </button>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, mode: 'invite' }))}
                  className={
                    form.mode === 'invite'
                      ? 'emis-btn-primary py-1.5 text-xs'
                      : 'emis-btn-secondary py-1.5 text-xs'
                  }
                >
                  Send Email Invite
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Full Name
                  </label>
                  <input
                    value={form.full_name}
                    onChange={(e) => setForm((prev) => ({ ...prev, full_name: e.target.value }))}
                    placeholder="e.g. Jane Wanjiku"
                    className="emis-input"
                  />
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                    placeholder="staff@institution.edu"
                    className="emis-input"
                  />
                </div>

                {form.mode === 'create' && (
                  <div>
                    <label
                      className="mb-1.5 block text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Temporary Password (min. 8 characters) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={form.password}
                      onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                      placeholder="Set a strong temporary password"
                      className="emis-input"
                    />
                  </div>
                )}

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Access Role *
                  </label>
                  <select
                    value={form.role}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, role: e.target.value as AppRole }))
                    }
                    className="emis-input"
                  >
                    <option value="viewer">Viewer — Read only</option>
                    <option value="editor">Editor — Read, add &amp; edit</option>
                    <option value="admin">Admin — Full access incl. delete &amp; users</option>
                  </select>
                </div>
              </div>

              {form.mode === 'invite' && (
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Requires custom SMTP in Supabase Auth Settings for external emails; otherwise
                  use &ldquo;Create with Password&rdquo;.
                </p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="emis-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="emis-btn-primary">
                  {saving
                    ? form.mode === 'create'
                      ? 'Creating...'
                      : 'Sending...'
                    : form.mode === 'create'
                      ? 'Create Account'
                      : 'Send Invite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}