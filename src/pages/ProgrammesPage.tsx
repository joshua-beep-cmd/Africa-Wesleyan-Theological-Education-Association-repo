import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import {
  DELIVERY_MODE_LABELS,
  DELIVERY_MODE_OPTIONS,
  unwrapOne,
  type DeliveryMode,
  type InstitutionOption,
} from '../lib/types'
import { ArrowUpRightIcon, CloseIcon, PlusIcon } from '../components/Icons'

type JoinedInstitution = {
  institution_id: string
  name: string
  country: string
}

type ProgrammeRow = {
  programme_id: string
  institution_id: string
  name: string
  qualification: string | null
  duration_months: number | null
  tuition_fee: number | null
  currency_code: string | null
  last_revised_on?: string | null
  delivery_modes?: DeliveryMode[]
  institutions: JoinedInstitution | JoinedInstitution[] | null
}

type FormState = {
  institution_id: string
  name: string
  qualification: string
  duration_months: string
  tuition_fee: string
  currency_code: string
  last_revised_on: string
  delivery_modes: DeliveryMode[]
}

const emptyForm: FormState = {
  institution_id: '',
  name: '',
  qualification: '',
  duration_months: '',
  tuition_fee: '',
  currency_code: '',
  last_revised_on: '',
  delivery_modes: [],
}

function isMissingRelationError(message: string | undefined): boolean {
  if (!message) return false
  const lower = message.toLowerCase()
  return lower.includes('does not exist') || lower.includes('could not find the table')
}

function isMissingLastRevisedColumnError(message: string | undefined): boolean {
  if (!message) return false
  const lower = message.toLowerCase()
  return (
    lower.includes('last_revised_on') &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('could not find'))
  )
}

