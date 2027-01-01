import { useEffect, useMemo, useState, type ChangeEvent, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import {
  ALLOWED_PHOTO_TYPES,
  DELIVERY_MODE_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  LEADER_ROLE_LABELS,
  createSignedLogoMap,
  createSignedPhotoMap,
  getGoverningBodies,
  getInitials,
  getQualifications,
  isMissingLogoColumnError,
  isMissingPhotoColumnError,
  unwrapOne,
  validatePhotoFile,
  type DeliveryMode,
  type EmploymentType,
  type Institution,
  type InstitutionAnnualStat,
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
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  AwardIcon,
  BookIcon,
  BuildingIcon,
  CameraIcon,
  CloseIcon,
  GraduationCapIcon,
  PlusIcon,
  ShieldUserIcon,
  UsersIcon,
} from '../components/Icons'

// Optional: set to your exact primary key column name once confirmed (e.g. 'sustainability_program_id' or 'id').
// Leave empty to auto-detect common PK column names or fall back to (institution_id, name) on delete.
const SUSTAINABILITY_PK = ''

type ProgrammeItem = {
  programme_id: string
  name: string
  qualification: string | null
  duration_months: number | null
  tuition_fee: number | null
  currency_code: string | null
  delivery_modes?: DeliveryMode[]
}

type LeaderItem = {
  leader_id: string
  person_id: string
  role: LeaderRole
  persons: PersonRow | PersonRow[] | null
}

type TeacherItem = {
  teacher_id: string
  person_id: string
  employment_type: EmploymentType
  persons: PersonRow | PersonRow[] | null
}

type AccreditationItem = {
  accreditation_id: string
  programme_id: string | null
  body_name: string
  level: string
}

type SustainabilityItem = {
  [key: string]: unknown
  name: string
}

type FormState = {
  name: string
  country: string
  state: string
  governing_bodies: string[]
  official_phone: string
  email: string
  po_box: string
}

function getSustainabilityPk(
  item: SustainabilityItem
): { column: string; value: string | number } | null {
  const candidates = SUSTAINABILITY_PK
    ? [SUSTAINABILITY_PK]
    : ['sustainability_program_id', 'program_id', 'id']
  for (const col of candidates) {
    const val = item[col]
    if (typeof val === 'string' || typeof val === 'number') {
      return { column: col, value: val }
    }
  }
  return null
}

function isMissingRelationError(message: string | undefined): boolean {
  if (!message) return false
  const lower = message.toLowerCase()
  return lower.includes('does not exist') || lower.includes('could not find the table')
}

type DetailPayload = {
  institution: Institution | null
  programmes: ProgrammeItem[]
  courseCounts: Record<string, number>
  leaders: LeaderItem[]
  teachers: TeacherItem[]
  teacherProgrammes: Record<string, string[]>
  accreditations: AccreditationItem[]
  sustainability: SustainabilityItem[]
  annualStats: InstitutionAnnualStat[]
  logoUrl: string | null
  photoUrls: Record<string, string>
  logoColumnMissing: boolean
  statsTableMissing: boolean
  errorMessage: string | null
}

async function fetchInstitutionDetail(institutionId: string): Promise<DetailPayload> {
  const empty: DetailPayload = {
    institution: null,
    programmes: [],
    courseCounts: {},
    leaders: [],
    teachers: [],
    teacherProgrammes: {},
    accreditations: [],
    sustainability: [],
    annualStats: [],
    logoUrl: null,
    photoUrls: {},
    logoColumnMissing: false,
    statsTableMissing: false,
    errorMessage: null,
  }

  let logoColumnMissing = false
  let institution: Institution | null
  let instError: string | null

  const instWithLogo = await supabase
    .from('institutions')
    .select(
      'institution_id, name, country, state, governing_body, governing_bodies, official_phone, email, po_box, logo_path'
    )
    .eq('institution_id', institutionId)
    .maybeSingle()

  if (instWithLogo.error && isMissingLogoColumnError(instWithLogo.error.message)) {
    logoColumnMissing = true
    const fallback = await supabase
      .from('institutions')
      .select(
        'institution_id, name, country, state, governing_body, governing_bodies, official_phone, email, po_box'
      )
      .eq('institution_id', institutionId)
      .maybeSingle()
    institution = (fallback.data as Institution | null) ?? null
    instError = fallback.error?.message ?? null
  } else {
    institution = (instWithLogo.data as Institution | null) ?? null
    instError = instWithLogo.error?.message ?? null
  }

  if (instError || !institution) {
    return {
      ...empty,
      logoColumnMissing,
      errorMessage: instError ?? 'Institution not found.',
    }
  }

  // Parallel fetches for all related records
  const progPromise = supabase
    .from('programmes')
    .select(
      'programme_id, name, qualification, duration_months, tuition_fee, currency_code, delivery_modes'
    )
    .eq('institution_id', institutionId)
    .order('name', { ascending: true })

  const leaderPromise = supabase
    .from('institution_leaders')
    .select(
      'leader_id, person_id, role, persons(person_id, full_name, highest_qualification, qualifications, email, phone, photo_path)'
    )
    .eq('institution_id', institutionId)
    .order('created_at', { ascending: false })

  const teacherPromise = supabase
    .from('teachers')
    .select(
      'teacher_id, person_id, employment_type, persons(person_id, full_name, highest_qualification, qualifications, email, phone, photo_path)'
    )
    .eq('institution_id', institutionId)
    .order('created_at', { ascending: false })

  const accPromise = supabase
    .from('accreditations')
    .select('accreditation_id, programme_id, body_name, level')
    .eq('institution_id', institutionId)
    .order('body_name', { ascending: true })

  const sustPromise = supabase
    .from('sustainability_programs')
    .select(SUSTAINABILITY_PK ? `${SUSTAINABILITY_PK}, name` : '*')
    .eq('institution_id', institutionId)
    .order('name', { ascending: true })

  const statsPromise = supabase
    .from('institution_annual_stats')
    .select(
      'stat_id, institution_id, academic_year, male_students, female_students, total_students, male_graduates, female_graduates, total_graduates'
    )
    .eq('institution_id', institutionId)
    .order('academic_year', { ascending: false })

  const [progRes, leaderWithPhoto, teacherWithPhoto, accRes, sustRes, statsRes] =
    await Promise.all([
      progPromise,
      leaderPromise,
      teacherPromise,
      accPromise,
      sustPromise,
      statsPromise,
    ])

  let leaders: LeaderItem[]
  if (leaderWithPhoto.error && isMissingPhotoColumnError(leaderWithPhoto.error.message)) {
    const fallback = await supabase
      .from('institution_leaders')
      .select(
        'leader_id, person_id, role, persons(person_id, full_name, highest_qualification, qualifications, email, phone)'
      )
      .eq('institution_id', institutionId)
      .order('created_at', { ascending: false })
    leaders = (fallback.data as LeaderItem[]) ?? []
  } else {
    leaders = (leaderWithPhoto.data as LeaderItem[]) ?? []
  }

  let teachers: TeacherItem[]
  if (teacherWithPhoto.error && isMissingPhotoColumnError(teacherWithPhoto.error.message)) {
    const fallback = await supabase
      .from('teachers')
      .select(
        'teacher_id, person_id, employment_type, persons(person_id, full_name, highest_qualification, qualifications, email, phone)'
      )
      .eq('institution_id', institutionId)
      .order('created_at', { ascending: false })
    teachers = (fallback.data as TeacherItem[]) ?? []
  } else {
    teachers = (teacherWithPhoto.data as TeacherItem[]) ?? []
  }

  const programmes = (progRes.data as ProgrammeItem[]) ?? []
  const accreditations = (accRes.data as AccreditationItem[]) ?? []
  const sustainability = sustRes.error
    ? []
    : ((sustRes.data as unknown as SustainabilityItem[]) ?? [])

  const statsTableMissing = Boolean(statsRes.error && isMissingRelationError(statsRes.error.message))
  const annualStats = statsRes.error ? [] : ((statsRes.data as InstitutionAnnualStat[]) ?? [])

  // Fetch course counts per programme & assigned programmes per teacher
  const programmeIds = programmes.map((p) => p.programme_id)
  const teacherIds = teachers.map((t) => t.teacher_id)
  const programmeNameById: Record<string, string> = {}
  for (const p of programmes) programmeNameById[p.programme_id] = p.name

  const courseCounts: Record<string, number> = {}
  const teacherProgrammes: Record<string, string[]> = {}

  const [pcRes, tpRes] = await Promise.all([
    programmeIds.length > 0
      ? supabase.from('programme_courses').select('programme_id').in('programme_id', programmeIds)
      : Promise.resolve({ data: [], error: null }),
    teacherIds.length > 0
      ? supabase
          .from('teacher_programmes')
          .select('teacher_id, programme_id')
          .in('teacher_id', teacherIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (!pcRes.error && pcRes.data) {
    for (const row of pcRes.data) {
      courseCounts[row.programme_id] = (courseCounts[row.programme_id] ?? 0) + 1
    }
  }

  if (!tpRes.error && tpRes.data) {
    for (const row of tpRes.data) {
      const pName = programmeNameById[row.programme_id]
      if (!pName) continue
      if (!teacherProgrammes[row.teacher_id]) {
        teacherProgrammes[row.teacher_id] = []
      }
      teacherProgrammes[row.teacher_id].push(pName)
    }
  }

  // Batch-sign logo and all staff photos
  const allPhotoPaths = [
    ...leaders.map((l) => unwrapOne(l.persons)?.photo_path),
    ...teachers.map((t) => unwrapOne(t.persons)?.photo_path),
  ]

  const [logoMap, photoUrls] = await Promise.all([
    !logoColumnMissing && institution.logo_path
      ? createSignedLogoMap([institution.logo_path])
      : Promise.resolve({} as Record<string, string>),
    createSignedPhotoMap(allPhotoPaths),
  ])

  return {
    institution,
    programmes,
    courseCounts,
    leaders,
    teachers,
    teacherProgrammes,
    accreditations,
    sustainability,
    annualStats,
    logoUrl: institution.logo_path ? (logoMap[institution.logo_path] ?? null) : null,
    photoUrls,
    logoColumnMissing,
    statsTableMissing,
    errorMessage: progRes.error?.message ?? accRes.error?.message ?? null,
  }
}

export default function InstitutionDetailPage({
  institutionId,
  role,
  onBack,
  onOpenProgramme,
}: {
  institutionId: string
  role: string | null
  onBack: () => void
  onOpenProgramme: (programmeId: string) => void
}) {
  const canEdit = role === 'admin'

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [institution, setInstitution] = useState<Institution | null>(null)
  const [programmes, setProgrammes] = useState<ProgrammeItem[]>([])
  const [courseCounts, setCourseCounts] = useState<Record<string, number>>({})
  const [leaders, setLeaders] = useState<LeaderItem[]>([])
  const [teachers, setTeachers] = useState<TeacherItem[]>([])
  const [teacherProgrammes, setTeacherProgrammes] = useState<Record<string, string[]>>({})
  const [accreditations, setAccreditations] = useState<AccreditationItem[]>([])
  const [sustainability, setSustainability] = useState<SustainabilityItem[]>([])
  const [annualStats, setAnnualStats] = useState<InstitutionAnnualStat[]>([])
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({})
  const [logoColumnMissing, setLogoColumnMissing] = useState(false)
  const [statsTableMissing, setStatsTableMissing] = useState(false)

  const [editOpen, setEditOpen] = useState(false)
  const [form, setForm] = useState<FormState>({
    name: '',
    country: '',
    state: '',
    governing_bodies: [],
    official_phone: '',
    email: '',
    po_box: '',
  })
  const [governingBodyDraft, setGoverningBodyDraft] = useState('')
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [removeExistingLogo, setRemoveExistingLogo] = useState(false)
  const [saving, setSaving] = useState(false)

  // Sustainability inline Add/Delete state
  const [newSustName, setNewSustName] = useState('')
  const [savingSust, setSavingSust] = useState(false)
  const [sustError, setSustError] = useState<string | null>(null)

  const selectedCountry = findCountryByName(form.country)
  const activeDialCode = selectedCountry?.dialCode ?? ''
  const phoneHasLeadingZero = form.official_phone.trim().startsWith('0')
  const phonePreview = formatInternationalPhone(activeDialCode, form.official_phone)

  function applyPayload(data: DetailPayload) {
    setInstitution(data.institution)
    setProgrammes(data.programmes)
    setCourseCounts(data.courseCounts)
    setLeaders(data.leaders)
    setTeachers(data.teachers)
    setTeacherProgrammes(data.teacherProgrammes)
    setAccreditations(data.accreditations)
    setSustainability(data.sustainability)
    setAnnualStats(data.annualStats)
    setLogoUrl(data.logoUrl)
    setPhotoUrls(data.photoUrls)
    setLogoColumnMissing(data.logoColumnMissing)
    setStatsTableMissing(data.statsTableMissing)
    setBrokenImages({})
    if (data.errorMessage) setError(data.errorMessage)
  }

  async function reloadDetail() {
    setLoading(true)
    setError(null)
    const data = await fetchInstitutionDetail(institutionId)
    applyPayload(data)
    setLoading(false)
  }

  async function reloadSustainability() {
    const { data, error: sustErr } = await supabase
      .from('sustainability_programs')
      .select(SUSTAINABILITY_PK ? `${SUSTAINABILITY_PK}, name` : '*')
      .eq('institution_id', institutionId)
      .order('name', { ascending: true })
    if (sustErr) {
      setSustError(sustErr.message)
      return
    }
    setSustainability((data as unknown as SustainabilityItem[]) ?? [])
  }

  useEffect(() => {
    let active = true
    async function init() {
      const data = await fetchInstitutionDetail(institutionId)
      if (!active) return
      applyPayload(data)
      setLoading(false)
    }
    init()
    return () => {
      active = false
    }
  }, [institutionId])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    if (!editOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setEditOpen(false)
        setGoverningBodyDraft('')
        setLogoFile(null)
        setPreviewUrl(null)
        setRemoveExistingLogo(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editOpen])

  const programmeNames = useMemo(() => {
    const map: Record<string, string> = {}
    for (const p of programmes) map[p.programme_id] = p.name
    return map
  }, [programmes])

  const latestStat = annualStats[0] ?? null

  function getImageSrc(path: string | null | undefined, directUrl?: string | null): string | null {
    if (!path || brokenImages[path]) return null
    return directUrl ?? photoUrls[path] ?? null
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

  function openEditModal() {
    if (!institution) return
    const matchedCountry = findCountryByName(institution.country)
    const normalizedCountry = matchedCountry?.name ?? institution.country
    setForm({
      name: institution.name,
      country: normalizedCountry,
      state: institution.state ?? '',
      governing_bodies: getGoverningBodies(institution),
      official_phone: stripDialCodeForEdit(institution.official_phone, normalizedCountry),
      email: institution.email ?? '',
      po_box: institution.po_box ?? '',
    })
    setGoverningBodyDraft('')
    setLogoFile(null)
    setPreviewUrl(null)
    setRemoveExistingLogo(false)
    setError(null)
    setEditOpen(true)
  }

  function closeEditModal() {
    setEditOpen(false)
    setGoverningBodyDraft('')
    setLogoFile(null)
    setPreviewUrl(null)
    setRemoveExistingLogo(false)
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

  async function handleSaveEdit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!institution) return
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

    const { error: updErr } = await supabase
      .from('institutions')
      .update({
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
      })
      .eq('institution_id', institution.institution_id)

    if (updErr) {
      setError(updErr.message)
      setSaving(false)
      return
    }

    let logoWarning: string | null = null
    const previousLogoPath = institution.logo_path ?? null

    if (!logoColumnMissing && (logoFile || removeExistingLogo)) {
      if (logoFile) {
        const ext = ALLOWED_PHOTO_TYPES[logoFile.type]
        const storagePath = `${institution.institution_id}/${crypto.randomUUID()}.${ext}`
        const { error: uploadErr } = await supabase.storage
          .from('institution-logos')
          .upload(storagePath, logoFile, {
            contentType: logoFile.type,
            upsert: false,
          })

        if (uploadErr) {
          logoWarning = `Details saved, but logo upload failed: ${uploadErr.message}`
        } else {
          const { error: pathErr } = await supabase
            .from('institutions')
            .update({ logo_path: storagePath })
            .eq('institution_id', institution.institution_id)

          if (pathErr) {
            await supabase.storage.from('institution-logos').remove([storagePath])
            logoWarning = `Details saved, but could not link logo: ${pathErr.message}`
          } else if (previousLogoPath) {
            await supabase.storage.from('institution-logos').remove([previousLogoPath])
          }
        }
      } else if (removeExistingLogo && previousLogoPath) {
        const { error: clearErr } = await supabase
          .from('institutions')
          .update({ logo_path: null })
          .eq('institution_id', institution.institution_id)
        if (clearErr) {
          logoWarning = `Details saved, but could not remove logo: ${clearErr.message}`
        } else {
          await supabase.storage.from('institution-logos').remove([previousLogoPath])
        }
      }
    }

    setSaving(false)
    closeEditModal()
    await reloadDetail()
    if (logoWarning) setError(logoWarning)
  }

  async function handleAddSustainability(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!institution) return
    const trimmed = newSustName.trim()
    if (!trimmed) {
      setSustError('Enter a sustainability program name.')
      return
    }

    setSavingSust(true)
    setSustError(null)

    const { error: insErr } = await supabase.from('sustainability_programs').insert({
      institution_id: institution.institution_id,
      name: trimmed,
    })

    if (insErr) {
      setSustError(insErr.message)
      setSavingSust(false)
      return
    }

    setNewSustName('')
    setSavingSust(false)
    await reloadSustainability()
  }

  async function handleDeleteSustainability(item: SustainabilityItem) {
    if (!institution) return
    if (!window.confirm(`Remove "${item.name}" from sustainability programs?`)) return

    setSustError(null)
    const pk = getSustainabilityPk(item)

    const { error: delErr } = pk
      ? await supabase.from('sustainability_programs').delete().eq(pk.column, pk.value)
      : await supabase
          .from('sustainability_programs')
          .delete()
          .eq('institution_id', institution.institution_id)
          .eq('name', item.name)

    if (delErr) {
      setSustError(delErr.message)
      return
    }

    await reloadSustainability()
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className="emis-btn-secondary py-1.5 text-xs">
          <ArrowLeftIcon className="h-4 w-4" />
          Back to Directory
        </button>
        <div className="emis-card py-14 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading institution profile...
        </div>
      </div>
    )
  }

  if (!institution) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className="emis-btn-secondary py-1.5 text-xs">
          <ArrowLeftIcon className="h-4 w-4" />
          Back to Directory
        </button>
        <div className="emis-alert-error">{error ?? 'Institution not found.'}</div>
      </div>
    )
  }

  const heroLogoSrc = getImageSrc(institution.logo_path, logoUrl)
  const modalLogoSrc = removeExistingLogo ? null : previewUrl ?? heroLogoSrc
  const governingBodies = getGoverningBodies(institution)

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="emis-btn-secondary py-1.5 text-xs">
          <ArrowLeftIcon className="h-4 w-4" />
          Back to Directory
        </button>
        {canEdit && (
          <button type="button" onClick={openEditModal} className="emis-btn-primary py-1.5 text-xs">
            Edit Institution
          </button>
        )}
      </div>

      {error && !editOpen && <div className="emis-alert-error">{error}</div>}
      {statsTableMissing && (
        <div className="emis-alert-info">
          Run <strong>004_institution_logos_courses_students.sql</strong> in Supabase to enable
          course counts and student/graduation demographics.
        </div>
      )}

      {/* Hero Profile Card */}
      <section className="emis-card p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div
            className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border text-2xl font-bold shadow-xs"
            style={{
              backgroundColor: heroLogoSrc ? '#ffffff' : 'var(--accent-soft)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--accent-soft-text)',
            }}
          >
            {heroLogoSrc ? (
              <img
                src={heroLogoSrc}
                alt={`${institution.name} logo`}
                className="h-full w-full object-contain p-1.5"
                onError={() => {
                  const path = institution.logo_path
                  if (path) {
                    setBrokenImages((prev) => ({ ...prev, [path]: true }))
                  }
                }}
              />
            ) : (
              getInitials(institution.name)
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
              >
                <BuildingIcon className="h-3.5 w-3.5" />
                {institution.country}
              </span>
              {institution.state && (
                <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  {institution.state}
                </span>
              )}
            </div>

            <h2 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {institution.name}
            </h2>

            <dl
              className="grid gap-x-6 gap-y-1.5 pt-1 text-xs sm:grid-cols-2 lg:grid-cols-4"
              style={{ color: 'var(--text-secondary)' }}
            >
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Governing Bodies</dt>
                <dd className="mt-0.5">
                  {governingBodies.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {governingBodies.map((body, idx) => (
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
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      —
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Email</dt>
                <dd className="font-medium break-all" style={{ color: 'var(--text-primary)' }}>
                  {institution.email ?? '—'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Phone</dt>
                <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {institution.official_phone ?? '—'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>P.O. Box</dt>
                <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {institution.po_box ? `P.O. Box ${institution.po_box}` : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Programmes</span>
            <BookIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {programmes.length}
          </p>
        </div>

        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Leaders</span>
            <ShieldUserIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {leaders.length}
          </p>
        </div>

        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Teachers</span>
            <UsersIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {teachers.length}
          </p>
        </div>

        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Students {latestStat ? `(${latestStat.academic_year})` : ''}</span>
            <GraduationCapIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {latestStat ? latestStat.total_students.toLocaleString() : '—'}
          </p>
          {latestStat && (
            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {latestStat.male_students} M · {latestStat.female_students} F
            </p>
          )}
        </div>

        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Graduates {latestStat ? `(${latestStat.academic_year})` : ''}</span>
            <AwardIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {latestStat ? latestStat.total_graduates.toLocaleString() : '—'}
          </p>
          {latestStat && (
            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {latestStat.male_graduates} M · {latestStat.female_graduates} F
            </p>
          )}
        </div>
      </section>

      {/* Programmes Section */}
      <section className="emis-card overflow-hidden p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Academic Programmes ({programmes.length})
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Click any programme to view and manage its courses and semesters.
            </p>
          </div>
        </div>

        {programmes.length === 0 ? (
          <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            No programmes recorded for this institution yet.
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
                  <th className="px-4 py-2.5 font-semibold">Courses</th>
                  <th className="px-4 py-2.5 font-semibold">Delivery</th>
                  <th className="px-4 py-2.5 font-semibold">Duration</th>
                  <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">Tuition</th>
                </tr>
              </thead>
              <tbody>
                {programmes.map((prog) => {
                  const count = courseCounts[prog.programme_id] ?? 0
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
                        <div className="flex items-center gap-2">
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {prog.name}
                          </span>
                          <ArrowUpRightIcon className="h-3.5 w-3.5 text-blue-500" />
                        </div>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {prog.qualification ?? 'Qualification not set'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                          style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                        >
                          {count} {count === 1 ? 'course' : 'courses'}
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
                        className="px-4 py-3.5 text-right text-xs font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {prog.tuition_fee !== null && prog.currency_code
                          ? `${prog.currency_code} ${Number(prog.tuition_fee).toLocaleString()}`
                          : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Leaders Section */}
      <section className="emis-card p-5">
        <h3 className="mb-4 text-base font-bold" style={{ color: 'var(--text-primary)' }}>
          Leaders ({leaders.length})
        </h3>

        {leaders.length === 0 ? (
          <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            No leadership appointments recorded for this institution yet.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {leaders.map((leader) => {
              const person = unwrapOne(leader.persons)
              const displayName = person?.full_name ?? 'Unnamed Leader'
              const src = getImageSrc(person?.photo_path)
              const quals = getQualifications(person)
              return (
                <div
                  key={leader.leader_id}
                  className="flex items-start gap-3.5 rounded-2xl border p-4"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div
                    className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl text-sm font-bold"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-soft-text)',
                    }}
                  >
                    {src ? (
                      <img
                        src={src}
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
                      className="inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                    >
                      {LEADER_ROLE_LABELS[leader.role]}
                    </span>
                    <p
                      className="mt-1 truncate text-sm font-bold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {displayName}
                    </p>
                    {quals.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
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
                    {(person?.email || person?.phone) && (
                      <p className="mt-1 truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {person.email ?? person.phone}
                      </p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Teachers Section */}
      <section className="emis-card overflow-hidden p-5">
        <h3 className="mb-4 text-base font-bold" style={{ color: 'var(--text-primary)' }}>
          Teachers & Faculty ({teachers.length})
        </h3>

        {teachers.length === 0 ? (
          <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            No teachers assigned to this institution yet.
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
                  <th className="px-4 py-2.5 font-semibold">Employment</th>
                  <th className="px-4 py-2.5 font-semibold">Assigned Programmes</th>
                  <th className="rounded-r-xl px-4 py-2.5 font-semibold">Contact</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((t) => {
                  const person = unwrapOne(t.persons)
                  const name = person?.full_name ?? 'Unnamed Teacher'
                  const src = getImageSrc(person?.photo_path)
                  const quals = getQualifications(person)
                  const assigned = teacherProgrammes[t.teacher_id] ?? []
                  return (
                    <tr
                      key={t.teacher_id}
                      className="border-b last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent-soft-text)',
                            }}
                          >
                            {src ? (
                              <img
                                src={src}
                                alt={name}
                                className="h-full w-full object-cover"
                                onError={() => {
                                  const path = person?.photo_path
                                  if (path) {
                                    setBrokenImages((prev) => ({ ...prev, [path]: true }))
                                  }
                                }}
                              />
                            ) : (
                              getInitials(name)
                            )}
                          </div>
                          <div>
                            <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {name}
                            </p>
                            {quals.length > 0 && (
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
                            )}
                          </div>
                        </div>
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
                        {assigned.length === 0 ? (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            None linked
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {assigned.map((progName) => (
                              <span
                                key={progName}
                                className="rounded-full border px-2 py-0.5 text-[11px]"
                                style={{
                                  borderColor: 'var(--border-subtle)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {progName}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        <p>{person?.email ?? '—'}</p>
                        {person?.phone && (
                          <p style={{ color: 'var(--text-muted)' }}>{person.phone}</p>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Student Demographics & Graduations */}
      <section className="emis-card overflow-hidden p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Student Demographics & Graduations
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Annual enrollment and graduation totals. Add or update records in the{' '}
              <strong>Students</strong> tab.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              Male
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#0d9488' }} />
              Female
            </span>
          </div>
        </div>

        {annualStats.length === 0 ? (
          <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            No annual student or graduation records entered yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead
                className="text-[11px] uppercase tracking-wider"
                style={{ backgroundColor: 'var(--bg-table-head)', color: 'var(--text-muted)' }}
              >
                <tr>
                  <th className="rounded-l-xl px-4 py-2.5 font-semibold">Year</th>
                  <th className="px-4 py-2.5 font-semibold">Enrolled (M / F)</th>
                  <th className="px-4 py-2.5 font-semibold">Gender Split</th>
                  <th className="px-4 py-2.5 font-semibold">Total Students</th>
                  <th className="px-4 py-2.5 font-semibold">Graduated (M / F)</th>
                  <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">
                    Total Graduated
                  </th>
                </tr>
              </thead>
              <tbody>
                {annualStats.map((row) => {
                  const malePct =
                    row.total_students > 0
                      ? Math.round((row.male_students / row.total_students) * 100)
                      : 0
                  const femalePct = row.total_students > 0 ? 100 - malePct : 0

                  return (
                    <tr
                      key={row.stat_id}
                      className="border-b last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <td className="px-4 py-3.5 font-bold" style={{ color: 'var(--text-primary)' }}>
                        {row.academic_year}
                      </td>
                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {row.male_students.toLocaleString()} M / {row.female_students.toLocaleString()}{' '}
                        F
                      </td>
                      <td className="px-4 py-3.5">
                        {row.total_students > 0 ? (
                          <div className="w-36 space-y-1">
                            <div
                              className="flex h-2.5 w-full overflow-hidden rounded-full"
                              style={{ backgroundColor: 'var(--bg-card-muted)' }}
                            >
                              <div
                                style={{
                                  width: `${malePct}%`,
                                  backgroundColor: 'var(--accent)',
                                }}
                              />
                              <div
                                style={{
                                  width: `${femalePct}%`,
                                  backgroundColor: '#0d9488',
                                }}
                              />
                            </div>
                            <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                              {malePct}% M · {femalePct}% F
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            —
                          </span>
                        )}
                      </td>
                      <td
                        className="px-4 py-3.5 font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {row.total_students.toLocaleString()}
                      </td>
                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {row.male_graduates.toLocaleString()} M /{' '}
                        {row.female_graduates.toLocaleString()} F
                      </td>
                      <td
                        className="px-4 py-3.5 text-right font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {row.total_graduates.toLocaleString()}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Accreditations & Sustainability Programs */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="emis-card p-5">
          <h3 className="mb-3 text-base font-bold" style={{ color: 'var(--text-primary)' }}>
            Accreditations ({accreditations.length})
          </h3>
          {accreditations.length === 0 ? (
            <p className="py-4 text-sm" style={{ color: 'var(--text-muted)' }}>
              No accreditations recorded for this institution.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {accreditations.map((acc) => (
                <li
                  key={acc.accreditation_id}
                  className="rounded-2xl border p-3.5"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {acc.body_name}
                    </p>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                    >
                      {acc.level}
                    </span>
                  </div>
                  <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                    {acc.programme_id
                      ? `Programme: ${programmeNames[acc.programme_id] ?? 'Linked programme'}`
                      : 'Institution-wide'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="emis-card p-5">
          <h3 className="mb-3 text-base font-bold" style={{ color: 'var(--text-primary)' }}>
            Sustainability Programs ({sustainability.length})
          </h3>

          {sustError && <div className="emis-alert-error mb-3">{sustError}</div>}

          {sustainability.length === 0 ? (
            <p className="py-4 text-sm" style={{ color: 'var(--text-muted)' }}>
              No sustainability programs recorded for this institution.
            </p>
          ) : (
            <ul className="space-y-2">
              {sustainability.map((item, idx) => {
                const pk = getSustainabilityPk(item)
                const itemKey = pk ? `${pk.column}-${String(pk.value)}` : `${item.name}-${idx}`
                return (
                  <li
                    key={itemKey}
                    className="flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {item.name}
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSustainability(item)}
                        className="emis-btn-danger shrink-0 py-1 text-xs"
                      >
                        Delete
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {canEdit && (
            <form onSubmit={handleAddSustainability} className="mt-4 flex gap-2">
              <input
                value={newSustName}
                onChange={(e) => setNewSustName(e.target.value)}
                placeholder="Add sustainability program name..."
                className="emis-input py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={savingSust || !newSustName.trim()}
                className="emis-btn-primary shrink-0 py-1.5 text-xs disabled:opacity-50"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                {savingSust ? 'Adding...' : 'Add'}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Edit Institution & Logo Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop)' }}
          onClick={closeEditModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="inst-detail-edit-title"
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
                id="inst-detail-edit-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Edit Institution
              </h3>
              <button
                type="button"
                onClick={closeEditModal}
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

            <form onSubmit={handleSaveEdit} className="space-y-4 p-6">
              {error && <div className="emis-alert-error">{error}</div>}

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
                      alt="Logo preview"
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
                    JPEG, PNG, or WebP · Max 5 MB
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
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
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
                    onChange={(e) => setForm((prev) => ({ ...prev, country: e.target.value }))}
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
                    onChange={(e) => setForm((prev) => ({ ...prev, state: e.target.value }))}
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
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, official_phone: e.target.value }))
                      }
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
                    onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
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
                    onChange={(e) => setForm((prev) => ({ ...prev, po_box: e.target.value }))}
                    className="emis-input"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeEditModal} className="emis-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="emis-btn-primary">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}