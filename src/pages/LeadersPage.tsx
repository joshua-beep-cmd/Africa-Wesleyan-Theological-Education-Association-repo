import { useEffect, useMemo, useState, type ChangeEvent, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import {
  ALLOWED_PHOTO_TYPES,
  LEADER_ROLE_LABELS,
  createSignedPhotoMap,
  getInitials,
  getQualifications,
  isMissingPhotoColumnError,
  unwrapOne,
  validatePhotoFile,
  type InstitutionOption,
  type LeaderRole,
  type PersonRow,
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
import { PhoneInput } from '../components/PhoneInput'
import Tooltip from '../components/Tooltip'

type LeaderRecord = {
  leader_id: string
  institution_id: string
  person_id: string
  role: LeaderRole
  institutions: { name: string; country: string } | { name: string; country: string }[] | null
  persons: PersonRow | PersonRow[] | null
}

type FormState = {
  personMode: 'new' | 'existing'
  existing_person_id: string
  institution_id: string
  role: LeaderRole
  full_name: string
  qualifications: string[]
  email: string
  phone: string
}

const ROLE_OPTIONS = Object.keys(LEADER_ROLE_LABELS) as LeaderRole[]

const emptyForm: FormState = {
  personMode: 'new',
  existing_person_id: '',
  institution_id: '',
  role: 'principal',
  full_name: '',
  qualifications: [],
  email: '',
  phone: '',
}

const COUNTRIES_BY_DIAL_LENGTH = [...AFRICA_COUNTRIES, ...OTHER_COUNTRIES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length
)

function resolveCountryName(name: string | null | undefined): string {
  if (!name) return ''
  return findCountryByName(name)?.name ?? name
}

function parsePhoneForEdit(
  rawPhone: string | null | undefined,
  fallbackCountry: string
): { country: string; local: string } {
  const normalizedFallback = resolveCountryName(fallbackCountry)
  const trimmed = (rawPhone ?? '').trim()
  if (!trimmed) {
    return { country: normalizedFallback, local: '' }
  }

  // Prefer the institution's own country first for shared dial codes (e.g. +1)
  const fallbackDial = getDialCodeForCountry(normalizedFallback)
  if (fallbackDial && trimmed.startsWith(fallbackDial)) {
    return {
      country: normalizedFallback,
      local: stripDialCodeForEdit(trimmed, normalizedFallback),
    }
  }

  const match = COUNTRIES_BY_DIAL_LENGTH.find((c) => trimmed.startsWith(c.dialCode))
  if (match) {
    return {
      country: match.name,
      local: stripDialCodeForEdit(trimmed, match.name),
    }
  }

  return {
    country: normalizedFallback,
    local: stripDialCodeForEdit(trimmed, normalizedFallback),
  }
}

export default function LeadersPage({ role }: { role: string | null }) {
  const canEdit = role === 'admin'
  const canDelete = role === 'admin'

  const [leaders, setLeaders] = useState<LeaderRecord[]>([])
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([])
  const [people, setPeople] = useState<PersonRow[]>([])
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({})
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({})
  const [photoColumnMissing, setPhotoColumnMissing] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [institutionFilter, setInstitutionFilter] = useState('all')
  const [roleFilter, setRoleFilter] = useState('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [viewing, setViewing] = useState<LeaderRecord | null>(null)
  const [editing, setEditing] = useState<LeaderRecord | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [qualificationDraft, setQualificationDraft] = useState('')
  const [phoneCountry, setPhoneCountry] = useState('')

  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false)
  const [saving, setSaving] = useState(false)

  async function fetchAll(): Promise<{
    institutions: InstitutionOption[]
    people: PersonRow[]
    leaders: LeaderRecord[]
    missingCol: boolean
    errorMessage: string | null
  }> {
    const instPromise = supabase
      .from('institutions')
      .select('institution_id, name, country')
      .order('name', { ascending: true })

    let missingCol = false
    let peopleData: PersonRow[]
    let peopleError: string | null

    const peopleWithPhoto = await supabase
      .from('persons')
      .select('person_id, full_name, highest_qualification, qualifications, email, phone, photo_path')
      .order('full_name', { ascending: true })

    if (peopleWithPhoto.error && isMissingPhotoColumnError(peopleWithPhoto.error.message)) {
      missingCol = true
      const peopleFallback = await supabase
        .from('persons')
        .select('person_id, full_name, highest_qualification, qualifications, email, phone')
        .order('full_name', { ascending: true })
      peopleData = (peopleFallback.data as PersonRow[]) ?? []
      peopleError = peopleFallback.error?.message ?? null
    } else {
      peopleData = (peopleWithPhoto.data as PersonRow[]) ?? []
      peopleError = peopleWithPhoto.error?.message ?? null
    }

    let leaderData: LeaderRecord[]
    let leaderError: string | null

    const leaderWithPhoto = await supabase
      .from('institution_leaders')
      .select(
        'leader_id, institution_id, person_id, role, institutions(name, country), persons(person_id, full_name, highest_qualification, qualifications, email, phone, photo_path)'
      )
      .order('created_at', { ascending: false })

    if (leaderWithPhoto.error && isMissingPhotoColumnError(leaderWithPhoto.error.message)) {
      missingCol = true
      const leaderFallback = await supabase
        .from('institution_leaders')
        .select(
          'leader_id, institution_id, person_id, role, institutions(name, country), persons(person_id, full_name, highest_qualification, qualifications, email, phone)'
        )
        .order('created_at', { ascending: false })
      leaderData = (leaderFallback.data as LeaderRecord[]) ?? []
      leaderError = leaderFallback.error?.message ?? null
    } else {
      leaderData = (leaderWithPhoto.data as LeaderRecord[]) ?? []
      leaderError = leaderWithPhoto.error?.message ?? null
    }

    const instRes = await instPromise
    const errorMessage = instRes.error?.message ?? peopleError ?? leaderError

    return {
      institutions: instRes.data ?? [],
      people: peopleData,
      leaders: leaderData,
      missingCol,
      errorMessage,
    }
  }

  async function loadData() {
    setLoading(true)
    setError(null)
    const {
      institutions: instRows,
      people: peopleRows,
      leaders: leaderRows,
      missingCol,
      errorMessage,
    } = await fetchAll()

    if (errorMessage) {
      setError(errorMessage)
      setLoading(false)
      return
    }

    setPhotoColumnMissing(missingCol)
    setInstitutions(instRows)
    setPeople(peopleRows)
    setLeaders(leaderRows)
    setBrokenImages({})

    if (!missingCol) {
      const urlMap = await createSignedPhotoMap(peopleRows.map((p) => p.photo_path))
      setSignedUrls(urlMap)
    } else {
      setSignedUrls({})
    }
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    async function init() {
      const {
        institutions: instRows,
        people: peopleRows,
        leaders: leaderRows,
        missingCol,
        errorMessage,
      } = await fetchAll()
      if (!active) return

      if (errorMessage) {
        setError(errorMessage)
        setLoading(false)
        return
      }

      setPhotoColumnMissing(missingCol)
      setInstitutions(instRows)
      setPeople(peopleRows)
      setLeaders(leaderRows)

      if (!missingCol) {
        const urlMap = await createSignedPhotoMap(peopleRows.map((p) => p.photo_path))
        if (!active) return
        setSignedUrls(urlMap)
      }
      setLoading(false)
    }
    init()
    return () => {
      active = false
    }
  }, [])

  // Revoke object URL on change or unmount to avoid memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    if (!modalOpen && !viewing) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setViewing(null)
        setModalOpen(false)
        setEditing(null)
        setForm(emptyForm)
        setQualificationDraft('')
        setPhoneCountry('')
        setPhotoFile(null)
        setPreviewUrl(null)
        setRemoveExistingPhoto(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [modalOpen, viewing])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return leaders.filter((l) => {
      if (institutionFilter !== 'all' && l.institution_id !== institutionFilter) return false
      if (roleFilter !== 'all' && l.role !== roleFilter) return false
      if (!q) return true
      const person = unwrapOne(l.persons)
      const inst = unwrapOne(l.institutions)
      const quals = getQualifications(person)
      return (
        (person?.full_name ?? '').toLowerCase().includes(q) ||
        (person?.email ?? '').toLowerCase().includes(q) ||
        quals.some((qual) => qual.toLowerCase().includes(q)) ||
        LEADER_ROLE_LABELS[l.role].toLowerCase().includes(q) ||
        (inst?.name ?? '').toLowerCase().includes(q)
      )
    })
  }, [leaders, search, institutionFilter, roleFilter])

  function getInstitutionCountry(institutionId: string): string {
    const inst = institutions.find((i) => i.institution_id === institutionId)
    return resolveCountryName(inst?.country)
  }

  function getPhotoUrl(photoPath: string | null | undefined): string | null {
    if (!photoPath || brokenImages[photoPath]) return null
    return signedUrls[photoPath] ?? null
  }

  function addQualification() {
    const trimmed = qualificationDraft.trim()
    if (!trimmed) return
    setForm((prev) => {
      if (prev.qualifications.some((q) => q.toLowerCase() === trimmed.toLowerCase())) {
        return prev
      }
      return { ...prev, qualifications: [...prev.qualifications, trimmed] }
    })
    setQualificationDraft('')
  }

  function removeQualification(value: string) {
    setForm((prev) => ({
      ...prev,
      qualifications: prev.qualifications.filter((q) => q !== value),
    }))
  }

  function handleSelectFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const validationError = validatePhotoFile(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setError(null)
    setRemoveExistingPhoto(false)
    setPhotoFile(file)
    setPreviewUrl(URL.createObjectURL(file))
  }

  function handleExistingPersonSelect(personId: string) {
    const match = people.find((p) => p.person_id === personId)
    const parsed = parsePhoneForEdit(match?.phone, getInstitutionCountry(form.institution_id))
    setPhotoFile(null)
    setPreviewUrl(null)
    setRemoveExistingPhoto(false)
    setQualificationDraft('')
    setForm((prev) => ({
      ...prev,
      existing_person_id: personId,
      full_name: match?.full_name ?? '',
      qualifications: getQualifications(match),
      email: match?.email ?? '',
      phone: parsed.local,
    }))
    setPhoneCountry(parsed.country)
  }

  function openNewModal() {
    const defaultInstitutionId = institutions[0]?.institution_id ?? ''
    setEditing(null)
    setForm({
      ...emptyForm,
      institution_id: defaultInstitutionId,
    })
    setQualificationDraft('')
    setPhoneCountry(getInstitutionCountry(defaultInstitutionId))
    setPhotoFile(null)
    setPreviewUrl(null)
    setRemoveExistingPhoto(false)
    setError(null)
    setModalOpen(true)
  }

  function startEdit(leader: LeaderRecord) {
    const person = unwrapOne(leader.persons)
    const inst = unwrapOne(leader.institutions)
    const parsed = parsePhoneForEdit(
      person?.phone,
      inst?.country ?? getInstitutionCountry(leader.institution_id)
    )
    setViewing(null)
    setEditing(leader)
    setForm({
      personMode: 'existing',
      existing_person_id: leader.person_id,
      institution_id: leader.institution_id,
      role: leader.role,
      full_name: person?.full_name ?? '',
      qualifications: getQualifications(person),
      email: person?.email ?? '',
      phone: parsed.local,
    })
    setQualificationDraft('')
    setPhoneCountry(parsed.country)
    setPhotoFile(null)
    setPreviewUrl(null)
    setRemoveExistingPhoto(false)
    setError(null)
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setEditing(null)
    setForm(emptyForm)
    setQualificationDraft('')
    setPhoneCountry('')
    setPhotoFile(null)
    setPreviewUrl(null)
    setRemoveExistingPhoto(false)
  }

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)

    if (!form.institution_id) {
      setError('Please select an institution.')
      return
    }
    if (form.personMode === 'existing' && !form.existing_person_id && !editing) {
      setError('Please select an existing person or switch to "New Person".')
      return
    }
    if (!form.full_name.trim()) {
      setError('Full name is required.')
      return
    }

    setSaving(true)

    const draft = qualificationDraft.trim()
    const finalQualifications =
      draft && !form.qualifications.some((q) => q.toLowerCase() === draft.toLowerCase())
        ? [...form.qualifications, draft]
        : form.qualifications

    let targetPersonId = editing ? editing.person_id : form.existing_person_id
    let previousPhotoPath: string | null = null

    const personPayload = {
      full_name: form.full_name.trim(),
      qualifications: finalQualifications,
      highest_qualification: finalQualifications[0] ?? null, // keep legacy column in sync
      email: form.email.trim() || null,
      phone: formatInternationalPhone(getDialCodeForCountry(phoneCountry), form.phone) || null,
    }

    if (editing || form.personMode === 'existing') {
      const existingPerson = people.find((p) => p.person_id === targetPersonId)
      previousPhotoPath = existingPerson?.photo_path ?? null
      const { error: updErr } = await supabase
        .from('persons')
        .update(personPayload)
        .eq('person_id', targetPersonId)
      if (updErr) {
        setError(updErr.message)
        setSaving(false)
        return
      }
    } else {
      const { data: created, error: insErr } = await supabase
        .from('persons')
        .insert(personPayload)
        .select('person_id')
        .single()
      if (insErr || !created) {
        setError(insErr?.message ?? 'Could not create person record.')
        setSaving(false)
        return
      }
      targetPersonId = created.person_id
    }

    // Create/update the leader appointment row before uploading media
    if (editing) {
      const { error: lErr } = await supabase
        .from('institution_leaders')
        .update({ institution_id: form.institution_id, role: form.role })
        .eq('leader_id', editing.leader_id)
      if (lErr) {
        setError(lErr.message)
        setSaving(false)
        return
      }
    } else {
      const { error: lErr } = await supabase.from('institution_leaders').insert({
        institution_id: form.institution_id,
        person_id: targetPersonId,
        role: form.role,
      })
      if (lErr) {
        setError(lErr.message)
        setSaving(false)
        return
      }
    }

    // Handle photo upload / removal if migration column is present
    let photoWarning: string | null = null
    if (!photoColumnMissing && (photoFile || removeExistingPhoto)) {
      if (photoFile) {
        const ext = ALLOWED_PHOTO_TYPES[photoFile.type]
        const storagePath = `${targetPersonId}/${crypto.randomUUID()}.${ext}`
        const { error: uploadErr } = await supabase.storage
          .from('leader-photos')
          .upload(storagePath, photoFile, {
            contentType: photoFile.type,
            upsert: false,
          })

        if (uploadErr) {
          photoWarning = `Leader saved, but photo upload failed: ${uploadErr.message}`
        } else {
          const { error: pathErr } = await supabase
            .from('persons')
            .update({ photo_path: storagePath })
            .eq('person_id', targetPersonId)

          if (pathErr) {
            // Roll back freshly uploaded orphan file
            await supabase.storage.from('leader-photos').remove([storagePath])
            photoWarning = `Leader saved, but could not link photo: ${pathErr.message}`
          } else if (previousPhotoPath) {
            // Best-effort cleanup of replaced photo (may be ignored for non-admin editors)
            await supabase.storage.from('leader-photos').remove([previousPhotoPath])
          }
        }
      } else if (removeExistingPhoto && previousPhotoPath) {
        const { error: clearErr } = await supabase
          .from('persons')
          .update({ photo_path: null })
          .eq('person_id', targetPersonId)
        if (clearErr) {
          photoWarning = `Could not remove photo reference: ${clearErr.message}`
        } else {
          await supabase.storage.from('leader-photos').remove([previousPhotoPath])
        }
      }
    }

    setSaving(false)
    closeModal()
    await loadData()
    if (photoWarning) setError(photoWarning)
  }

  async function handleDelete(leader: LeaderRecord) {
    const person = unwrapOne(leader.persons)
    if (
      !window.confirm(
        `Remove "${person?.full_name ?? 'this leader'}" from the ${LEADER_ROLE_LABELS[leader.role]} role? Their person profile and photo are kept in case they hold another role.`
      )
    ) {
      return
    }
    setError(null)
    const { error } = await supabase
      .from('institution_leaders')
      .delete()
      .eq('leader_id', leader.leader_id)
    if (error) {
      setError(error.message)
      return
    }
    await loadData()
  }

  const activeExistingPersonPath =
    editing || form.personMode === 'existing'
      ? people.find((p) => p.person_id === (editing?.person_id ?? form.existing_person_id))
          ?.photo_path ?? null
      : null
  const modalPhotoSrc = removeExistingPhoto
    ? null
    : previewUrl ?? getPhotoUrl(activeExistingPersonPath)

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Institution Leaders
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {leaders.length} leadership records with staff portraits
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
            Add Leader
          </button>
        )}
      </div>

      {photoColumnMissing && (
        <div className="emis-alert-info">
          Photo uploads are paused until you run <strong>003_leader_photos.sql</strong> in your
          Supabase SQL Editor. Leader details still work normally.
        </div>
      )}

      {error && !modalOpen && <div className="emis-alert-error">{error}</div>}

      <div className="emis-card p-5">
        <div className="mb-5 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Leadership Directory{' '}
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
              className="emis-input py-1.5 text-xs sm:w-48"
            >
              <option value="all">All Institutions</option>
              {institutions.map((i) => (
                <option key={i.institution_id} value={i.institution_id}>
                  {i.name}
                </option>
              ))}
            </select>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="emis-input py-1.5 text-xs sm:w-44"
            >
              <option value="all">All Roles</option>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {LEADER_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, or qualification..."
              className="emis-input py-1.5 text-xs sm:w-56"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading leaders...
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {institutions.length === 0
              ? 'Add an institution in Directory first.'
              : 'No leaders found matching your filters.'}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((leader) => {
              const person = unwrapOne(leader.persons)
              const inst = unwrapOne(leader.institutions)
              const photoSrc = getPhotoUrl(person?.photo_path)
              const displayName = person?.full_name ?? 'Unnamed Leader'
              const quals = getQualifications(person)

              return (
                <div
                  key={leader.leader_id}
                  className="flex flex-col justify-between rounded-2xl border p-4 transition"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setViewing(leader)}
                    className="flex w-full cursor-pointer items-start gap-3.5 text-left focus:outline-none"
                  >
                    <div
                      className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl text-base font-bold"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-soft-text)',
                      }}
                    >
                      {photoSrc ? (
                        <img
                          src={photoSrc}
                          alt={displayName}
                          className="h-full w-full object-cover"
                          onError={() => {
                            const path = person?.photo_path
                            if (path) {
                              setBrokenImages((prev) => ({ ...prev, [path]: true }))
                            }
                          }}
                        />
                      ) : (
                        getInitials(displayName)
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <span
                        className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: 'var(--badge-bg)',
                          color: 'var(--badge-text)',
                        }}
                      >
                        {LEADER_ROLE_LABELS[leader.role]}
                      </span>
                      <p
                        className="mt-1.5 truncate text-sm font-bold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {displayName}
                      </p>
                      <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                        {inst?.name ?? '—'}
                      </p>
                      {quals.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {quals.map((qual, idx) => (
                            <span
                              key={`${qual}-${idx}`}
                              className="inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium"
                              style={{
                                backgroundColor: 'var(--bg-card)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {qual}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </button>

                  <div
                    className="mt-4 flex items-center justify-between border-t pt-3"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setViewing(leader)}
                      className="cursor-pointer text-xs font-semibold"
                      style={{ color: 'var(--accent)' }}
                    >
                      View profile
                    </button>

                    {(canEdit || canDelete) && (
                      <div className="flex gap-1.5">
                        {canEdit && (
                          <Tooltip label="Edit details or upload photo" side="top">
                            <button
                              type="button"
                              onClick={() => startEdit(leader)}
                              className="emis-btn-secondary py-1 text-xs"
                            >
                              Edit
                            </button>
                          </Tooltip>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(leader)}
                            className="emis-btn-danger"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Portrait Detail Modal */}
      {viewing &&
        (() => {
          const person = unwrapOne(viewing.persons)
          const inst = unwrapOne(viewing.institutions)
          const photoSrc = getPhotoUrl(person?.photo_path)
          const displayName = person?.full_name ?? 'Unnamed Leader'
          const quals = getQualifications(person)

          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
              style={{ backgroundColor: 'var(--backdrop)' }}
              onClick={() => setViewing(null)}
              role="dialog"
              aria-modal="true"
              aria-label="Leader profile"
            >
              <div
                className="emis-card w-full max-w-md overflow-hidden shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  className="relative flex h-56 items-center justify-center"
                  style={{ backgroundColor: 'var(--accent-soft)' }}
                >
                  {photoSrc ? (
                    <img
                      src={photoSrc}
                      alt={displayName}
                      className="h-full w-full object-cover object-top"
                    />
                  ) : (
                    <span
                      className="text-5xl font-bold"
                      style={{ color: 'var(--accent-soft-text)' }}
                    >
                      {getInitials(displayName)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewing(null)}
                    aria-label="Close profile"
                    className="emis-btn-secondary absolute right-3 top-3"
                    style={{
                      width: 32,
                      height: 32,
                      padding: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <CloseIcon className="h-4 w-4 shrink-0" />
                  </button>
                </div>

                <div className="space-y-4 p-6">
                  <div>
                    <span
                      className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                    >
                      {LEADER_ROLE_LABELS[viewing.role]}
                    </span>
                    <h3 className="mt-2 text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                      {displayName}
                    </h3>
                    <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                      {inst ? `${inst.name} (${inst.country})` : '—'}
                    </p>
                  </div>

                  <dl
                    className="grid grid-cols-1 gap-2 rounded-2xl p-4 text-xs"
                    style={{ backgroundColor: 'var(--bg-input)' }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <dt className="shrink-0" style={{ color: 'var(--text-muted)' }}>
                        Qualifications
                      </dt>
                      <dd
                        className="flex flex-wrap justify-end gap-1 font-medium"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {quals.length > 0
                          ? quals.map((qual, idx) => (
                              <span
                                key={`${qual}-${idx}`}
                                className="inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium"
                                style={{
                                  backgroundColor: 'var(--bg-card)',
                                  borderColor: 'var(--border-subtle)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {qual}
                              </span>
                            ))
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt style={{ color: 'var(--text-muted)' }}>Email</dt>
                      <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {person?.email ?? '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt style={{ color: 'var(--text-muted)' }}>Phone</dt>
                      <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {person?.phone ?? '—'}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setViewing(null)}
                      className="emis-btn-secondary"
                    >
                      Close
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => startEdit(viewing)}
                        className="emis-btn-primary"
                      >
                        Edit / Upload Photo
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        })()}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop)' }}
          onClick={closeModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="leader-modal-title"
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
                id="leader-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {editing ? 'Edit Leader & Photo' : 'Add Leader'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="emis-btn-secondary"
                style={{
                  width: 32,
                  height: 32,
                  padding: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <CloseIcon className="h-4 w-4 shrink-0" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              {error && <div className="emis-alert-error">{error}</div>}

              {/* Photo Uploader */}
              <div
                className="flex items-center gap-4 rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl text-xl font-bold"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-soft-text)',
                  }}
                >
                  {modalPhotoSrc ? (
                    <img
                      src={modalPhotoSrc}
                      alt="Leader preview"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    getInitials(form.full_name || 'NL')
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Profile Photo
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    JPEG, PNG, or WebP · Max 5 MB (private storage)
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <label
                      className={`emis-btn-secondary py-1 text-xs ${
                        photoColumnMissing ? 'pointer-events-none opacity-50' : ''
                      }`}
                    >
                      <CameraIcon className="h-3.5 w-3.5" />
                      {modalPhotoSrc ? 'Change Photo' : 'Upload Photo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={photoColumnMissing}
                        onChange={handleSelectFile}
                        className="sr-only"
                      />
                    </label>

                    {(modalPhotoSrc || photoFile) && !photoColumnMissing && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoFile(null)
                          setPreviewUrl(null)
                          setRemoveExistingPhoto(true)
                        }}
                        className="emis-btn-danger"
                      >
                        Remove Photo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {!editing && people.length > 0 && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({
                        ...prev,
                        personMode: 'new',
                        existing_person_id: '',
                        full_name: '',
                        qualifications: [],
                        email: '',
                        phone: '',
                      }))
                      setQualificationDraft('')
                      setPhoneCountry(getInstitutionCountry(form.institution_id))
                      setPhotoFile(null)
                      setPreviewUrl(null)
                      setRemoveExistingPhoto(false)
                    }}
                    className={
                      form.personMode === 'new'
                        ? 'emis-btn-primary py-1.5 text-xs'
                        : 'emis-btn-secondary py-1.5 text-xs'
                    }
                  >
                    New Person
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQualificationDraft('')
                      setForm((prev) => ({ ...prev, personMode: 'existing' }))
                    }}
                    className={
                      form.personMode === 'existing'
                        ? 'emis-btn-primary py-1.5 text-xs'
                        : 'emis-btn-secondary py-1.5 text-xs'
                    }
                  >
                    Link Existing Person
                  </button>
                </div>
              )}

              {!editing && form.personMode === 'existing' && (
                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Select Person *
                  </label>
                  <select
                    required
                    value={form.existing_person_id}
                    onChange={(e) => handleExistingPersonSelect(e.target.value)}
                    className="emis-input"
                  >
                    <option value="">Choose a person...</option>
                    {people.map((p) => (
                      <option key={p.person_id} value={p.person_id}>
                        {p.full_name} {p.email ? `(${p.email})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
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
                    onChange={(e) => {
                      const nextInstitutionId = e.target.value
                      setForm((prev) => ({ ...prev, institution_id: nextInstitutionId }))
                      if (!form.phone.trim()) {
                        setPhoneCountry(getInstitutionCountry(nextInstitutionId))
                      }
                    }}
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
                    Role *
                  </label>
                  <select
                    required
                    value={form.role}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, role: e.target.value as LeaderRole }))
                    }
                    className="emis-input"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {LEADER_ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Full Name *
                  </label>
                  <input
                    required
                    value={form.full_name}
                    onChange={(e) => setForm((prev) => ({ ...prev, full_name: e.target.value }))}
                    placeholder="e.g. Dr. Grace Achieng"
                    className="emis-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Qualifications & Degrees
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={qualificationDraft}
                      onChange={(e) => setQualificationDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addQualification()
                        }
                      }}
                      placeholder="e.g. PhD Theology — press Enter or click Add"
                      className="emis-input"
                    />
                    <button
                      type="button"
                      onClick={addQualification}
                      className="emis-btn-secondary shrink-0"
                    >
                      Add
                    </button>
                  </div>
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Add the highest or primary qualification first.
                  </p>
                  {form.qualifications.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {form.qualifications.map((qual, idx) => (
                        <span
                          key={`${qual}-${idx}`}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
                          style={{
                            backgroundColor: 'var(--badge-bg)',
                            color: 'var(--badge-text)',
                          }}
                        >
                          {qual}
                          <button
                            type="button"
                            onClick={() => removeQualification(qual)}
                            aria-label={`Remove ${qual}`}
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
                    Email
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                    className="emis-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Phone
                  </label>
                  <PhoneInput
                    country={phoneCountry}
                    onCountryChange={setPhoneCountry}
                    value={form.phone}
                    onChange={(val) => setForm((prev) => ({ ...prev, phone: val }))}
                  />
                </div>
              </div>

              {(editing || form.personMode === 'existing') && (
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Changes to name, qualifications, contact info, or photo update this person across
                  all roles (Leaders & Teachers).
                </p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="emis-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="emis-btn-primary">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Leader'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}