function formatRevisionDate(isoDate: string | null | undefined): string | null {
  if (!isoDate) return null
  const parts = isoDate.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate
  const [year, month, day] = parts
  const date = new Date(year, month - 1, day)
  if (Number.isNaN(date.getTime())) return isoDate
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

async function fetchProgrammesData(): Promise<{
  programmes: ProgrammeRow[]
  institutions: InstitutionOption[]
  courseCounts: Record<string, number>
  coursesTableMissing: boolean
  lastRevisedColumnMissing: boolean
  errorMessage: string | null
}> {
  const [progWithRevRes, instRes, pcRes] = await Promise.all([
    supabase
      .from('programmes')
      .select(
        'programme_id, institution_id, name, qualification, duration_months, tuition_fee, currency_code, last_revised_on, delivery_modes, institutions(institution_id, name, country)'
      )
      .order('name', { ascending: true }),
    supabase
      .from('institutions')
      .select('institution_id, name, country')
      .order('name', { ascending: true }),
    supabase.from('programme_courses').select('programme_id'),
  ])

  let lastRevisedColumnMissing = false
  let programmes: ProgrammeRow[]
  let progError: string | null

  if (progWithRevRes.error && isMissingLastRevisedColumnError(progWithRevRes.error.message)) {
    lastRevisedColumnMissing = true
    const fallback = await supabase
      .from('programmes')
      .select(
        'programme_id, institution_id, name, qualification, duration_months, tuition_fee, currency_code, delivery_modes, institutions(institution_id, name, country)'
      )
      .order('name', { ascending: true })
    programmes = (fallback.data as ProgrammeRow[]) ?? []
    progError = fallback.error?.message ?? null
  } else {
    programmes = (progWithRevRes.data as ProgrammeRow[]) ?? []
    progError = progWithRevRes.error?.message ?? null
  }

  const coursesTableMissing = Boolean(pcRes.error && isMissingRelationError(pcRes.error.message))
  const courseCounts: Record<string, number> = {}
  if (!pcRes.error && pcRes.data) {
    for (const row of pcRes.data) {
      courseCounts[row.programme_id] = (courseCounts[row.programme_id] ?? 0) + 1
    }
  }

  return {
    programmes,
    institutions: (instRes.data as InstitutionOption[]) ?? [],
    courseCounts,
    coursesTableMissing,
    lastRevisedColumnMissing,
    errorMessage: progError ?? instRes.error?.message ?? null,
  }
}

export default function ProgrammesPage({
  role,
  onOpenProgramme,
}: {
  role: string | null
  onOpenProgramme: (programmeId: string) => void
}) {
  const canEdit = role === 'admin'
  const canDelete = role === 'admin'

  const [programmes, setProgrammes] = useState<ProgrammeRow[]>([])
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([])
  const [courseCounts, setCourseCounts] = useState<Record<string, number>>({})
  const [coursesTableMissing, setCoursesTableMissing] = useState(false)
  const [lastRevisedColumnMissing, setLastRevisedColumnMissing] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [institutionFilter, setInstitutionFilter] = useState('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<ProgrammeRow | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [saving, setSaving] = useState(false)

  async function loadData() {
    setLoading(true)
    setError(null)
    const result = await fetchProgrammesData()
    if (result.errorMessage) {
      setError(result.errorMessage)
      setLoading(false)
      return
    }
    setProgrammes(result.programmes)
    setInstitutions(result.institutions)
    setCourseCounts(result.courseCounts)
    setCoursesTableMissing(result.coursesTableMissing)
    setLastRevisedColumnMissing(result.lastRevisedColumnMissing)
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    async function init() {
      const result = await fetchProgrammesData()
      if (!active) return
      if (result.errorMessage) {
        setError(result.errorMessage)
        setLoading(false)
        return
      }
      setProgrammes(result.programmes)
      setInstitutions(result.institutions)
      setCourseCounts(result.courseCounts)
      setCoursesTableMissing(result.coursesTableMissing)
      setLastRevisedColumnMissing(result.lastRevisedColumnMissing)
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
        setEditing(null)
        setForm(emptyForm)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [modalOpen])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return programmes.filter((prog) => {
      if (institutionFilter !== 'all' && prog.institution_id !== institutionFilter) {
        return false
      }
      if (!q) return true
      const inst = unwrapOne(prog.institutions)
      return (
        prog.name.toLowerCase().includes(q) ||
        (prog.qualification ?? '').toLowerCase().includes(q) ||
        (inst?.name ?? '').toLowerCase().includes(q) ||
        (inst?.country ?? '').toLowerCase().includes(q) ||
        (prog.delivery_modes ?? []).some((m) =>
          DELIVERY_MODE_LABELS[m]?.toLowerCase().includes(q)
        )
      )
    })
  }, [programmes, search, institutionFilter])

  const editingHasCourses = editing ? (courseCounts[editing.programme_id] ?? 0) > 0 : false

  function handleChange(field: Exclude<keyof FormState, 'delivery_modes'>, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  function toggleDeliveryMode(mode: DeliveryMode) {
    setForm((prev) => ({
      ...prev,
      delivery_modes: prev.delivery_modes.includes(mode)
        ? prev.delivery_modes.filter((m) => m !== mode)
        : [...prev.delivery_modes, mode],
    }))
  }

  function openNewModal() {
    setEditing(null)
    setForm({
      ...emptyForm,
      institution_id: institutionFilter !== 'all' ? institutionFilter : '',
    })
    setError(null)
    setModalOpen(true)
  }

  function startEdit(prog: ProgrammeRow) {
    setEditing(prog)
    setForm({
      institution_id: prog.institution_id,
      name: prog.name,
      qualification: prog.qualification ?? '',
      duration_months: prog.duration_months !== null ? String(prog.duration_months) : '',
      tuition_fee: prog.tuition_fee !== null ? String(prog.tuition_fee) : '',
      currency_code: prog.currency_code ?? '',
      last_revised_on: prog.last_revised_on ?? '',
      delivery_modes: prog.delivery_modes ?? [],
    })
    setError(null)
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setEditing(null)
    setForm(emptyForm)
  }

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!form.institution_id || !form.name.trim()) {
      setError('Institution and programme name are required.')
      return
    }

    let durationMonths: number | null = null
    if (form.duration_months.trim() !== '') {
      const parsedDuration = Number(form.duration_months.trim())
      if (!Number.isInteger(parsedDuration) || parsedDuration < 1) {
        setError('Duration must be a whole number of months (1 or greater).')
        return
      }
      durationMonths = parsedDuration
    }

    let tuitionFee: number | null = null
    const currencyCode = form.currency_code.trim().toUpperCase() || null
    if (form.tuition_fee.trim() !== '') {
      const parsedFee = Number(form.tuition_fee.trim())
      if (!Number.isFinite(parsedFee) || parsedFee < 0) {
        setError('Tuition fee must be a valid non-negative number.')
        return
      }
      if (!currencyCode) {
        setError('Please enter a currency code (e.g. USD, KES) when setting a tuition fee.')
        return
      }
      tuitionFee = parsedFee
    }

    const revisedOn = form.last_revised_on.trim() || null
    if (!lastRevisedColumnMissing && revisedOn) {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(revisedOn) ||
        revisedOn < '1900-01-01' ||
        revisedOn > '2100-12-31'
      ) {
        setError('Last revised date must be a valid date between 1900-01-01 and 2100-12-31.')
        return
      }
    }

    setSaving(true)
    setError(null)

    const payload: {
      institution_id: string
      name: string
      qualification: string | null
      duration_months: number | null
      tuition_fee: number | null
      currency_code: string | null
      delivery_modes: DeliveryMode[]
      last_revised_on?: string | null
    } = {
      institution_id: form.institution_id,
      name: form.name.trim(),
      qualification: form.qualification.trim() || null,
      duration_months: durationMonths,
      tuition_fee: tuitionFee,
      currency_code: currencyCode,
      delivery_modes: form.delivery_modes,
    }

    if (!lastRevisedColumnMissing) {
      payload.last_revised_on = revisedOn
    }

    if (editing) {
      const { error: updErr } = await supabase
        .from('programmes')
        .update(payload)
        .eq('programme_id', editing.programme_id)
      if (updErr) {
        setError(updErr.message)
        setSaving(false)
        return
      }
    } else {
      const { error: insErr } = await supabase.from('programmes').insert(payload)
      if (insErr) {
        setError(insErr.message)
        setSaving(false)
        return
      }
    }

    setSaving(false)
    closeModal()
    await loadData()
  }

  async function handleDelete(prog: ProgrammeRow) {
    if (
      !window.confirm(
        `Delete "${prog.name}"? This removes its course links from this programme. Courses remain in the institution's shared catalog.`
      )
    ) {
      return
    }
    setError(null)
    const { error: delErr } = await supabase
      .from('programmes')
      .delete()
      .eq('programme_id', prog.programme_id)
    if (delErr) {
      setError(delErr.message)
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
            {programmes.length} {programmes.length === 1 ? 'programme' : 'programmes'} across{' '}
            {institutions.length} {institutions.length === 1 ? 'institution' : 'institutions'} ·
            Click a programme to view and manage its courses
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openNewModal}
            disabled={institutions.length === 0}
            className="emis-btn-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PlusIcon className="h-4 w-4" />
            Add Programme
          </button>
        )}
      </div>

      {coursesTableMissing && (
        <div className="emis-alert-info">
          Course counts and course management are paused until you run{' '}
          <strong>004_institution_logos_courses_students.sql</strong> in your Supabase SQL Editor.
        </div>
      )}

      {lastRevisedColumnMissing && (
        <div className="emis-alert-info">
          Programme revision dates are paused until you run{' '}
          <strong>005_programme_last_revised.sql</strong> in your Supabase SQL Editor. Everything
          else works normally.
        </div>
      )}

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
              value={institutionFilter}
              onChange={(e) => setInstitutionFilter(e.target.value)}
              className="emis-input py-1.5 text-xs sm:w-56"
            >
              <option value="all">All Institutions</option>
              {institutions.map((inst) => (
                <option key={inst.institution_id} value={inst.institution_id}>
                  {inst.name} ({inst.country})
                </option>
              ))}
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search programme, qualification, mode..."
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
            {programmes.length === 0
              ? 'No programmes recorded yet. Add an institution first, then click "Add Programme".'
              : 'No programmes match your current filter.'}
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
                  <th className="px-4 py-2.5 font-semibold">Courses</th>
                  <th className="px-4 py-2.5 font-semibold">Delivery Modes</th>
                  <th className="px-4 py-2.5 font-semibold">Duration</th>
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Last Revised</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Tuition</th>
                  {(canEdit || canDelete) && (
                    <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((prog) => {
                  const inst = unwrapOne(prog.institutions)
                  const count = courseCounts[prog.programme_id] ?? 0
                  const revisedLabel = formatRevisionDate(prog.last_revised_on)
                  const modes = prog.delivery_modes ?? []
                  return (
                    <tr
                      key={prog.programme_id}
                      onClick={() => onOpenProgramme(prog.programme_id)}
                      className="cursor-pointer border-b transition last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.backgroundColor = 'var(--bg-table-hover)')
                      }
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onOpenProgramme(prog.programme_id)
                            }}
                            className="cursor-pointer text-left font-semibold hover:underline focus:underline focus:outline-none"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {prog.name}
                          </button>
                          <ArrowUpRightIcon className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                        </div>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {prog.qualification ?? 'Qualification not set'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                          {inst?.name ?? '—'}
                        </p>
                        {inst?.country && (
                          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {inst.country}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                          style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                        >
                          {coursesTableMissing
                            ? '—'
                            : `${count} ${count === 1 ? 'course' : 'courses'}`}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        {modes.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {modes.map((mode) => (
                              <span
                                key={mode}
                                className="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
                                style={{
                                  backgroundColor: 'var(--badge-bg)',
                                  color: 'var(--badge-text)',
                                }}
                              >
                                {DELIVERY_MODE_LABELS[mode] ?? mode}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {prog.duration_months ? `${prog.duration_months} months` : '—'}
                      </td>
                      <td
                        className="px-4 py-3.5 text-xs whitespace-nowrap"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {revisedLabel ?? '—'}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right text-xs font-semibold whitespace-nowrap"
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
                                onClick={(e) => {
                                  e.stopPropagation()
                                  startEdit(prog)
                                }}
                                className="emis-btn-secondary py-1 text-xs"
                              >
                                Edit
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleDelete(prog)
                                }}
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
            className="emis-card max-h-[92vh] w-full max-w-lg overflow-y-auto shadow-2xl"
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
                {editing ? 'Edit Programme' : 'Add Programme'}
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
                    disabled={editingHasCourses}
                    value={form.institution_id}
                    onChange={(e) => handleChange('institution_id', e.target.value)}
                    className="emis-input disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="">Select institution...</option>
                    {institutions.map((inst) => (
                      <option key={inst.institution_id} value={inst.institution_id}>
                        {inst.name} ({inst.country})
                      </option>
                    ))}
                  </select>
                  {editingHasCourses && (
                    <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Unlink all courses from this programme before moving it to another
                      institution.
                    </p>
                  )}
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

                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Qualification
                  </label>
                  <input
                    value={form.qualification}
                    onChange={(e) => handleChange('qualification', e.target.value)}
                    placeholder="e.g. B.Th., Diploma, Certificate"
                    className="emis-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Delivery Modes
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {DELIVERY_MODE_OPTIONS.map((mode) => {
                      const selected = form.delivery_modes.includes(mode)
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => toggleDeliveryMode(mode)}
                          aria-pressed={selected}
                          className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition"
                          style={{
                            backgroundColor: selected ? 'var(--accent)' : 'var(--bg-input)',
                            color: selected ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                            border: selected
                              ? '1px solid var(--accent)'
                              : '1px solid var(--border-subtle)',
                          }}
                        >
                          {DELIVERY_MODE_LABELS[mode]}
                        </button>
                      )
                    })}
                  </div>
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Optional — select all modes offered for this programme.
                  </p>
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
                    Currency Code
                  </label>
                  <input
                    maxLength={10}
                    value={form.currency_code}
                    onChange={(e) => handleChange('currency_code', e.target.value.toUpperCase())}
                    placeholder="e.g. USD, KES"
                    className="emis-input uppercase"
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
                    placeholder="e.g. 1200"
                    className="emis-input"
                  />
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Last Revised
                  </label>
                  <input
                    type="date"
                    min="1900-01-01"
                    max="2100-12-31"
                    disabled={lastRevisedColumnMissing}
                    value={form.last_revised_on}
                    onChange={(e) => handleChange('last_revised_on', e.target.value)}
                    className="emis-input disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {lastRevisedColumnMissing
                      ? 'Run 005_programme_last_revised.sql to enable this field.'
                      : 'Optional — date the curriculum was last updated.'}
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="emis-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="emis-btn-primary">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Programme'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}