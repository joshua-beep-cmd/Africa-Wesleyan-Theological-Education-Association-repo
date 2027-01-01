import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import {
  EMPLOYMENT_TYPE_LABELS,
  createSignedPhotoMap,
  getInitials,
  getQualifications,
  isMissingPhotoColumnError,
  unwrapOne,
  type EmploymentType,
  type InstitutionOption,
  type PersonRow,
  type ProgrammeOption,
} from '../lib/types'
import {
  AFRICA_COUNTRIES,
  OTHER_COUNTRIES,
  findCountryByName,
  formatInternationalPhone,
  getDialCodeForCountry,
  stripDialCodeForEdit,
} from '../lib/countries'
import { CloseIcon, PlusIcon } from '../components/Icons'
import { PhoneInput } from '../components/PhoneInput'

type TeacherRecord = {
  teacher_id: string
  institution_id: string
  person_id: string
  employment_type: EmploymentType
  institutions: { name: string } | { name: string }[] | null
  persons: PersonRow | PersonRow[] | null
}

type TeacherProgrammeLink = {
  teacher_id: string
  programme_id: string
}

type FormState = {
  personMode: 'new' | 'existing'
  existing_person_id: string
  institution_id: string
  employment_type: EmploymentType
  full_name: string
  qualifications: string[]
  email: string
  phone: string
  programme_ids: string[]
}

const EMP_OPTIONS = Object.keys(EMPLOYMENT_TYPE_LABELS) as EmploymentType[]

