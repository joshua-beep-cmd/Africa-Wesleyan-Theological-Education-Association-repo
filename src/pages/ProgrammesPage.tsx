import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import { unwrapOne, type InstitutionOption } from '../lib/types'
import { CloseIcon, PlusIcon } from '../components/Icons'

type Programme = {
  programme_id: string
  institution_id: string
  name: string
  qualification: string | null
  duration_months: number | null
  tuition_fee: number | null
  currency_code: string | null
  min_teaching_qualification: string | null
  institutions: { name: string; country: string } | { name: string; country: string }[] | null
}

type FormState = {
  institution_id: string
  name: string
  qualification: string
  duration_months: string
  tuition_fee: string
  currency_code: string
  min_teaching_qualification: string
}

const emptyForm: FormState = {
  institution_id: '',
  name: '',
  qualification: '',
  duration_months: '',
  tuition_fee: '',
  currency_code: '',
  min_teaching_qualification: '',
}

export default function ProgrammesPage({ role }: { role: string | null }) {
  const canEdit = role === 'admin' || role === 'editor'
  const canDelete = role === 'admin'

  const [programmes, setProgrammes] = useState<Programme[]>([])
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [institutionFilter, setInstitutionFilter] = useState('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function loadData() {
    setLoading(true)
    setError(null)
    const [instRes, progRes] = await Promise.all([
      supabase
        .from('institutions')
        .select('institution_id, name, country')
        .order('name', { ascending: true }),
      supabase
        .from('programmes')
        .select(
          'programme_id, institution_id, name, qualification, duration_months, tuition_fee, currency_code, min_teaching_qualification, institutions(name, country)'
        )
        .order('name', { ascending: true }),
    ])

    if (instRes.error || progRes.error) {
      setError(instRes.error?.message ?? progRes.error?.message ?? 'Failed to load programmes.')
      setLoading(false)
      return
    }
    setInstitutions(instRes.data ?? [])
    setProgrammes((progRes.data as Programme[]) ?? [])
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    async function fetchInitial() {
      const [instRes, progRes] = await Promise.all([
        supabase
          .from('institutions')
          .select('institution_id, name, country')
          .order('name', { ascending: true }),
        supabase
          .from('programmes')
          .select(
            'programme_id, institution_id, name, qualification, duration_months, tuition_fee, currency_code, min_teaching_qualification, institutions(name, country)'
          )
          .order('name', { ascending: true }),
      ])
      if (!active) return
      if (instRes.error || progRes.error) {
        setError(instRes.error?.message ?? progRes.error?.message ?? 'Failed to load programmes.')
        setLoading(false)
        return
      }
      setInstitutions(instRes.data ?? [])
      setProgrammes((progRes.data as Programme[]) ?? [])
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return programmes.filter((p) => {
      if (institutionFilter !== 'all' && p.institution_id !== institutionFilter) return false
      if (!q) return true
      const instName = unwrapOne(p.institutions)?.name ?? ''
      return (
        p.name.toLowerCase().includes(q) ||
        (p.qualification ?? '').toLowerCase().includes(q) ||
        instName.toLowerCase().includes(q)
      )
    })
  }, [programmes, search, institutionFilter])

  function handleChange(field: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  function openNewModal() {
    setEditingId(null)
    setForm({ ...emptyForm, institution_id: institutions[0]?.institution_id ?? '' })
    setError(null)
    setModalOpen(true)
  }

  function startEdit(prog: Programme) {
    setEditingId(prog.programme_id)
    setForm({
      institution_id: prog.institution_id,
      name: prog.name,
      qualification: prog.qualification ?? '',
      duration_months: prog.duration_months ? String(prog.duration_months) : '',
      tuition_fee: prog.tuition_fee !== null ? String(prog.tuition_fee) : '',
      currency_code: prog.currency_code ?? '',
      min_teaching_qualification: prog.min_teaching_qualification ?? '',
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
    setError(null)

    const feeRaw = form.tuition_fee.trim()
    const currencyRaw = form.currency_code.trim().toUpperCase()
    const durationRaw = form.duration_months.trim()

    if ((feeRaw === '') !== (currencyRaw === '')) {
      setError('Enter both Tuition Fee and Currency Code (e.g. KES or USD), or leave both blank.')
      return
    }
    if (currencyRaw && !/^[A-Z]{3}$/.test(currencyRaw)) {
      setError('Currency code must be exactly 3 letters (e.g. KES, USD, EUR).')
      return
    }
    if (durationRaw && (!Number.isInteger(Number(durationRaw)) || Number(durationRaw) < 1)) {
      setError('Duration must be a positive whole number of months.')
      return
    }
    if (feeRaw && Number(feeRaw) < 0) {
      setError('Tuition fee cannot be negative.')
      return
    }

    setSaving(true)
    const payload = {
      institution_id: form.institution_id,
      name: form.name.trim(),
      qualification: form.qualification.trim() || null,
      duration_months: durationRaw ? Number(durationRaw) : null,
      tuition_fee: feeRaw ? Number(feeRaw) : null,
      currency_code: currencyRaw || null,
      min_teaching_qualification: form.min_teaching_qualification.trim() || null,
    }

    const { error } = editingId
      ? await supabase.from('programmes').update(payload).eq('programme_id', editingId)
      : await supabase.from('programmes').insert(payload)

    if (error) {
      setError(error.message)
      setSaving(false)
      return
    }

    setSaving(false)
    closeModal()
    await loadData()
  }

  async function handleDelete(id: string, name: string) {
    if (!window.confirm(`Delete programme "${name}"?`)) return
    setError(null)
    const { error } = await supabase.from('programmes').delete().eq('programme_id', id)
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
            Academic Programmes
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {programmes.length} courses across {institutions.length} institutions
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
            Add Programme
          </button>
        )}
      </div>

      {error && !modalOpen && <div className="emis-alert-error">{error}</div>}

      <div className="emis-card overflow-hidden p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Catalog{' '}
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
              {institutions.map((inst) => (
                <option key={inst.institution_id} value={inst.institution_id}>
                  {inst.name}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search programme or award..."
              className="emis-input py-1.5 text-xs sm:w-64"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading programmes...
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {institutions.length === 0
              ? 'Add an institution in Directory first before creating programmes.'
              : 'No programmes match your current filters.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead
                className="text-[11px] uppercase tracking-wider"
                style={{ backgroundColor: 'var(--bg-table-head)', color: 'var(--text-muted)' }}
              >
                <tr>
                  <th className="rounded-l-xl px-4 py-2.5 font-semibold">Programme</th>
                  <th className="px-4 py-2.5 font-semibold">Institution</th>
                  <th className="px-4 py-2.5 font-semibold">Duration</th>
                  <th className="px-4 py-2.5 font-semibold">Tuition</th>
                  {(canEdit || canDelete) && (
                    <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((prog) => {
                  const inst = unwrapOne(prog.institutions)
                  return (
                    <tr
                      key={prog.programme_id}
                      className="border-b transition last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.backgroundColor = 'var(--bg-table-hover)')
                      }
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td className="px-4 py-3.5">
                        <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {prog.name}
                        </p>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {prog.qualification ?? 'Qualification not set'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {inst?.name ?? '—'}
                      </td>
                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {prog.duration_months ? `${prog.duration_months} months` : '—'}
                      </td>
                      <td
                        className="px-4 py-3.5 text-xs font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {prog.tuition_fee !== null && prog.currency_code
                          ? `${prog.currency_code} ${Number(prog.tuition_fee).toLocaleString()}`
                          : '—'}
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex justify-end gap-2">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => startEdit(prog)}
                                className="emis-btn-secondary py-1 text-xs"
                              >
                                Edit
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(prog.programme_id, prog.name)}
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
          aria-labelledby="prog-modal-title"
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
                id="prog-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {editingId ? 'Edit Programme' : 'Add Programme'}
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
                    Institution *
                  </label>
                  <select
                    required
                    value={form.institution_id}
                    onChange={(e) => handleChange('institution_id', e.target.value)}
                    className="emis-input"
                  >
                    {institutions.map((inst) => (
                      <option key={inst.institution_id} value={inst.institution_id}>
                        {inst.name} ({inst.country})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Programme Name *
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    placeholder="e.g. Bachelor of Theology"
                    className="emis-input"
                  />
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Qualification Awarded
                  </label>
                  <input
                    value={form.qualification}
                    onChange={(e) => handleChange('qualification', e.target.value)}
                    placeholder="e.g. B.Th."
                    className="emis-input"
                  />
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Duration (months)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={form.duration_months}
                    onChange={(e) => handleChange('duration_months', e.target.value)}
                    placeholder="e.g. 48"
                    className="emis-input"
                  />
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Tuition Fee
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.tuition_fee}
                    onChange={(e) => handleChange('tuition_fee', e.target.value)}
                    placeholder="e.g. 120000"
                    className="emis-input"
                  />
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Currency Code (3 letters)
                  </label>
                  <input
                    maxLength={3}
                    value={form.currency_code}
                    onChange={(e) => handleChange('currency_code', e.target.value.toUpperCase())}
                    placeholder="KES or USD"
                    className="emis-input uppercase"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Minimum Teaching Qualification
                  </label>
                  <input
                    value={form.min_teaching_qualification}
                    onChange={(e) => handleChange('min_teaching_qualification', e.target.value)}
                    placeholder="e.g. Master of Divinity"
                    className="emis-input"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="emis-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="emis-btn-primary">
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Programme'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}