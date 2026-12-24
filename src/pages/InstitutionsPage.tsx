import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import type { Institution } from '../lib/types'
import { CloseIcon, PlusIcon } from '../components/Icons'

type FormState = {
  name: string
  country: string
  state: string
  governing_body: string
  official_phone: string
  email: string
  po_box: string
}

const emptyForm: FormState = {
  name: '',
  country: '',
  state: '',
  governing_body: '',
  official_phone: '',
  email: '',
  po_box: '',
}

export default function InstitutionsPage({ role }: { role: string | null }) {
  const canEdit = role === 'admin' || role === 'editor'
  const canDelete = role === 'admin'

  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [countryFilter, setCountryFilter] = useState('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function loadInstitutions() {
    setLoading(true)
    setError(null)
    const { data, error } = await supabase
      .from('institutions')
      .select('institution_id, name, country, state, governing_body, official_phone, email, po_box')
      .order('name', { ascending: true })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }
    setInstitutions(data ?? [])
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    async function fetchInitial() {
      const { data, error } = await supabase
        .from('institutions')
        .select('institution_id, name, country, state, governing_body, official_phone, email, po_box')
        .order('name', { ascending: true })

      if (!active) return
      if (error) {
        setError(error.message)
        setLoading(false)
        return
      }
      setInstitutions(data ?? [])
      setLoading(false)
    }
    fetchInitial()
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

  const countries = useMemo(
    () => Array.from(new Set(institutions.map((i) => i.country.trim()))).sort(),
    [institutions]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return institutions.filter((i) => {
      if (countryFilter !== 'all' && i.country !== countryFilter) return false
      if (!q) return true
      return (
        i.name.toLowerCase().includes(q) ||
        i.country.toLowerCase().includes(q) ||
        (i.state ?? '').toLowerCase().includes(q) ||
        (i.governing_body ?? '').toLowerCase().includes(q) ||
        (i.email ?? '').toLowerCase().includes(q)
      )
    })
  }, [institutions, search, countryFilter])

  function handleChange(field: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  function openNewModal() {
    setEditingId(null)
    setForm(emptyForm)
    setError(null)
    setModalOpen(true)
  }

  function startEdit(inst: Institution) {
    setEditingId(inst.institution_id)
    setForm({
      name: inst.name,
      country: inst.country,
      state: inst.state ?? '',
      governing_body: inst.governing_body ?? '',
      official_phone: inst.official_phone ?? '',
      email: inst.email ?? '',
      po_box: inst.po_box ?? '',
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
    if (!form.name.trim() || !form.country.trim()) {
      setError('Institution name and country are required.')
      return
    }
    setSaving(true)
    setError(null)

    const payload = {
      name: form.name.trim(),
      country: form.country.trim(),
      state: form.state.trim() || null,
      governing_body: form.governing_body.trim() || null,
      official_phone: form.official_phone.trim() || null,
      email: form.email.trim() || null,
      po_box: form.po_box.trim() || null,
    }

    const { error } = editingId
      ? await supabase.from('institutions').update(payload).eq('institution_id', editingId)
      : await supabase.from('institutions').insert(payload)

    if (error) {
      setError(error.message)
      setSaving(false)
      return
    }

    setSaving(false)
    closeModal()
    await loadInstitutions()
  }

  async function handleDelete(id: string, name: string) {
    if (!window.confirm(`Delete "${name}"? This will also remove its linked records.`)) return
    setError(null)
    const { error } = await supabase.from('institutions').delete().eq('institution_id', id)
    if (error) {
      setError(error.message)
      return
    }
    await loadInstitutions()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Institutions Directory
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {institutions.length} registered across {countries.length}{' '}
            {countries.length === 1 ? 'country' : 'countries'}
          </p>
        </div>
        {canEdit && (
          <button type="button" onClick={openNewModal} className="emis-btn-primary">
            <PlusIcon className="h-4 w-4" />
            Add Institution
          </button>
        )}
      </div>

      {error && !modalOpen && <div className="emis-alert-error">{error}</div>}

      <div className="emis-card overflow-hidden p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Showing{' '}
            <span
              className="ml-1 rounded-full px-2 py-0.5 text-xs"
              style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
            >
              {filtered.length}
            </span>
          </span>

          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="emis-input py-1.5 text-xs sm:w-44"
            >
              <option value="all">All Countries</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, state, body..."
              className="emis-input py-1.5 text-xs sm:w-64"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading institutions...
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {institutions.length === 0
              ? 'No institutions registered yet. Click "Add Institution" to create the first one.'
              : 'No institutions match your current filter.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead
                className="text-[11px] uppercase tracking-wider"
                style={{
                  backgroundColor: 'var(--bg-table-head)',
                  color: 'var(--text-muted)',
                }}
              >
                <tr>
                  <th className="rounded-l-xl px-4 py-2.5 font-semibold">Institution</th>
                  <th className="px-4 py-2.5 font-semibold">Location</th>
                  <th className="px-4 py-2.5 font-semibold">Governing Body</th>
                  <th className="px-4 py-2.5 font-semibold">Contact</th>
                  {(canEdit || canDelete) && (
                    <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((inst) => (
                  <tr
                    key={inst.institution_id}
                    className="border-b transition last:border-b-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.backgroundColor = 'var(--bg-table-hover)')
                    }
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {inst.name}
                      </p>
                      {inst.po_box && (
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          P.O. Box {inst.po_box}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--badge-bg)',
                          color: 'var(--badge-text)',
                        }}
                      >
                        {inst.country}
                      </span>
                      {inst.state && (
                        <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                          {inst.state}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {inst.governing_body ?? '—'}
                    </td>
                    <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      <p>{inst.email ?? '—'}</p>
                      {inst.official_phone && (
                        <p style={{ color: 'var(--text-muted)' }}>{inst.official_phone}</p>
                      )}
                    </td>
                    {(canEdit || canDelete) && (
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex justify-end gap-2">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => startEdit(inst)}
                              className="emis-btn-secondary py-1 text-xs"
                            >
                              Edit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(inst.institution_id, inst.name)}
                              className="emis-btn-danger"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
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
          aria-labelledby="inst-modal-title"
        >
          <div
            className="emis-card max-h-[90vh] w-full max-w-lg overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between border-b px-6 py-4"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <h3
                id="inst-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {editingId ? 'Edit Institution' : 'Add Institution'}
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

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Institution Name *
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    placeholder="e.g. Africa Wesleyan University"
                    className="emis-input"
                  />
                </div>
                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Country *
                  </label>
                  <input
                    required
                    value={form.country}
                    onChange={(e) => handleChange('country', e.target.value)}
                    placeholder="e.g. Kenya"
                    className="emis-input"
                  />
                </div>
                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    State / County
                  </label>
                  <input
                    value={form.state}
                    onChange={(e) => handleChange('state', e.target.value)}
                    placeholder="e.g. Nairobi"
                    className="emis-input"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Governing Body
                  </label>
                  <input
                    value={form.governing_body}
                    onChange={(e) => handleChange('governing_body', e.target.value)}
                    className="emis-input"
                  />
                </div>
                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Official Phone
                  </label>
                  <input
                    value={form.official_phone}
                    onChange={(e) => handleChange('official_phone', e.target.value)}
                    className="emis-input"
                  />
                </div>
                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Email
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    placeholder="info@institution.edu"
                    className="emis-input"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    P.O. Box
                  </label>
                  <input
                    value={form.po_box}
                    onChange={(e) => handleChange('po_box', e.target.value)}
                    className="emis-input"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="emis-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="emis-btn-primary">
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Institution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}