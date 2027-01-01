import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import { unwrapOne, type InstitutionOption, type ProgrammeOption } from '../lib/types'
import { CloseIcon, PlusIcon } from '../components/Icons'

type AccreditationRow = {
  accreditation_id: string
  institution_id: string
  programme_id: string | null
  body_name: string
  level: string | null
  institutions: { name: string } | { name: string }[] | null
  programmes: { name: string } | { name: string }[] | null
}

type FormState = {
  institution_id: string
  programme_id: string
  body_name: string
  level: string
}

const emptyForm: FormState = {
  institution_id: '',
  programme_id: '',
  body_name: '',
  level: '',
}

export default function AccreditationsPage({ role }: { role: string | null }) {
  const canEdit = role === 'admin'
  const canDelete = role === 'admin'

  const [rows, setRows] = useState<AccreditationRow[]>([])
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([])
  const [programmes, setProgrammes] = useState<ProgrammeOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [scopeFilter, setScopeFilter] = useState<'all' | 'institution' | 'programme'>('all')
  const [institutionFilter, setInstitutionFilter] = useState('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [saving, setSaving] = useState(false)

  async function fetchAll() {
    return Promise.all([
      supabase
        .from('institutions')
        .select('institution_id, name, country')
        .order('name', { ascending: true }),
      supabase
        .from('programmes')
        .select('programme_id, institution_id, name')
        .order('name', { ascending: true }),
      supabase
        .from('accreditations')
        .select(
          'accreditation_id, institution_id, programme_id, body_name, level, institutions(name), programmes(name)'
        )
        .order('body_name', { ascending: true }),
    ])
  }

  async function loadData() {
    setLoading(true)
    setError(null)
    const [instRes, progRes, accRes] = await fetchAll()
    const firstErr = instRes.error ?? progRes.error ?? accRes.error
    if (firstErr) {
      setError(firstErr.message)
      setLoading(false)
      return
    }
    setInstitutions(instRes.data ?? [])
    setProgrammes(progRes.data ?? [])
    setRows((accRes.data as AccreditationRow[]) ?? [])
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    async function init() {
      const [instRes, progRes, accRes] = await fetchAll()
      if (!active) return
      const firstErr = instRes.error ?? progRes.error ?? accRes.error
      if (firstErr) {
        setError(firstErr.message)
        setLoading(false)
        return
      }
      setInstitutions(instRes.data ?? [])
      setProgrammes(progRes.data ?? [])
      setRows((accRes.data as AccreditationRow[]) ?? [])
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
        setEditingId(null)
        setForm(emptyForm)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [modalOpen])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (institutionFilter !== 'all' && r.institution_id !== institutionFilter) return false
      if (scopeFilter === 'institution' && r.programme_id !== null) return false
      if (scopeFilter === 'programme' && r.programme_id === null) return false
      if (!q) return true
      const instName = unwrapOne(r.institutions)?.name ?? ''
      const progName = unwrapOne(r.programmes)?.name ?? ''
      return (
        r.body_name.toLowerCase().includes(q) ||
        (r.level ?? '').toLowerCase().includes(q) ||
        instName.toLowerCase().includes(q) ||
        progName.toLowerCase().includes(q)
      )
    })
  }, [rows, search, scopeFilter, institutionFilter])

  const matchingProgrammes = useMemo(
    () => programmes.filter((p) => p.institution_id === form.institution_id),
    [programmes, form.institution_id]
  )

function openNewModal() {
  setEditingId(null)
  const defaultInstitution =
    institutionFilter !== 'all' ? institutionFilter : (institutions[0]?.institution_id ?? '')
  setForm({ ...emptyForm, institution_id: defaultInstitution })
  setError(null)
  setModalOpen(true)
}

  function startEdit(row: AccreditationRow) {
    setEditingId(row.accreditation_id)
    setForm({
      institution_id: row.institution_id,
      programme_id: row.programme_id ?? '',
      body_name: row.body_name,
      level: row.level ?? '',
    })
    setError(null)
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setEditingId(null)
    setForm(emptyForm)
  }

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!form.body_name.trim()) {
      setError('Accreditation body name is required.')
      return
    }
    setSaving(true)
    setError(null)

    const payload = {
      institution_id: form.institution_id,
      programme_id: form.programme_id || null,
      body_name: form.body_name.trim(),
      level: form.level.trim() || null,
    }

    const { error } = editingId
      ? await supabase.from('accreditations').update(payload).eq('accreditation_id', editingId)
      : await supabase.from('accreditations').insert(payload)

    if (error) {
      setError(error.message)
      setSaving(false)
      return
    }

    setSaving(false)
    closeModal()
    await loadData()
  }

  async function handleDelete(id: string, bodyName: string) {
    if (!window.confirm(`Delete accreditation from "${bodyName}"?`)) return
    setError(null)
    const { error } = await supabase.from('accreditations').delete().eq('accreditation_id', id)
    if (error) {
      setError(error.message)
      return
    }
    await loadData()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Accreditations
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Track both institution-wide and programme-specific approvals
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openNewModal}
            disabled={institutions.length === 0}
            className="emis-btn-primary"
          >
            <PlusIcon className="h-4 w-4" />
            Add Accreditation
          </button>
        )}
      </div>

      {error && !modalOpen && <div className="emis-alert-error">{error}</div>}

      <div className="emis-card overflow-hidden p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Records{' '}
            <span
              className="ml-1 rounded-full px-2 py-0.5 text-xs"
              style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
            >
              {filtered.length}
            </span>
          </span>

          <div className="flex flex-col gap-2 sm:flex-row">
            <select
  value={institutionFilter}
  onChange={(e) => setInstitutionFilter(e.target.value)}
  className="emis-input py-1.5 text-xs sm:w-52"
