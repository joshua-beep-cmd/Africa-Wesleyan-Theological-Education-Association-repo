import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import {
  DELIVERY_MODE_LABELS,
  DELIVERY_MODE_OPTIONS,
  EMPLOYMENT_TYPE_LABELS,
  createSignedLogoMap,
  createSignedPhotoMap,
  getInitials,
  isMissingLogoColumnError,
  isMissingPhotoColumnError,
  unwrapOne,
  type CourseRow,
  type DeliveryMode,
  type EmploymentType,
  type Institution,
  type PersonRow,
} from '../lib/types'
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  AwardIcon,
  BookIcon,
  BuildingIcon,
  CloseIcon,
  PlusIcon,
  UsersIcon,
} from '../components/Icons'

type ProgrammeInfo = {
  programme_id: string
  institution_id: string
  name: string
  qualification: string | null
  duration_months: number | null
  tuition_fee: number | null
  currency_code: string | null
  last_revised_on?: string | null
  delivery_modes?: DeliveryMode[]
}

type InstitutionSummary = Pick<
  Institution,
  'institution_id' | 'name' | 'country' | 'state' | 'logo_path'
>

type SiblingProgramme = {
  programme_id: string
  name: string
}

type RawLinkRow = {
  programme_id: string
  course_id: string
  institution_id: string
  semester: number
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

type LinkedCourseEntry = {
  course: CourseRow
  semester: number
  sharedWith: string[]
}

type ProgrammeFormState = {
  name: string
  qualification: string
  duration_months: string
  tuition_fee: string
  currency_code: string
  last_revised_on: string
  delivery_modes: DeliveryMode[]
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

function isDuplicateError(code: string | undefined, message: string | undefined): boolean {
  return code === '23505' || Boolean(message?.toLowerCase().includes('duplicate key'))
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

type DetailPayload = {
  programme: ProgrammeInfo | null
  institution: InstitutionSummary | null
  institutionLogoUrl: string | null
  siblingProgrammes: SiblingProgramme[]
  allCourses: CourseRow[]
  allLinks: RawLinkRow[]
  teachers: TeacherItem[]
  photoUrls: Record<string, string>
  accreditations: AccreditationItem[]
  coursesTableMissing: boolean
  lastRevisedColumnMissing: boolean
  errorMessage: string | null
}

async function fetchProgrammeDetail(programmeId: string): Promise<DetailPayload> {
  const empty: DetailPayload = {
    programme: null,
    institution: null,
    institutionLogoUrl: null,
    siblingProgrammes: [],
    allCourses: [],
    allLinks: [],
    teachers: [],
    photoUrls: {},
    accreditations: [],
    coursesTableMissing: false,
    lastRevisedColumnMissing: false,
    errorMessage: null,
  }

  let lastRevisedColumnMissing = false
  let programme: ProgrammeInfo | null
  let progError: string | null

  const progWithRev = await supabase
    .from('programmes')
    .select(
      'programme_id, institution_id, name, qualification, duration_months, tuition_fee, currency_code, last_revised_on, delivery_modes'
    )
    .eq('programme_id', programmeId)
    .maybeSingle()

  if (progWithRev.error && isMissingLastRevisedColumnError(progWithRev.error.message)) {
    lastRevisedColumnMissing = true
    const fallback = await supabase
      .from('programmes')
      .select(
        'programme_id, institution_id, name, qualification, duration_months, tuition_fee, currency_code, delivery_modes'
      )
      .eq('programme_id', programmeId)
      .maybeSingle()
    programme = (fallback.data as ProgrammeInfo | null) ?? null
    progError = fallback.error?.message ?? null
  } else {
    programme = (progWithRev.data as ProgrammeInfo | null) ?? null
    progError = progWithRev.error?.message ?? null
  }

  if (progError || !programme) {
    return {
      ...empty,
      lastRevisedColumnMissing,
      errorMessage: progError ?? 'Programme not found.',
    }
  }

  const institutionId = programme.institution_id

  // Fetch institution (with safe logo_path fallback)
  let logoColumnMissing = false
  let institution: InstitutionSummary | null

  const instWithLogo = await supabase
    .from('institutions')
    .select('institution_id, name, country, state, logo_path')
    .eq('institution_id', institutionId)
    .maybeSingle()

  if (instWithLogo.error && isMissingLogoColumnError(instWithLogo.error.message)) {
    logoColumnMissing = true
    const fallback = await supabase
      .from('institutions')
      .select('institution_id, name, country, state')
      .eq('institution_id', institutionId)
      .maybeSingle()
    institution = (fallback.data as InstitutionSummary | null) ?? null
  } else {
    institution = (instWithLogo.data as InstitutionSummary | null) ?? null
  }

  // Parallel fetches for sibling programmes, courses catalog, course links, teachers, accreditations
  const [sibRes, coursesRes, linksRes, tpRes, accRes] = await Promise.all([
    supabase
      .from('programmes')
      .select('programme_id, name')
      .eq('institution_id', institutionId)
      .order('name', { ascending: true }),
    supabase
      .from('courses')
      .select('course_id, institution_id, code, name')
      .eq('institution_id', institutionId)
      .order('code', { ascending: true }),
    supabase
      .from('programme_courses')
      .select('programme_id, course_id, institution_id, semester')
      .eq('institution_id', institutionId),
    supabase.from('teacher_programmes').select('teacher_id').eq('programme_id', programmeId),
    supabase
      .from('accreditations')
      .select('accreditation_id, programme_id, body_name, level')
      .eq('institution_id', institutionId)
      .or(`programme_id.eq.${programmeId},programme_id.is.null`)
      .order('body_name', { ascending: true }),
  ])

  const coursesTableMissing = Boolean(
    (coursesRes.error && isMissingRelationError(coursesRes.error.message)) ||
      (linksRes.error && isMissingRelationError(linksRes.error.message))
  )

  const teacherIds =
    !tpRes.error && tpRes.data ? Array.from(new Set(tpRes.data.map((r) => r.teacher_id))) : []

  let teachers: TeacherItem[] = []
  if (teacherIds.length > 0) {
    const teacherWithPhoto = await supabase
      .from('teachers')
      .select(
        'teacher_id, person_id, employment_type, persons(person_id, full_name, highest_qualification, email, phone, photo_path)'
      )
      .in('teacher_id', teacherIds)
      .order('created_at', { ascending: false })

    if (teacherWithPhoto.error && isMissingPhotoColumnError(teacherWithPhoto.error.message)) {
      const fallback = await supabase
        .from('teachers')
        .select(
          'teacher_id, person_id, employment_type, persons(person_id, full_name, highest_qualification, email, phone)'
        )
        .in('teacher_id', teacherIds)
        .order('created_at', { ascending: false })
      teachers = (fallback.data as TeacherItem[]) ?? []
    } else {
      teachers = (teacherWithPhoto.data as TeacherItem[]) ?? []
    }
  }

  const [logoMap, photoUrls] = await Promise.all([
    !logoColumnMissing && institution?.logo_path
      ? createSignedLogoMap([institution.logo_path])
      : Promise.resolve({} as Record<string, string>),
    createSignedPhotoMap(teachers.map((t) => unwrapOne(t.persons)?.photo_path)),
  ])

  const accreditations = ((accRes.data as AccreditationItem[]) ?? []).sort((a, b) => {
    const aSpecific = a.programme_id === programmeId ? 0 : 1
    const bSpecific = b.programme_id === programmeId ? 0 : 1
    if (aSpecific !== bSpecific) return aSpecific - bSpecific
    return a.body_name.localeCompare(b.body_name)
  })

  return {
    programme,
    institution,
    institutionLogoUrl: institution?.logo_path
      ? (logoMap[institution.logo_path] ?? null)
      : null,
    siblingProgrammes: (sibRes.data as SiblingProgramme[]) ?? [],
    allCourses: coursesRes.error ? [] : ((coursesRes.data as CourseRow[]) ?? []),
    allLinks: linksRes.error ? [] : ((linksRes.data as RawLinkRow[]) ?? []),
    teachers,
    photoUrls,
    accreditations,
    coursesTableMissing,
    lastRevisedColumnMissing,
    errorMessage: accRes.error?.message ?? null,
  }
}

export default function ProgrammeDetailPage({
  programmeId,
  role,
  backLabel,
  onBack,
  onOpenInstitution,
}: {
  programmeId: string
  role: string | null
  backLabel: string
  onBack: () => void
  onOpenInstitution: (institutionId: string) => void
}) {
  const canEdit = role === 'admin'
  const canDelete = role === 'admin'

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [programme, setProgramme] = useState<ProgrammeInfo | null>(null)
  const [institution, setInstitution] = useState<InstitutionSummary | null>(null)
  const [institutionLogoUrl, setInstitutionLogoUrl] = useState<string | null>(null)
  const [siblingProgrammes, setSiblingProgrammes] = useState<SiblingProgramme[]>([])
  const [allCourses, setAllCourses] = useState<CourseRow[]>([])
  const [allLinks, setAllLinks] = useState<RawLinkRow[]>([])
  const [teachers, setTeachers] = useState<TeacherItem[]>([])
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})
  const [accreditations, setAccreditations] = useState<AccreditationItem[]>([])
  const [coursesTableMissing, setCoursesTableMissing] = useState(false)
  const [lastRevisedColumnMissing, setLastRevisedColumnMissing] = useState(false)
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({})

  const [courseSearch, setCourseSearch] = useState('')

  // Edit Programme modal
  const [editProgOpen, setEditProgOpen] = useState(false)
  const [progForm, setProgForm] = useState<ProgrammeFormState>({
    name: '',
    qualification: '',
    duration_months: '',
    tuition_fee: '',
    currency_code: '',
    last_revised_on: '',
    delivery_modes: [],
  })
  const [savingProg, setSavingProg] = useState(false)

  // Add / Link Course modal
  const [addCourseOpen, setAddCourseOpen] = useState(false)
  const [addMode, setAddMode] = useState<'existing' | 'create'>('create')
  const [selectedExistingCourseId, setSelectedExistingCourseId] = useState('')
  const [newCourseCode, setNewCourseCode] = useState('')
  const [newCourseName, setNewCourseName] = useState('')
  const [addSemester, setAddSemester] = useState('1')
  const [savingAddCourse, setSavingAddCourse] = useState(false)

  // Edit Linked Course & Semester modal
  const [editingEntry, setEditingEntry] = useState<LinkedCourseEntry | null>(null)
  const [editCourseCode, setEditCourseCode] = useState('')
  const [editCourseName, setEditCourseName] = useState('')
  const [editSemester, setEditSemester] = useState('1')
  const [savingEditCourse, setSavingEditCourse] = useState(false)

  function applyPayload(data: DetailPayload) {
    setProgramme(data.programme)
    setInstitution(data.institution)
    setInstitutionLogoUrl(data.institutionLogoUrl)
    setSiblingProgrammes(data.siblingProgrammes)
    setAllCourses(data.allCourses)
    setAllLinks(data.allLinks)
    setTeachers(data.teachers)
    setPhotoUrls(data.photoUrls)
    setAccreditations(data.accreditations)
    setCoursesTableMissing(data.coursesTableMissing)
    setLastRevisedColumnMissing(data.lastRevisedColumnMissing)
    setBrokenImages({})
    if (data.errorMessage) setError(data.errorMessage)
  }

  async function reloadDetail() {
    setLoading(true)
    setError(null)
    const data = await fetchProgrammeDetail(programmeId)
    applyPayload(data)
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    async function init() {
      const data = await fetchProgrammeDetail(programmeId)
      if (!active) return
      applyPayload(data)
      setLoading(false)
    }
    init()
    return () => {
      active = false
    }
  }, [programmeId])

  useEffect(() => {
    if (!editProgOpen && !addCourseOpen && !editingEntry) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setEditProgOpen(false)
        setAddCourseOpen(false)
        setEditingEntry(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editProgOpen, addCourseOpen, editingEntry])

  const { linkedEntries, availableToLink, unlinkedCatalogCourses, semesterCount } = useMemo(() => {
    const courseById = new Map<string, CourseRow>()
    for (const c of allCourses) courseById.set(c.course_id, c)

    const progNameById = new Map<string, string>()
    for (const p of siblingProgrammes) progNameById.set(p.programme_id, p.name)

    const linkedProgIdsByCourse = new Map<string, string[]>()
    for (const link of allLinks) {
      const list = linkedProgIdsByCourse.get(link.course_id) ?? []
      list.push(link.programme_id)
      linkedProgIdsByCourse.set(link.course_id, list)
    }

    const thisLinks = allLinks.filter((l) => l.programme_id === programmeId)
    const thisLinkedCourseIds = new Set(thisLinks.map((l) => l.course_id))

    const entries: LinkedCourseEntry[] = []
    const semesters = new Set<number>()
    for (const link of thisLinks) {
      const course = courseById.get(link.course_id)
      if (!course) continue
      semesters.add(link.semester)
      const sharedWith = (linkedProgIdsByCourse.get(link.course_id) ?? [])
        .filter((pid) => pid !== programmeId)
        .map((pid) => progNameById.get(pid))
        .filter((n): n is string => Boolean(n))
        .sort((a, b) => a.localeCompare(b))
      entries.push({
        course,
        semester: link.semester,
        sharedWith,
      })
    }

    entries.sort((a, b) => {
      if (a.semester !== b.semester) return a.semester - b.semester
      return a.course.code.localeCompare(b.course.code)
    })

    const available = allCourses.filter((c) => !thisLinkedCourseIds.has(c.course_id))
    const unlinkedEverywhere = allCourses.filter(
      (c) => (linkedProgIdsByCourse.get(c.course_id)?.length ?? 0) === 0
    )

    return {
      linkedEntries: entries,
      availableToLink: available,
      unlinkedCatalogCourses: unlinkedEverywhere,
      semesterCount: semesters.size,
    }
  }, [allCourses, allLinks, siblingProgrammes, programmeId])

  const groupedBySemester = useMemo(() => {
    const q = courseSearch.trim().toLowerCase()
    const filtered = !q
      ? linkedEntries
      : linkedEntries.filter(
          (entry) =>
            entry.course.code.toLowerCase().includes(q) ||
            entry.course.name.toLowerCase().includes(q) ||
            `semester ${entry.semester}`.includes(q)
        )

    const map = new Map<number, LinkedCourseEntry[]>()
    for (const entry of filtered) {
      const list = map.get(entry.semester) ?? []
      list.push(entry)
      map.set(entry.semester, list)
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0])
  }, [linkedEntries, courseSearch])

  function getImageSrc(path: string | null | undefined, directUrl?: string | null): string | null {
    if (!path || brokenImages[path]) return null
    return directUrl ?? photoUrls[path] ?? null
  }

  function parseSemester(raw: string): number | null {
    const trimmed = raw.trim()
    if (!trimmed) return null
    const num = Number(trimmed)
    if (!Number.isInteger(num) || num < 1 || num > 20) return null
    return num
  }

  function toggleDeliveryMode(mode: DeliveryMode) {
    setProgForm((prev) => ({
      ...prev,
      delivery_modes: prev.delivery_modes.includes(mode)
        ? prev.delivery_modes.filter((m) => m !== mode)
        : [...prev.delivery_modes, mode],
    }))
  }

  function openEditProgrammeModal() {
    if (!programme) return
    setProgForm({
      name: programme.name,
      qualification: programme.qualification ?? '',
      duration_months: programme.duration_months !== null ? String(programme.duration_months) : '',
      tuition_fee: programme.tuition_fee !== null ? String(programme.tuition_fee) : '',
      currency_code: programme.currency_code ?? '',
      last_revised_on: programme.last_revised_on ?? '',
      delivery_modes: programme.delivery_modes ?? [],
    })
    setError(null)
    setEditProgOpen(true)
  }

  async function handleSaveProgramme(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!programme) return
    if (!progForm.name.trim()) {
      setError('Programme name is required.')
      return
    }

    let durationMonths: number | null = null
    if (progForm.duration_months.trim() !== '') {
      const parsedDuration = Number(progForm.duration_months.trim())
      if (!Number.isInteger(parsedDuration) || parsedDuration < 1) {
        setError('Duration must be a whole number of months (1 or greater).')
        return
      }
      durationMonths = parsedDuration
    }

    let tuitionFee: number | null = null
    const currencyCode = progForm.currency_code.trim().toUpperCase() || null
    if (progForm.tuition_fee.trim() !== '') {
      const parsedFee = Number(progForm.tuition_fee.trim())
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

    const revisedOn = progForm.last_revised_on.trim() || null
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

    setSavingProg(true)
    setError(null)

    const payload: {
      name: string
      qualification: string | null
      duration_months: number | null
      tuition_fee: number | null
      currency_code: string | null
      delivery_modes: DeliveryMode[]
      last_revised_on?: string | null
    } = {
      name: progForm.name.trim(),
      qualification: progForm.qualification.trim() || null,
      duration_months: durationMonths,
      tuition_fee: tuitionFee,
      currency_code: currencyCode,
      delivery_modes: progForm.delivery_modes,
    }

    if (!lastRevisedColumnMissing) {
      payload.last_revised_on = revisedOn
    }

    const { error: updErr } = await supabase
      .from('programmes')
      .update(payload)
      .eq('programme_id', programme.programme_id)

    if (updErr) {
      setError(updErr.message)
      setSavingProg(false)
      return
    }

    setSavingProg(false)
    setEditProgOpen(false)
    await reloadDetail()
  }

  function openAddCourseModal() {
    setError(null)
    setAddMode(availableToLink.length > 0 ? 'existing' : 'create')
    setSelectedExistingCourseId(availableToLink[0]?.course_id ?? '')
    setNewCourseCode('')
    setNewCourseName('')
    setAddSemester('1')
    setAddCourseOpen(true)
  }

  async function handleAddCourse(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!programme) return

    const semester = parseSemester(addSemester)
    if (semester === null) {
      setError('Semester must be a whole number between 1 and 20.')
      return
    }

    setSavingAddCourse(true)
    setError(null)

    if (addMode === 'existing') {
      if (!selectedExistingCourseId) {
        setError('Select a course to link.')
        setSavingAddCourse(false)
        return
      }

      const { error: linkErr } = await supabase.from('programme_courses').insert({
        programme_id: programme.programme_id,
        course_id: selectedExistingCourseId,
        institution_id: programme.institution_id,
        semester,
      })

      if (linkErr) {
        setError(
          isDuplicateError(linkErr.code, linkErr.message)
            ? 'That course is already linked to this programme.'
            : linkErr.message
        )
        setSavingAddCourse(false)
        return
      }
    } else {
      const code = newCourseCode.trim()
      const name = newCourseName.trim()
      if (!code || !name) {
        setError('Course code and course name are required.')
        setSavingAddCourse(false)
        return
      }

      const { data: createdCourse, error: createErr } = await supabase
        .from('courses')
        .insert({
          institution_id: programme.institution_id,
          code,
          name,
        })
        .select('course_id')
        .single()

      if (createErr || !createdCourse) {
        setError(
          isDuplicateError(createErr?.code, createErr?.message)
            ? `A course with code "${code}" already exists at this institution. Switch to "Link Existing Course" to add it here.`
            : (createErr?.message ?? 'Could not create course.')
        )
        setSavingAddCourse(false)
        return
      }

      const { error: linkErr } = await supabase.from('programme_courses').insert({
        programme_id: programme.programme_id,
        course_id: createdCourse.course_id,
        institution_id: programme.institution_id,
        semester,
      })

      if (linkErr) {
        await supabase.from('courses').delete().eq('course_id', createdCourse.course_id)
        setError(`Could not link new course to this programme: ${linkErr.message}`)
        setSavingAddCourse(false)
        return
      }
    }

    setSavingAddCourse(false)
    setAddCourseOpen(false)
    await reloadDetail()
  }

  function openEditCourseModal(entry: LinkedCourseEntry) {
    setError(null)
    setEditingEntry(entry)
    setEditCourseCode(entry.course.code)
    setEditCourseName(entry.course.name)
    setEditSemester(String(entry.semester))
  }

  async function handleSaveCourseEdit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!programme || !editingEntry) return

    const code = editCourseCode.trim()
    const name = editCourseName.trim()
    const semester = parseSemester(editSemester)

    if (!code || !name) {
      setError('Course code and course name are required.')
      return
    }
    if (semester === null) {
      setError('Semester must be a whole number between 1 and 20.')
      return
    }

    setSavingEditCourse(true)
    setError(null)

    const courseChanged = code !== editingEntry.course.code || name !== editingEntry.course.name
    const semesterChanged = semester !== editingEntry.semester

    if (courseChanged) {
      const { error: courseErr } = await supabase
        .from('courses')
        .update({ code, name })
        .eq('course_id', editingEntry.course.course_id)
      if (courseErr) {
        setError(
          isDuplicateError(courseErr.code, courseErr.message)
            ? `Another course at this institution already uses code "${code}".`
            : courseErr.message
        )
        setSavingEditCourse(false)
        return
      }
    }

    if (semesterChanged) {
      const { error: semErr } = await supabase
        .from('programme_courses')
        .update({ semester })
        .eq('programme_id', programme.programme_id)
        .eq('course_id', editingEntry.course.course_id)
      if (semErr) {
        setSavingEditCourse(false)
        setEditingEntry(null)
        await reloadDetail()
        setError(`Course details updated, but semester update failed: ${semErr.message}`)
        return
      }
    }

    setSavingEditCourse(false)
    setEditingEntry(null)
    await reloadDetail()
  }

  async function handleUnlinkCourse(entry: LinkedCourseEntry) {
    if (!programme) return
    const sharedNote =
      entry.sharedWith.length > 0
        ? ` It will remain in ${entry.sharedWith.join(', ')}.`
        : ' It will stay available in the institution catalog for reuse.'

    if (
      !window.confirm(
        `Remove "${entry.course.code} — ${entry.course.name}" from "${programme.name}"?${sharedNote}`
      )
    ) {
      return
    }

    setError(null)
    const { error: delErr } = await supabase
      .from('programme_courses')
      .delete()
      .eq('programme_id', programme.programme_id)
      .eq('course_id', entry.course.course_id)

    if (delErr) {
      setError(delErr.message)
      return
    }
    await reloadDetail()
  }

  async function handleDeleteCatalogCourse(course: CourseRow) {
    if (
      !window.confirm(
        `Permanently delete unused course "${course.code} — ${course.name}" from this institution's catalog?`
      )
    ) {
      return
    }
    setError(null)
    const { error: delErr } = await supabase
      .from('courses')
      .delete()
      .eq('course_id', course.course_id)
    if (delErr) {
      setError(delErr.message)
      return
    }
    await reloadDetail()
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className="emis-btn-secondary py-1.5 text-xs">
          <ArrowLeftIcon className="h-4 w-4" />
          {backLabel}
        </button>
        <div className="emis-card py-14 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading programme profile...
        </div>
      </div>
    )
  }

  if (!programme) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className="emis-btn-secondary py-1.5 text-xs">
          <ArrowLeftIcon className="h-4 w-4" />
          {backLabel}
        </button>
        <div className="emis-alert-error">{error ?? 'Programme not found.'}</div>
      </div>
    )
  }

  const instLogoSrc = getImageSrc(institution?.logo_path, institutionLogoUrl)
  const revisedLabel = formatRevisionDate(programme.last_revised_on)

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="emis-btn-secondary py-1.5 text-xs">
          <ArrowLeftIcon className="h-4 w-4" />
          {backLabel}
        </button>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={openEditProgrammeModal}
              className="emis-btn-secondary py-1.5 text-xs"
            >
              Edit Programme
            </button>
          )}
          {canEdit && !coursesTableMissing && (
            <button
              type="button"
              onClick={openAddCourseModal}
              className="emis-btn-primary py-1.5 text-xs"
            >
              <PlusIcon className="h-4 w-4" />
              Add / Link Course
            </button>
          )}
        </div>
      </div>

      {error && !editProgOpen && !addCourseOpen && !editingEntry && (
        <div className="emis-alert-error">{error}</div>
      )}

      {coursesTableMissing && (
        <div className="emis-alert-info">
          Run <strong>004_institution_logos_courses_students.sql</strong> in your Supabase SQL
          Editor to enable courses and semester mapping.
        </div>
      )}

      {lastRevisedColumnMissing && (
        <div className="emis-alert-info">
          Programme revision dates are paused until you run{' '}
          <strong>005_programme_last_revised.sql</strong> in your Supabase SQL Editor.
        </div>
      )}

      {/* Hero Card */}
      <section className="emis-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {programme.qualification && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                >
                  {programme.qualification}
                </span>
              )}
              {institution && (
                <button
                  type="button"
                  onClick={() => onOpenInstitution(institution.institution_id)}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full border py-0.5 pl-1 pr-2.5 text-xs font-semibold transition hover:underline"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span
                    className="flex h-5 w-5 items-center justify-center overflow-hidden rounded-full text-[9px] font-bold"
                    style={{
                      backgroundColor: instLogoSrc ? '#ffffff' : 'var(--accent-soft)',
                      color: 'var(--accent-soft-text)',
                    }}
                  >
                    {instLogoSrc ? (
                      <img
                        src={instLogoSrc}
                        alt=""
                        className="h-full w-full object-contain"
                        onError={() => {
                          const path = institution.logo_path
                          if (path) setBrokenImages((prev) => ({ ...prev, [path]: true }))
                        }}
                      />
                    ) : (
                      getInitials(institution.name)
                    )}
                  </span>
                  {institution.name}
                  <ArrowUpRightIcon className="h-3 w-3 text-blue-500" />
                </button>
              )}
            </div>

            <h2
              className="text-2xl font-bold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              {programme.name}
            </h2>

            <dl
              className="grid gap-x-6 gap-y-2 pt-1 text-xs sm:grid-cols-2 lg:grid-cols-5"
              style={{ color: 'var(--text-secondary)' }}
            >
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Location</dt>
                <dd
                  className="inline-flex items-center gap-1 font-medium"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <BuildingIcon className="h-3.5 w-3.5" />
                  {institution
                    ? `${institution.country}${institution.state ? `, ${institution.state}` : ''}`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Duration</dt>
                <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {programme.duration_months ? `${programme.duration_months} months` : '—'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Tuition Fee</dt>
                <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {programme.tuition_fee !== null && programme.currency_code
                    ? `${programme.currency_code} ${Number(programme.tuition_fee).toLocaleString()}`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Last Revised</dt>
                <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {revisedLabel ?? '—'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Delivery Modes</dt>
                <dd className="mt-0.5 flex flex-wrap gap-1">
                  {(programme.delivery_modes ?? []).length === 0 ? (
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      —
                    </span>
                  ) : (
                    (programme.delivery_modes ?? []).map((mode) => (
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
                    ))
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Linked Courses</span>
            <BookIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {coursesTableMissing ? '—' : linkedEntries.length}
          </p>
        </div>

        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Semesters Covered</span>
            <BookIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {coursesTableMissing ? '—' : semesterCount}
          </p>
        </div>

        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Assigned Teachers</span>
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
            <span>Accreditations</span>
            <AwardIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {accreditations.length}
          </p>
        </div>
      </section>

      {/* Courses by Semester */}
      <section className="emis-card p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Courses & Semesters ({coursesTableMissing ? 0 : linkedEntries.length})
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Courses are shared across programmes within{' '}
              {institution?.name ?? 'this institution'}. Semesters are set per programme.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {linkedEntries.length > 0 && (
              <input
                type="search"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Filter code, name, semester..."
                className="emis-input py-1.5 text-xs sm:w-56"
              />
            )}
            {canEdit && !coursesTableMissing && (
              <button
                type="button"
                onClick={openAddCourseModal}
                className="emis-btn-primary py-1.5 text-xs"
              >
                <PlusIcon className="h-4 w-4" />
                Add / Link Course
              </button>
            )}
          </div>
        </div>

        {linkedEntries.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {coursesTableMissing
              ? 'Course catalog tables are not installed yet.'
              : 'No courses linked to this programme yet.'}
          </p>
        ) : groupedBySemester.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            No courses match your search filter.
          </p>
        ) : (
          <div className="space-y-4">
            {groupedBySemester.map(([sem, entries]) => (
              <div
                key={sem}
                className="overflow-hidden rounded-2xl border"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div
                  className="flex items-center justify-between px-4 py-2.5"
                  style={{ backgroundColor: 'var(--bg-table-head)' }}
                >
                  <span
                    className="text-xs font-bold uppercase tracking-wider"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Semester {sem}
                  </span>
                  <span
                    className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                  >
                    {entries.length} {entries.length === 1 ? 'course' : 'courses'}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <tbody>
                      {entries.map((entry) => (
                        <tr
                          key={entry.course.course_id}
                          className="border-t transition"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <td className="w-32 whitespace-nowrap px-4 py-3">
                            <span
                              className="inline-block rounded-lg border px-2 py-0.5 font-mono text-xs font-semibold"
                              style={{
                                backgroundColor: 'var(--bg-input)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              {entry.course.code}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
                              {entry.course.name}
                            </p>
                            {entry.sharedWith.length > 0 && (
                              <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                Shared with: {entry.sharedWith.join(', ')}
                              </p>
                            )}
                          </td>
                          {(canEdit || canDelete) && (
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <div className="flex justify-end gap-2">
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => openEditCourseModal(entry)}
                                    className="emis-btn-secondary py-1 text-xs"
                                  >
                                    Edit
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => handleUnlinkCourse(entry)}
                                    className="emis-btn-danger"
                                  >
                                    Unlink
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
              </div>
            ))}
          </div>
        )}

        {/* Admin cleanup panel for unlinked catalog courses */}
        {canDelete && !coursesTableMissing && unlinkedCatalogCourses.length > 0 && (
          <details
            className="mt-5 rounded-2xl border p-4"
            style={{
              backgroundColor: 'var(--bg-input)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <summary
              className="cursor-pointer text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Unlinked courses in {institution?.name ?? 'this institution'}&apos;s catalog (
              {unlinkedCatalogCourses.length})
            </summary>
            <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              These courses are not currently linked to any programme. You can link them above or
              permanently delete unused entries here.
            </p>
            <ul className="mt-3 space-y-2">
              {unlinkedCatalogCourses.map((course) => (
                <li
                  key={course.course_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div>
                    <span
                      className="mr-2 font-mono font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {course.code}
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>{course.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCatalogCourse(course)}
                    className="emis-btn-danger"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {/* Teachers & Accreditations */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="emis-card p-5">
          <h3 className="mb-3 text-base font-bold" style={{ color: 'var(--text-primary)' }}>
            Assigned Teachers ({teachers.length})
          </h3>
          {teachers.length === 0 ? (
            <p className="py-4 text-sm" style={{ color: 'var(--text-muted)' }}>
              No teachers assigned to this programme yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {teachers.map((t) => {
                const person = unwrapOne(t.persons)
                const name = person?.full_name ?? 'Unnamed Teacher'
                const src = getImageSrc(person?.photo_path)
                return (
                  <li
                    key={t.teacher_id}
                    className="flex items-center gap-3 rounded-2xl border p-3"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold"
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
                            if (path) setBrokenImages((prev) => ({ ...prev, [path]: true }))
                          }}
                        />
                      ) : (
                        getInitials(name)
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className="truncate text-sm font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {name}
                      </p>
                      <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {person?.highest_qualification ?? person?.email ?? 'Faculty member'}
                      </p>
                    </div>
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                    >
                      {EMPLOYMENT_TYPE_LABELS[t.employment_type]}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="emis-card p-5">
          <h3 className="mb-3 text-base font-bold" style={{ color: 'var(--text-primary)' }}>
            Accreditations ({accreditations.length})
          </h3>
          {accreditations.length === 0 ? (
            <p className="py-4 text-sm" style={{ color: 'var(--text-muted)' }}>
              No accreditations recorded for this programme or institution.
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
                    {acc.programme_id === programme.programme_id
                      ? 'Specific to this programme'
                      : 'Institution-wide'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Edit Programme Modal */}
      {editProgOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop)' }}
          onClick={() => setEditProgOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-prog-detail-title"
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
                id="edit-prog-detail-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Edit Programme
              </h3>
              <button
                type="button"
                onClick={() => setEditProgOpen(false)}
                aria-label="Close modal"
                className="emis-btn-secondary h-8 w-8 p-0"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProgramme} className="space-y-4 p-6">
              {error && <div className="emis-alert-error">{error}</div>}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Programme Name *
                  </label>
                  <input
                    required
                    value={progForm.name}
                    onChange={(e) => setProgForm((prev) => ({ ...prev, name: e.target.value }))}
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
                    value={progForm.qualification}
                    onChange={(e) =>
                      setProgForm((prev) => ({ ...prev, qualification: e.target.value }))
                    }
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
                      const selected = progForm.delivery_modes.includes(mode)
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
                    value={progForm.duration_months}
                    onChange={(e) =>
                      setProgForm((prev) => ({ ...prev, duration_months: e.target.value }))
                    }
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
                    value={progForm.currency_code}
                    onChange={(e) =>
                      setProgForm((prev) => ({
                        ...prev,
                        currency_code: e.target.value.toUpperCase(),
                      }))
                    }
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
                    value={progForm.tuition_fee}
                    onChange={(e) =>
                      setProgForm((prev) => ({ ...prev, tuition_fee: e.target.value }))
                    }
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
                    value={progForm.last_revised_on}
                    onChange={(e) =>
                      setProgForm((prev) => ({ ...prev, last_revised_on: e.target.value }))
                    }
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
                <button
                  type="button"
                  onClick={() => setEditProgOpen(false)}
                  className="emis-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingProg} className="emis-btn-primary">
                  {savingProg ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Link Course Modal */}
      {addCourseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop)' }}
          onClick={() => setAddCourseOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-course-modal-title"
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
                id="add-course-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Add / Link Course
              </h3>
              <button
                type="button"
                onClick={() => setAddCourseOpen(false)}
                aria-label="Close modal"
                className="emis-btn-secondary h-8 w-8 p-0"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddCourse} className="space-y-4 p-6">
              {error && <div className="emis-alert-error">{error}</div>}

              {/* Mode toggle */}
              <div
                className="grid grid-cols-2 gap-1 rounded-xl p-1"
                style={{ backgroundColor: 'var(--bg-input)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setAddMode('existing')
                  }}
                  className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition"
                  style={{
                    backgroundColor: addMode === 'existing' ? 'var(--bg-card)' : 'transparent',
                    color:
                      addMode === 'existing' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  Link Existing ({availableToLink.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setAddMode('create')
                  }}
                  className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition"
                  style={{
                    backgroundColor: addMode === 'create' ? 'var(--bg-card)' : 'transparent',
                    color: addMode === 'create' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  Create New Course
                </button>
              </div>

              {addMode === 'existing' ? (
                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Course from {institution?.name ?? 'Institution'} Catalog *
                  </label>
                  {availableToLink.length === 0 ? (
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      All courses in this institution&apos;s catalog are already linked to this
                      programme. Switch to <strong>Create New Course</strong> above.
                    </p>
                  ) : (
                    <select
                      required
                      value={selectedExistingCourseId}
                      onChange={(e) => setSelectedExistingCourseId(e.target.value)}
                      className="emis-input"
                    >
                      {availableToLink.map((c) => (
                        <option key={c.course_id} value={c.course_id}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label
                      className="mb-1.5 block text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Course Code *
                    </label>
                    <input
                      required
                      value={newCourseCode}
                      onChange={(e) => setNewCourseCode(e.target.value)}
                      placeholder="e.g. THEO 101"
                      className="emis-input"
                    />
                  </div>
                  <div>
                    <label
                      className="mb-1.5 block text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Course Name *
                    </label>
                    <input
                      required
                      value={newCourseName}
                      onChange={(e) => setNewCourseName(e.target.value)}
                      placeholder="e.g. Introduction to Systematic Theology"
                      className="emis-input"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Semester (1–20) *
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={20}
                  step={1}
                  value={addSemester}
                  onChange={(e) => setAddSemester(e.target.value)}
                  className="emis-input w-36"
                />
                <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Applies only to {programme.name}; other programmes sharing this course can place
                  it in a different semester.
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAddCourseOpen(false)}
                  className="emis-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    savingAddCourse || (addMode === 'existing' && availableToLink.length === 0)
                  }
                  className="emis-btn-primary"
                >
                  {savingAddCourse
                    ? 'Saving...'
                    : addMode === 'existing'
                      ? 'Link Course'
                      : 'Create & Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Linked Course & Semester Modal */}
      {editingEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop)' }}
          onClick={() => setEditingEntry(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-course-modal-title"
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
                id="edit-course-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Edit Course & Semester
              </h3>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                aria-label="Close modal"
                className="emis-btn-secondary h-8 w-8 p-0"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCourseEdit} className="space-y-4 p-6">
              {error && <div className="emis-alert-error">{error}</div>}

              {editingEntry.sharedWith.length > 0 && (
                <div className="emis-alert-info">
                  This course is shared with <strong>{editingEntry.sharedWith.join(', ')}</strong>.
                  Editing the code or name updates it across all linked programmes; editing the
                  semester only affects <strong>{programme.name}</strong>.
                </div>
              )}

              <div>
                <label
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Course Code *
                </label>
                <input
                  required
                  value={editCourseCode}
                  onChange={(e) => setEditCourseCode(e.target.value)}
                  className="emis-input"
                />
              </div>

              <div>
                <label
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Course Name *
                </label>
                <input
                  required
                  value={editCourseName}
                  onChange={(e) => setEditCourseName(e.target.value)}
                  className="emis-input"
                />
              </div>

              <div>
                <label
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Semester in {programme.name} (1–20) *
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={20}
                  step={1}
                  value={editSemester}
                  onChange={(e) => setEditSemester(e.target.value)}
                  className="emis-input w-36"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  className="emis-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingEditCourse} className="emis-btn-primary">
                  {savingEditCourse ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}