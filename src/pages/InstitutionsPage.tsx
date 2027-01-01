import { useEffect, useMemo, useState, type ChangeEvent, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import {
  ALLOWED_PHOTO_TYPES,
  createSignedLogoMap,
  getGoverningBodies,
  getInitials,
  isMissingLogoColumnError,
  validatePhotoFile,
  type Institution,
} from '../lib/types'
import {
  AFRICA_COUNTRIES,
  OTHER_COUNTRIES,
  findCountryByName,
  formatInternationalPhone,
  getDialCodeForCountry,
  stripDialCodeForEdit,
} from '../lib/countries'
import { CameraIcon, CloseIcon, PlusIcon } from '../components/Icons'

type FormState = {
  name: string
  country: string
  state: string
  governing_bodies: string[]
  official_phone: string
  email: string
  po_box: string
}

const emptyForm: FormState = {
  name: '',
  country: '',
  state: '',
  governing_bodies: [],
  official_phone: '',
  email: '',
  po_box: '',
}

async function fetchAllInstitutions(): Promise<{
  rows: Institution[]
  logoColumnMissing: boolean
  errorMessage: string | null
}> {
  let logoColumnMissing = false
  let rows: Institution[]
  let errorMessage: string | null

  const withLogo = await supabase
    .from('institutions')
    .select(
      'institution_id, name, country, state, governing_body, governing_bodies, official_phone, email, po_box, logo_path'
    )
    .order('name', { ascending: true })

  if (withLogo.error && isMissingLogoColumnError(withLogo.error.message)) {
    logoColumnMissing = true
    const fallback = await supabase
      .from('institutions')
      .select(
        'institution_id, name, country, state, governing_body, governing_bodies, official_phone, email, po_box'
      )
      .order('name', { ascending: true })
    rows = (fallback.data as Institution[]) ?? []
    errorMessage = fallback.error?.message ?? null
  } else {
    rows = (withLogo.data as Institution[]) ?? []
    errorMessage = withLogo.error?.message ?? null
  }

  return { rows, logoColumnMissing, errorMessage }
}

export default function InstitutionsPage({
  role,
  onOpenInstitution,
}: {
  role: string | null
  onOpenInstitution: (institutionId: string) => void
}) {
  const canEdit = role === 'admin'
  const canDelete = role === 'admin'

  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [logoUrls, setLogoUrls] = useState<Record<string, string>>({})
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({})
  const [logoColumnMissing, setLogoColumnMissing] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [countryFilter, setCountryFilter] = useState('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Institution | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [governingBodyDraft, setGoverningBodyDraft] = useState('')

  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [removeExistingLogo, setRemoveExistingLogo] = useState(false)
  const [saving, setSaving] = useState(false)

  const selectedCountry = findCountryByName(form.country)
  const activeDialCode = selectedCountry?.dialCode ?? ''
  const phoneHasLeadingZero = form.official_phone.trim().startsWith('0')
  const phonePreview = formatInternationalPhone(activeDialCode, form.official_phone)

  async function loadInstitutions() {
    setLoading(true)
    setError(null)
    const { rows, logoColumnMissing: missingCol, errorMessage } = await fetchAllInstitutions()

    if (errorMessage) {
      setError(errorMessage)
      setLoading(false)
      return
    }

    setLogoColumnMissing(missingCol)
    setInstitutions(rows)
    setBrokenLogos({})

    if (!missingCol) {
      const signed = await createSignedLogoMap(rows.map((r) => r.logo_path))
      setLogoUrls(signed)
    } else {
      setLogoUrls({})
    }
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    async function init() {
      const { rows, logoColumnMissing: missingCol, errorMessage } = await fetchAllInstitutions()
      if (!active) return

      if (errorMessage) {
        setError(errorMessage)
        setLoading(false)
        return
      }

      setLogoColumnMissing(missingCol)
      setInstitutions(rows)

      if (!missingCol) {
        const signed = await createSignedLogoMap(rows.map((r) => r.logo_path))
        if (!active) return
        setLogoUrls(signed)
      }
      setLoading(false)
    }
    init()
    return () => {
      active = false
    }
  }, [])

  // Revoke preview object URL on change or unmount
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    if (!modalOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setModalOpen(false)
        setEditing(null)
        setForm(emptyForm)
        setGoverningBodyDraft('')
        setLogoFile(null)
        setPreviewUrl(null)
        setRemoveExistingLogo(false)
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
        getGoverningBodies(i).some((b) => b.toLowerCase().includes(q)) ||
        (i.email ?? '').toLowerCase().includes(q)
      )
    })
  }, [institutions, search, countryFilter])

  function getLogoUrl(logoPath: string | null | undefined): string | null {
    if (!logoPath || brokenLogos[logoPath]) return null
    return logoUrls[logoPath] ?? null
  }

  function handleChange(field: keyof Omit<FormState, 'governing_bodies'>, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  function addGoverningBody() {
    const trimmed = governingBodyDraft.trim()
    if (!trimmed) return
    setForm((prev) => {
      if (prev.governing_bodies.some((b) => b.toLowerCase() === trimmed.toLowerCase())) {
        return prev
      }
      return { ...prev, governing_bodies: [...prev.governing_bodies, trimmed] }
    })
    setGoverningBodyDraft('')
  }

  function removeGoverningBody(name: string) {
    setForm((prev) => ({
      ...prev,
      governing_bodies: prev.governing_bodies.filter((b) => b !== name),
    }))
  }

  function handleSelectLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const validationError = validatePhotoFile(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setError(null)
    setRemoveExistingLogo(false)
    setLogoFile(file)
    setPreviewUrl(URL.createObjectURL(file))
  }

  function openNewModal() {
    setEditing(null)
    setForm(emptyForm)
    setGoverningBodyDraft('')
    setLogoFile(null)
    setPreviewUrl(null)
    setRemoveExistingLogo(false)
    setError(null)
    setModalOpen(true)
  }

  function startEdit(inst: Institution) {
    const matchedCountry = findCountryByName(inst.country)
    const normalizedCountry = matchedCountry?.name ?? inst.country
    setEditing(inst)
    setForm({
      name: inst.name,
      country: normalizedCountry,
      state: inst.state ?? '',
      governing_bodies: getGoverningBodies(inst),
      official_phone: stripDialCodeForEdit(inst.official_phone, normalizedCountry),
      email: inst.email ?? '',
      po_box: inst.po_box ?? '',
    })
    setGoverningBodyDraft('')
    setLogoFile(null)
    setPreviewUrl(null)
    setRemoveExistingLogo(false)
    setError(null)
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setEditing(null)
    setForm(emptyForm)
    setGoverningBodyDraft('')
    setLogoFile(null)
    setPreviewUrl(null)
    setRemoveExistingLogo(false)
  }

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!form.name.trim() || !form.country.trim()) {
      setError('Institution name and country are required.')
      return
    }

    setSaving(true)
    setError(null)

    const draft = governingBodyDraft.trim()
    const finalBodies =
      draft && !form.governing_bodies.some((b) => b.toLowerCase() === draft.toLowerCase())
        ? [...form.governing_bodies, draft]
        : form.governing_bodies

    const payload = {
      name: form.name.trim(),
      country: form.country.trim(),
      state: form.state.trim() || null,
      governing_bodies: finalBodies,
      governing_body: finalBodies[0] ?? null, // keep legacy column in sync temporarily
      official_phone: formatInternationalPhone(
        getDialCodeForCountry(form.country),
        form.official_phone
      ),
      email: form.email.trim() || null,
      po_box: form.po_box.trim() || null,
    }

    let targetInstitutionId: string
    let previousLogoPath: string | null

    if (editing) {
      targetInstitutionId = editing.institution_id
      previousLogoPath = editing.logo_path ?? null
      const { error: updErr } = await supabase
        .from('institutions')
        .update(payload)
        .eq('institution_id', targetInstitutionId)
      if (updErr) {
        setError(updErr.message)
        setSaving(false)
        return
      }
    } else {
      previousLogoPath = null
      const { data: created, error: insErr } = await supabase
        .from('institutions')
        .insert(payload)
        .select('institution_id')
        .single()
      if (insErr || !created) {
        setError(insErr?.message ?? 'Could not create institution.')
        setSaving(false)
        return
      }
      targetInstitutionId = created.institution_id
    }

    // Handle logo upload / replacement / removal after record exists
    let logoWarning: string | null = null
    if (!logoColumnMissing && (logoFile || removeExistingLogo)) {
      if (logoFile) {
        const ext = ALLOWED_PHOTO_TYPES[logoFile.type]
        const storagePath = `${targetInstitutionId}/${crypto.randomUUID()}.${ext}`
        const { error: uploadErr } = await supabase.storage
          .from('institution-logos')
          .upload(storagePath, logoFile, {
            contentType: logoFile.type,
            upsert: false,
          })

        if (uploadErr) {
          logoWarning = `Institution saved, but logo upload failed: ${uploadErr.message}`
        } else {
          const { error: pathErr } = await supabase
            .from('institutions')
            .update({ logo_path: storagePath })
            .eq('institution_id', targetInstitutionId)

          if (pathErr) {
            await supabase.storage.from('institution-logos').remove([storagePath])
            logoWarning = `Institution saved, but could not link logo: ${pathErr.message}`
          } else if (previousLogoPath) {
            await supabase.storage.from('institution-logos').remove([previousLogoPath])
          }
        }
      } else if (removeExistingLogo && previousLogoPath) {
        const { error: clearErr } = await supabase
          .from('institutions')
          .update({ logo_path: null })
          .eq('institution_id', targetInstitutionId)
        if (clearErr) {
          logoWarning = `Institution saved, but could not remove logo: ${clearErr.message}`
        } else {
          await supabase.storage.from('institution-logos').remove([previousLogoPath])
        }
      }
    }

    setSaving(false)
    closeModal()
    await loadInstitutions()
    if (logoWarning) setError(logoWarning)
  }

  async function handleDelete(inst: Institution) {
    if (
      !window.confirm(
        `Delete "${inst.name}"? This will permanently remove all linked programmes, courses, leaders, teachers, accreditations, and student/graduation records.`
      )
    ) {
      return
    }
    setError(null)
    const { error } = await supabase
      .from('institutions')
      .delete()
      .eq('institution_id', inst.institution_id)
    if (error) {
      setError(error.message)
      return
    }
    if (!logoColumnMissing && inst.logo_path) {
      await supabase.storage.from('institution-logos').remove([inst.logo_path])
    }
    await loadInstitutions()
  }

  const modalLogoSrc = removeExistingLogo
    ? null
    : (previewUrl ?? getLogoUrl(editing?.logo_path))

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Institutions Directory
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {institutions.length} registered across {countries.length}{' '}
            {countries.length === 1 ? 'country' : 'countries'} · Click an institution to view its
            full profile
          </p>
        </div>
        {canEdit && (
          <button type="button" onClick={openNewModal} className="emis-btn-primary">
            <PlusIcon className="h-4 w-4" />
            Add Institution
          </button>
        )}
      </div>

      {logoColumnMissing && (
        <div className="emis-alert-info">
          Logo uploads are paused until you run{' '}
          <strong>004_institution_logos_courses_students.sql</strong> in your Supabase SQL Editor.
          Institution details still work normally.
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
                  <th className="px-4 py-2.5 font-semibold">Governing Bodies</th>
                  <th className="px-4 py-2.5 font-semibold">Contact</th>
                  {(canEdit || canDelete) && (
                    <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((inst) => {
                  const logoSrc = getLogoUrl(inst.logo_path)
                  const bodies = getGoverningBodies(inst)
                  return (
                    <tr
                      key={inst.institution_id}
                      onClick={() => onOpenInstitution(inst.institution_id)}
                      className="cursor-pointer border-b transition last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.backgroundColor = 'var(--bg-table-hover)')
                      }
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border text-xs font-bold"
                            style={{
                              backgroundColor: logoSrc ? '#ffffff' : 'var(--accent-soft)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--accent-soft-text)',
                            }}
                          >
                            {logoSrc ? (
                              <img
                                src={logoSrc}
                                alt={`${inst.name} logo`}
                                className="h-full w-full object-contain p-0.5"
                                onError={() => {
                                  const path = inst.logo_path
                                  if (path) {
                                    setBrokenLogos((prev) => ({ ...prev, [path]: true }))
                                  }
                                }}
                              />
                            ) : (
                              getInitials(inst.name)
                            )}
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onOpenInstitution(inst.institution_id)
                              }}
                              className="cursor-pointer text-left font-semibold hover:underline focus:underline focus:outline-none"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {inst.name}
                            </button>
                            {inst.po_box && (
                              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                P.O. Box {inst.po_box}
                              </p>
                            )}
                          </div>
                        </div>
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
                        {bodies.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {bodies.map((body, idx) => (
                              <span
                                key={`${body}-${idx}`}
                                className="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium"
                                style={{
                                  backgroundColor: 'var(--badge-bg)',
                                  color: 'var(--badge-text)',
                                }}
                              >
                                {body}
                              </span>
                            ))}
                          </div>
                        ) : (
                          '—'
                        )}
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
                                onClick={(e) => {
                                  e.stopPropagation()
                                  startEdit(inst)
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
                                  handleDelete(inst)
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
          aria-labelledby="inst-modal-title"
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
                id="inst-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {editing ? 'Edit Institution' : 'Add Institution'}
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

              {/* Institution Logo Uploader */}
              <div
                className="flex items-center gap-4 rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border text-xl font-bold"
                  style={{
                    backgroundColor: modalLogoSrc ? '#ffffff' : 'var(--accent-soft)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--accent-soft-text)',
                  }}
                >
                  {modalLogoSrc ? (
                    <img
                      src={modalLogoSrc}
                      alt="Institution logo preview"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    getInitials(form.name || 'IN')
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Institution Logo
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    JPEG, PNG, or WebP · Max 5 MB (private storage)
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <label
                      className={`emis-btn-secondary cursor-pointer py-1 text-xs ${
                        logoColumnMissing ? 'pointer-events-none opacity-50' : ''
                      }`}
                    >
                      <CameraIcon className="h-3.5 w-3.5" />
                      {modalLogoSrc ? 'Change Logo' : 'Upload Logo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={logoColumnMissing}
                        onChange={handleSelectLogo}
                        className="sr-only"
                      />
                    </label>

                    {(modalLogoSrc || logoFile) && !logoColumnMissing && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoFile(null)
                          setPreviewUrl(null)
                          setRemoveExistingLogo(true)
                        }}
                        className="emis-btn-danger"
                      >
                        Remove Logo
                      </button>
                    )}
                  </div>
                </div>
              </div>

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
                  <select
                    required
                    value={form.country}
                    onChange={(e) => handleChange('country', e.target.value)}
                    className="emis-input"
                  >
                    <option value="">Select country...</option>
                    {form.country && !selectedCountry && (
                      <option value={form.country}>{form.country}</option>
                    )}
                    <optgroup label="Africa">
                      {AFRICA_COUNTRIES.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name} ({c.dialCode})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Other Countries">
                      {OTHER_COUNTRIES.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name} ({c.dialCode})
                        </option>
                      ))}
                    </optgroup>
                  </select>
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
                    Governing Bodies
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={governingBodyDraft}
                      onChange={(e) => setGoverningBodyDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addGoverningBody()
                        }
                      }}
                      placeholder="Type a governing body and press Enter or click Add"
                      className="emis-input"
                    />
                    <button
                      type="button"
                      onClick={addGoverningBody}
                      className="emis-btn-secondary shrink-0"
                    >
                      Add
                    </button>
                  </div>
                  {form.governing_bodies.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {form.governing_bodies.map((body, idx) => (
                        <span
                          key={`${body}-${idx}`}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
                          style={{
                            backgroundColor: 'var(--badge-bg)',
                            color: 'var(--badge-text)',
                          }}
                        >
                          {body}
                          <button
                            type="button"
                            onClick={() => removeGoverningBody(body)}
                            aria-label={`Remove ${body}`}
                            className="cursor-pointer rounded-full p-0.5 opacity-70 transition hover:opacity-100"
                          >
                            <CloseIcon className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Official Phone
                  </label>
                  <div
                    className="flex overflow-hidden rounded-xl border transition focus-within:border-blue-500"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-input)',
                    }}
                  >
                    <span
                      className="flex shrink-0 items-center border-r px-3 text-sm font-semibold"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-card-muted)',
                        color: activeDialCode ? 'var(--text-primary)' : 'var(--text-muted)',
                      }}
                    >
                      {activeDialCode || 'Code'}
                    </span>
                    <input
                      type="tel"
                      value={form.official_phone}
                      onChange={(e) => handleChange('official_phone', e.target.value)}
                      placeholder={activeDialCode ? 'e.g. 712 345 678' : 'Select country first'}
                      className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                  </div>
                  {phonePreview && (
                    <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Saves as: <span className="font-semibold">{phonePreview}</span>
                    </p>
                  )}
                  {activeDialCode && phoneHasLeadingZero && (
                    <p className="mt-0.5 text-[11px]" style={{ color: '#d97706' }}>
                      Starts with 0 — most countries drop the leading 0 after {activeDialCode}{' '}
                      (exceptions like Côte d&apos;Ivoire and Italy keep it).
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2">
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
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Institution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}