const emptyForm: FormState = {
  personMode: 'new',
  existing_person_id: '',
  institution_id: '',
  employment_type: 'full_time',
  full_name: '',
  qualifications: [],
  email: '',
  phone: '',
  programme_ids: [],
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

export default function TeachersPage({ role }: { role: string | null }) {
  const canEdit = role === 'admin'
  const canDelete = role === 'admin'

  const [teachers, setTeachers] = useState<TeacherRecord[]>([])
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([])
  const [programmes, setProgrammes] = useState<ProgrammeOption[]>([])
  const [people, setPeople] = useState<PersonRow[]>([])
  const [links, setLinks] = useState<TeacherProgrammeLink[]>([])
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({})
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({})

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [institutionFilter, setInstitutionFilter] = useState('all')
  const [empFilter, setEmpFilter] = useState('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<TeacherRecord | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [qualificationDraft, setQualificationDraft] = useState('')
  const [phoneCountry, setPhoneCountry] = useState('')
  const [saving, setSaving] = useState(false)

  async function fetchAll(): Promise<{
    institutions: InstitutionOption[]
    programmes: ProgrammeOption[]
    links: TeacherProgrammeLink[]
    people: PersonRow[]
    teachers: TeacherRecord[]
    missingCol: boolean
    errorMessage: string | null
  }> {
    const [instRes, progRes, tpRes] = await Promise.all([
      supabase
        .from('institutions')
        .select('institution_id, name, country')
        .order('name', { ascending: true }),
      supabase
        .from('programmes')
        .select('programme_id, institution_id, name')
        .order('name', { ascending: true }),
      supabase.from('teacher_programmes').select('teacher_id, programme_id'),
    ])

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

    let teacherData: TeacherRecord[]
    let teacherError: string | null

    const teacherWithPhoto = await supabase
      .from('teachers')
      .select(
        'teacher_id, institution_id, person_id, employment_type, institutions(name), persons(person_id, full_name, highest_qualification, qualifications, email, phone, photo_path)'
      )
      .order('created_at', { ascending: false })

    if (teacherWithPhoto.error && isMissingPhotoColumnError(teacherWithPhoto.error.message)) {
      missingCol = true
      const teacherFallback = await supabase
        .from('teachers')
        .select(
          'teacher_id, institution_id, person_id, employment_type, institutions(name), persons(person_id, full_name, highest_qualification, qualifications, email, phone)'
        )
        .order('created_at', { ascending: false })
      teacherData = (teacherFallback.data as TeacherRecord[]) ?? []
      teacherError = teacherFallback.error?.message ?? null
    } else {
      teacherData = (teacherWithPhoto.data as TeacherRecord[]) ?? []
      teacherError = teacherWithPhoto.error?.message ?? null
    }

    const errorMessage =
      instRes.error?.message ??
      progRes.error?.message ??
      tpRes.error?.message ??
      peopleError ??
      teacherError

    return {
      institutions: instRes.data ?? [],
      programmes: progRes.data ?? [],
      links: tpRes.data ?? [],
      people: peopleData,
      teachers: teacherData,
      missingCol,
      errorMessage,
    }
  }

  async function loadData() {
    setLoading(true)
    setError(null)
    const {
      institutions: instRows,
      programmes: progRows,
      links: linkRows,
      people: peopleRows,
      teachers: teacherRows,
      missingCol,
      errorMessage,
    } = await fetchAll()

    if (errorMessage) {
      setError(errorMessage)
      setLoading(false)
      return
    }

    setInstitutions(instRows)
    setProgrammes(progRows)
    setLinks(linkRows)
    setPeople(peopleRows)
    setTeachers(teacherRows)
    setBrokenImages({})
    if (!missingCol) {
      setSignedUrls(await createSignedPhotoMap(peopleRows.map((p) => p.photo_path)))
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
        programmes: progRows,
        links: linkRows,
        people: peopleRows,
        teachers: teacherRows,
        missingCol,
        errorMessage,
      } = await fetchAll()
      if (!active) return

      if (errorMessage) {
        setError(errorMessage)
        setLoading(false)
        return
      }

      setInstitutions(instRows)
      setProgrammes(progRows)
      setLinks(linkRows)
      setPeople(peopleRows)
      setTeachers(teacherRows)
      if (!missingCol) {
        const urls = await createSignedPhotoMap(peopleRows.map((p) => p.photo_path))
        if (!active) return
        setSignedUrls(urls)
      }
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
        setQualificationDraft('')
        setPhoneCountry('')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [modalOpen])

  const programmeById = useMemo(() => {
    const map = new Map<string, ProgrammeOption>()
    for (const p of programmes) map.set(p.programme_id, p)
    return map
  }, [programmes])

  const linksByTeacher = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const l of links) {
      const arr = map.get(l.teacher_id) ?? []
      arr.push(l.programme_id)
      map.set(l.teacher_id, arr)
    }
    return map
  }, [links])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return teachers.filter((t) => {
      if (institutionFilter !== 'all' && t.institution_id !== institutionFilter) return false
      if (empFilter !== 'all' && t.employment_type !== empFilter) return false
      if (!q) return true
      const person = unwrapOne(t.persons)
      const inst = unwrapOne(t.institutions)
      const quals = getQualifications(person)
      return (
        (person?.full_name ?? '').toLowerCase().includes(q) ||
        quals.some((qual) => qual.toLowerCase().includes(q)) ||
        (inst?.name ?? '').toLowerCase().includes(q)
      )
    })
  }, [teachers, search, institutionFilter, empFilter])

  const instProgrammes = useMemo(
    () => programmes.filter((p) => p.institution_id === form.institution_id),
    [programmes, form.institution_id]
  )

  function getInstitutionCountry(institutionId: string): string {
    const inst = institutions.find((i) => i.institution_id === institutionId)
    return resolveCountryName(inst?.country)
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

  function openNewModal() {
    const defaultInstitutionId = institutions[0]?.institution_id ?? ''
    setEditing(null)
    setForm({ ...emptyForm, institution_id: defaultInstitutionId })
    setQualificationDraft('')
    setPhoneCountry(getInstitutionCountry(defaultInstitutionId))
    setError(null)
    setModalOpen(true)
  }

  function startEdit(t: TeacherRecord) {
    const person = unwrapOne(t.persons)
    const parsed = parsePhoneForEdit(person?.phone, getInstitutionCountry(t.institution_id))
    setEditing(t)
    setForm({
      personMode: 'existing',
      existing_person_id: t.person_id,
      institution_id: t.institution_id,
      employment_type: t.employment_type,
      full_name: person?.full_name ?? '',
      qualifications: getQualifications(person),
      email: person?.email ?? '',
      phone: parsed.local,
      programme_ids: linksByTeacher.get(t.teacher_id) ?? [],
    })
    setQualificationDraft('')
    setPhoneCountry(parsed.country)
    setError(null)
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setEditing(null)
    setForm(emptyForm)
    setQualificationDraft('')
    setPhoneCountry('')
  }

  function toggleProgramme(id: string) {
    setForm((prev) => ({
      ...prev,
      programme_ids: prev.programme_ids.includes(id)
        ? prev.programme_ids.filter((x) => x !== id)
        : [...prev.programme_ids, id],
    }))
  }

  function handleExistingPersonSelect(personId: string) {
    const match = people.find((p) => p.person_id === personId)
    const parsed = parsePhoneForEdit(match?.phone, getInstitutionCountry(form.institution_id))
    setForm((prev) => ({
      ...prev,
      existing_person_id: personId,
      full_name: match?.full_name ?? '',
      qualifications: getQualifications(match),
      email: match?.email ?? '',
      phone: parsed.local,
    }))
    setQualificationDraft('')
    setPhoneCountry(parsed.country)
  }

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    if (!form.institution_id) {
      setError('Please select an institution.')
      return
    }
    if (!editing && form.personMode === 'existing' && !form.existing_person_id) {
      setError('Please choose an existing person.')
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
    const personPayload = {
      full_name: form.full_name.trim(),
      qualifications: finalQualifications,
      highest_qualification: finalQualifications[0] ?? null, // keep legacy column in sync
      email: form.email.trim() || null,
      phone: formatInternationalPhone(getDialCodeForCountry(phoneCountry), form.phone) || null,
    }

    if (editing || form.personMode === 'existing') {
      const { error: pErr } = await supabase
        .from('persons')
        .update(personPayload)
        .eq('person_id', targetPersonId)
      if (pErr) {
        setError(pErr.message)
        setSaving(false)
        return
      }
    } else {
      const { data: created, error: pErr } = await supabase
        .from('persons')
        .insert(personPayload)
        .select('person_id')
        .single()
      if (pErr || !created) {
        setError(pErr?.message ?? 'Could not create person record.')
        setSaving(false)
        return
      }
      targetPersonId = created.person_id
    }

    let teacherId = editing?.teacher_id ?? ''
    if (editing) {
      const { error: tErr } = await supabase
        .from('teachers')
        .update({
          institution_id: form.institution_id,
          employment_type: form.employment_type,
        })
        .eq('teacher_id', editing.teacher_id)
      if (tErr) {
        setError(tErr.message)
        setSaving(false)
        return
      }
    } else {
      const { data: createdTeacher, error: tErr } = await supabase
        .from('teachers')
        .insert({
          institution_id: form.institution_id,
          person_id: targetPersonId,
          employment_type: form.employment_type,
        })
        .select('teacher_id')
        .single()
      if (tErr || !createdTeacher) {
        setError(tErr?.message ?? 'Could not create teacher record.')
        setSaving(false)
        return
      }
      teacherId = createdTeacher.teacher_id
    }

    // Diff teacher_programmes links cleanly
    const existingIds = editing ? linksByTeacher.get(editing.teacher_id) ?? [] : []
    const validSelected = Array.from(new Set(form.programme_ids))
    const toAdd = validSelected.filter((id) => !existingIds.includes(id))
    const toRemove = existingIds.filter((id) => !validSelected.includes(id))

    if (toRemove.length > 0) {
      const { error: delErr } = await supabase
        .from('teacher_programmes')
        .delete()
        .eq('teacher_id', teacherId)
        .in('programme_id', toRemove)
      if (delErr) {
        setError(
          `Teacher saved, but removing old programme assignments failed: ${delErr.message}`
        )
        setSaving(false)
        await loadData()
        return
      }
    }

    if (toAdd.length > 0) {
      const { error: addErr } = await supabase
        .from('teacher_programmes')
        .insert(toAdd.map((programme_id) => ({ teacher_id: teacherId, programme_id })))
      if (addErr) {
        setError(`Teacher saved, but assigning programmes failed: ${addErr.message}`)
        setSaving(false)
        await loadData()
        return
      }
    }

    setSaving(false)
    closeModal()
    await loadData()
  }

  async function handleDelete(t: TeacherRecord) {
    const person = unwrapOne(t.persons)
    if (
      !window.confirm(
        `Remove "${person?.full_name ?? 'this teacher'}"? Their person profile is preserved.`
      )
    ) {
      return
    }
    setError(null)
    const { error } = await supabase.from('teachers').delete().eq('teacher_id', t.teacher_id)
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
            Teachers & Faculty
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {teachers.length} faculty members linked to programmes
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
            Add Teacher
          </button>
        )}
      </div>

      {error && !modalOpen && <div className="emis-alert-error">{error}</div>}

      <div className="emis-card overflow-hidden p-5">
        <div className="mb-4 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Faculty{' '}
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
              value={empFilter}
              onChange={(e) => setEmpFilter(e.target.value)}
              className="emis-input py-1.5 text-xs sm:w-40"
            >
              <option value="all">All Types</option>
              {EMP_OPTIONS.map((emp) => (
                <option key={emp} value={emp}>
                  {EMPLOYMENT_TYPE_LABELS[emp]}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or qualification..."
              className="emis-input py-1.5 text-xs sm:w-56"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading teachers...
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {institutions.length === 0
              ? 'Add an institution in Directory first.'
              : 'No teachers match your current filters.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead
                className="text-[11px] uppercase tracking-wider"
                style={{ backgroundColor: 'var(--bg-table-head)', color: 'var(--text-muted)' }}
              >
                <tr>
                  <th className="rounded-l-xl px-4 py-2.5 font-semibold">Teacher</th>
                  <th className="px-4 py-2.5 font-semibold">Institution</th>
                  <th className="px-4 py-2.5 font-semibold">Employment</th>
                  <th className="px-4 py-2.5 font-semibold">Assigned Programmes</th>
                  {(canEdit || canDelete) && (
                    <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((t) => {
                  const person = unwrapOne(t.persons)
                  const inst = unwrapOne(t.institutions)
                  const displayName = person?.full_name ?? 'Unnamed Teacher'
                  const quals = getQualifications(person)
                  const photoPath = person?.photo_path
                  const photoSrc =
                    photoPath && !brokenImages[photoPath] ? signedUrls[photoPath] : null
                  const assignedIds = linksByTeacher.get(t.teacher_id) ?? []

                  return (
                    <tr
                      key={t.teacher_id}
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
                            className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-xs font-bold"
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
                                  if (photoPath) {
                                    setBrokenImages((prev) => ({ ...prev, [photoPath]: true }))
                                  }
                                }}
                              />
                            ) : (
                              getInitials(displayName)
                            )}
                          </div>
                          <div>
                            <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {displayName}
                            </p>
                            {quals.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {quals.map((qual, idx) => (
                                  <span
                                    key={`${qual}-${idx}`}
                                    className="inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium"
                                    style={{
                                      borderColor: 'var(--border-subtle)',
                                      color: 'var(--text-secondary)',
                                    }}
                                  >
                                    {qual}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                {person?.email ?? '—'}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {inst?.name ?? '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                          style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                        >
                          {EMPLOYMENT_TYPE_LABELS[t.employment_type]}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        {assignedIds.length === 0 ? (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            None assigned
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {assignedIds.map((pid) => (
                              <span
                                key={pid}
                                className="rounded-full border px-2 py-0.5 text-[11px]"
                                style={{
                                  borderColor: 'var(--border-subtle)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {programmeById.get(pid)?.name ?? 'Unknown'}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex justify-end gap-2">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => startEdit(t)}
                                className="emis-btn-secondary py-1 text-xs"
                              >
                                Edit
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(t)}
                                className="emis-btn-danger"
                              >
                                Remove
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
          aria-labelledby="teacher-modal-title"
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
                id="teacher-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {editing ? 'Edit Teacher' : 'Add Teacher'}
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
                        {p.full_name}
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
                      setForm((prev) => ({
                        ...prev,
                        institution_id: nextInstitutionId,
                        programme_ids: [],
                      }))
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
                    Employment Type *
                  </label>
                  <select
                    required
                    value={form.employment_type}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        employment_type: e.target.value as EmploymentType,
                      }))
                    }
                    className="emis-input"
                  >
                    {EMP_OPTIONS.map((emp) => (
                      <option key={emp} value={emp}>
                        {EMPLOYMENT_TYPE_LABELS[emp]}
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

              <div>
                <p
                  className="mb-2 text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Assigned Programmes (same institution only)
                </p>
                {instProgrammes.length === 0 ? (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No programmes registered for this institution yet.
                  </p>
                ) : (
                  <div
                    className="max-h-36 space-y-2 overflow-y-auto rounded-xl border p-3"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {instProgrammes.map((p) => (
                      <label
                        key={p.programme_id}
                        className="flex cursor-pointer items-center gap-2.5 text-xs"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <input
                          type="checkbox"
                          checked={form.programme_ids.includes(p.programme_id)}
                          onChange={() => toggleProgramme(p.programme_id)}
                          className="h-4 w-4 accent-blue-600"
                        />
                        {p.name}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="emis-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="emis-btn-primary">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Teacher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}