>
  <option value="all">All Institutions</option>
  {institutions.map((i) => (
    <option key={i.institution_id} value={i.institution_id}>
      {i.name}
    </option>
  ))}
</select>
            <select
              value={scopeFilter}
              onChange={(e) =>
                setScopeFilter(e.target.value as 'all' | 'institution' | 'programme')
              }
              className="emis-input py-1.5 text-xs sm:w-44"
            >
              <option value="all">All Scopes</option>
              <option value="institution">Institution-Level</option>
              <option value="programme">Programme-Level</option>
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search body, level, school..."
              className="emis-input py-1.5 text-xs sm:w-60"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading accreditations...
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {institutions.length === 0
              ? 'Add an institution in Directory first.'
              : 'No accreditations recorded yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead
                className="text-[11px] uppercase tracking-wider"
                style={{ backgroundColor: 'var(--bg-table-head)', color: 'var(--text-muted)' }}
              >
                <tr>
                  <th className="rounded-l-xl px-4 py-2.5 font-semibold">Body Name</th>
                  <th className="px-4 py-2.5 font-semibold">Level</th>
                  <th className="px-4 py-2.5 font-semibold">Institution</th>
                  <th className="px-4 py-2.5 font-semibold">Scope / Programme</th>
                  {(canEdit || canDelete) && (
                    <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const inst = unwrapOne(row.institutions)
                  const prog = unwrapOne(row.programmes)
                  return (
                    <tr
                      key={row.accreditation_id}
                      className="border-b transition last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.backgroundColor = 'var(--bg-table-hover)')
                      }
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td
                        className="px-4 py-3.5 font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {row.body_name}
                      </td>
                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {row.level ?? '—'}
                      </td>
                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {inst?.name ?? '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        {prog ? (
                          <span
                            className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--badge-bg)',
                              color: 'var(--badge-text)',
                            }}
                          >
                            {prog.name}
                          </span>
                        ) : (
                          <span
                            className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--success-bg)',
                              color: 'var(--success-text)',
                            }}
                          >
                            Institution-Wide
                          </span>
                        )}
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex justify-end gap-2">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => startEdit(row)}
                                className="emis-btn-secondary py-1 text-xs"
                              >
                                Edit
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(row.accreditation_id, row.body_name)}
                                className="emis-btn-danger"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop)' }}
          onClick={closeModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="acc-modal-title"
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
                id="acc-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {editingId ? 'Edit Accreditation' : 'Add Accreditation'}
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

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              {error && <div className="emis-alert-error">{error}</div>}

              <div className="space-y-4">
                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Institution *
                  </label>
                  <select
                    required
                    value={form.institution_id}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        institution_id: e.target.value,
                        programme_id: '', // reset programme to avoid cross-institution mismatch
                      }))
                    }
                    className="emis-input"
                  >
                    {institutions.map((i) => (
                      <option key={i.institution_id} value={i.institution_id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Programme (optional — leave blank for institution-wide)
                  </label>
                  <select
                    value={form.programme_id}
                    onChange={(e) => setForm((prev) => ({ ...prev, programme_id: e.target.value }))}
                    className="emis-input"
                  >
                    <option value="">Institution-Wide (all programmes)</option>
                    {matchingProgrammes.map((p) => (
                      <option key={p.programme_id} value={p.programme_id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Accreditation Body *
                  </label>
                  <input
                    required
                    value={form.body_name}
                    onChange={(e) => setForm((prev) => ({ ...prev, body_name: e.target.value }))}
                    placeholder="e.g. Commission for University Education"
                    className="emis-input"
                  />
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Level / Status
                  </label>
                  <input
                    value={form.level}
                    onChange={(e) => setForm((prev) => ({ ...prev, level: e.target.value }))}
                    placeholder="e.g. Chartered / Full / Provisional"
                    className="emis-input"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="emis-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="emis-btn-primary">
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Accreditation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}