import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  DELIVERY_MODE_LABELS,
  DELIVERY_MODE_OPTIONS,
  EMPLOYMENT_TYPE_LABELS,
  LEADER_ROLE_LABELS,
  createSignedLogoMap,
  getGoverningBodies,
  getInitials,
  isMissingLogoColumnError,
  unwrapOne,
  type DeliveryMode,
  type EmploymentType,
  type Institution,
  type InstitutionAnnualStat,
  type LeaderRole,
  type PersonRow,
} from '../lib/types'
import {
  ArrowUpRightIcon,
  AwardIcon,
  BookIcon,
  BuildingIcon,
  DownloadIcon,
  GraduationCapIcon,
  PrinterIcon,
  ShieldUserIcon,
  UsersIcon,
} from '../components/Icons'
import {
  DonutStatCard,
  HorizontalCoverageChart,
  PairedBarChart,
  YearlyTrendChart,
  type CoverageItem,
  type DonutSegment,
  type PairedBarItem,
  type TrendPoint,
} from '../components/ReportsCharts'
import {
  RowLimitSelect,
  TruncatedTableFooter,
} from '../components/TruncatedTableControls'
import {
  useIsPrinting,
  useTableTruncation,
} from '../lib/useTruncatedTable'
import {
  exportReportPdf,
  type ReportPdfKpi,
} from '../lib/exportReportPdf'

type ProgrammeReportRow = {
  programme_id: string
  institution_id: string
  name: string
  qualification: string | null
  duration_months: number | null
  tuition_fee: number | null
  currency_code: string | null
  last_revised_on?: string | null
  delivery_modes?: DeliveryMode[] | null
}

type LeaderReportRow = {
  leader_id: string
  institution_id: string
  role: LeaderRole
  persons: PersonRow | PersonRow[] | null
}

type TeacherReportRow = {
  teacher_id: string
  institution_id: string
  employment_type: EmploymentType
  persons: PersonRow | PersonRow[] | null
}

type AccreditationReportRow = {
  accreditation_id: string
  institution_id: string
  programme_id: string | null
  body_name: string
  level: string | null
}

type SustainabilityReportRow = {
  institution_id: string
  name: string
}

type ProgrammeCourseLink = {
  programme_id: string
  course_id: string
}

type CourseSummary = {
  course_id: string
  institution_id: string
}

type SortKey =
  | 'name'
  | 'country'
  | 'programmes'
  | 'leaders'
  | 'teachers'
  | 'accreditations'
  | 'sustainability'
  | 'students'
  | 'graduates'

type SectionKey =
  | 'kpis'
  | 'enrollment'
  | 'comparison'
  | 'programmes'
  | 'people'
  | 'accreditations'
  | 'sustainability'

const SECTION_LABELS: Array<{ key: SectionKey; label: string }> = [
  { key: 'kpis', label: 'Summary KPIs' },
  { key: 'enrollment', label: 'Enrollment & Graduates' },
  { key: 'comparison', label: 'Institution Comparison' },
  { key: 'programmes', label: 'Programmes & Delivery' },
  { key: 'people', label: 'Leaders & Faculty' },
  { key: 'accreditations', label: 'Accreditations' },
  { key: 'sustainability', label: 'Sustainability' },
]

function isMissingRelationError(message: string | undefined): boolean {
  if (!message) return false
  const lower = message.toLowerCase()
  return lower.includes('does not exist') || lower.includes('could not find the table')
}

function pct(part: number, total: number): string {
  if (total <= 0) return '—'
  return `${((part / total) * 100).toFixed(1)}%`
}

function yoyDelta(current: number, previous: number | null): string | null {
  if (previous === null || previous <= 0) return null
  const diff = ((current - previous) / previous) * 100
  const sign = diff > 0 ? '+' : ''
  return `${sign}${diff.toFixed(1)}%`
}

function formatYearRange(years: number[]): string {
  if (years.length === 0) return ''
  const min = Math.min(...years)
  const max = Math.max(...years)
  return min === max ? String(max) : `${min}–${max}`
}

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

function triggerCsvDownload(
  filename: string,
  rows: Array<Array<string | number | null | undefined>>
) {
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const parts = iso.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso
  const d = new Date(parts[0], parts[1] - 1, parts[2])
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

function PdfFileIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="12" y1="18" x2="12" y2="12" />
      <polyline points="9 15 12 18 15 15" />
    </svg>
  )
}

type ReportPayload = {
  institutions: Institution[]
  programmes: ProgrammeReportRow[]
  leaders: LeaderReportRow[]
  teachers: TeacherReportRow[]
  accreditations: AccreditationReportRow[]
  sustainability: SustainabilityReportRow[]
  programmeCourses: ProgrammeCourseLink[]
  courses: CourseSummary[]
  annualStats: InstitutionAnnualStat[]
  logoUrls: Record<string, string>
  errorMessage: string | null
  warnings: string[]
}

async function fetchReportData(): Promise<ReportPayload> {
  let logoColumnMissing = false
  let institutions: Institution[]
  let instError: string | null

  const instWithLogo = await supabase
    .from('institutions')
    .select(
      'institution_id, name, country, state, governing_body, governing_bodies, official_phone, email, po_box, logo_path'
    )
    .order('name', { ascending: true })

  if (instWithLogo.error && isMissingLogoColumnError(instWithLogo.error.message)) {
    logoColumnMissing = true
    const fallback = await supabase
      .from('institutions')
      .select(
        'institution_id, name, country, state, governing_body, governing_bodies, official_phone, email, po_box'
      )
      .order('name', { ascending: true })
    institutions = (fallback.data as Institution[]) ?? []
    instError = fallback.error?.message ?? null
  } else {
    institutions = (instWithLogo.data as Institution[]) ?? []
    instError = instWithLogo.error?.message ?? null
  }

  const [progRes, leaderRes, teacherRes, accRes, sustRes, pcRes, courseRes, statsRes] =
    await Promise.all([
      supabase
        .from('programmes')
        .select(
          'programme_id, institution_id, name, qualification, duration_months, tuition_fee, currency_code, last_revised_on, delivery_modes'
        )
        .order('name', { ascending: true }),
      supabase
        .from('institution_leaders')
        .select(
          'leader_id, institution_id, role, persons(person_id, full_name, highest_qualification, email, phone)'
        )
        .order('role', { ascending: true }),
      supabase
        .from('teachers')
        .select(
          'teacher_id, institution_id, employment_type, persons(person_id, full_name, highest_qualification, email, phone)'
        )
        .order('employment_type', { ascending: true }),
      supabase
        .from('accreditations')
        .select('accreditation_id, institution_id, programme_id, body_name, level')
        .order('body_name', { ascending: true }),
      supabase
        .from('sustainability_programs')
        .select('institution_id, name')
        .order('name', { ascending: true }),
      supabase.from('programme_courses').select('programme_id, course_id'),
      supabase.from('courses').select('course_id, institution_id'),
      supabase
        .from('institution_annual_stats')
        .select(
          'stat_id, institution_id, academic_year, male_students, female_students, total_students, male_graduates, female_graduates, total_graduates'
        )
        .order('academic_year', { ascending: false }),
    ])

  const warnings: string[] = []
  if (sustRes.error) {
    warnings.push(`Sustainability programs unavailable: ${sustRes.error.message}`)
  }
  if (pcRes.error && !isMissingRelationError(pcRes.error.message)) {
    warnings.push(`Programme course links unavailable: ${pcRes.error.message}`)
  }
  if (courseRes.error && !isMissingRelationError(courseRes.error.message)) {
    warnings.push(`Courses unavailable: ${courseRes.error.message}`)
  }
  if (statsRes.error && !isMissingRelationError(statsRes.error.message)) {
    warnings.push(`Annual stats unavailable: ${statsRes.error.message}`)
  }

  const logoUrls = logoColumnMissing
    ? {}
    : await createSignedLogoMap(institutions.map((i) => i.logo_path))

  return {
    institutions,
    programmes: (progRes.data as ProgrammeReportRow[]) ?? [],
    leaders: (leaderRes.data as LeaderReportRow[]) ?? [],
    teachers: (teacherRes.data as TeacherReportRow[]) ?? [],
    accreditations: (accRes.data as AccreditationReportRow[]) ?? [],
    sustainability: sustRes.error ? [] : ((sustRes.data as SustainabilityReportRow[]) ?? []),
    programmeCourses: pcRes.error ? [] : ((pcRes.data as ProgrammeCourseLink[]) ?? []),
    courses: courseRes.error ? [] : ((courseRes.data as CourseSummary[]) ?? []),
    annualStats: statsRes.error ? [] : ((statsRes.data as InstitutionAnnualStat[]) ?? []),
    logoUrls,
    warnings,
    errorMessage:
      instError ??
      progRes.error?.message ??
      leaderRes.error?.message ??
      teacherRes.error?.message ??
      accRes.error?.message ??
      null,
  }
}

export default function ReportsPage({
  onOpenInstitution,
  onOpenProgramme,
}: {
  onOpenInstitution: (institutionId: string) => void
  onOpenProgramme: (programmeId: string) => void
}) {
  const isPrinting = useIsPrinting()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [generatedAt, setGeneratedAt] = useState(() => new Date().toLocaleString())

  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [programmes, setProgrammes] = useState<ProgrammeReportRow[]>([])
  const [leaders, setLeaders] = useState<LeaderReportRow[]>([])
  const [teachers, setTeachers] = useState<TeacherReportRow[]>([])
  const [accreditations, setAccreditations] = useState<AccreditationReportRow[]>([])
  const [sustainability, setSustainability] = useState<SustainabilityReportRow[]>([])
  const [programmeCourses, setProgrammeCourses] = useState<ProgrammeCourseLink[]>([])
  const [courses, setCourses] = useState<CourseSummary[]>([])
  const [annualStats, setAnnualStats] = useState<InstitutionAnnualStat[]>([])
  const [logoUrls, setLogoUrls] = useState<Record<string, string>>({})
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({})

  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>('all')
  const [countryFilter, setCountryFilter] = useState<string>('all')
  const [yearFilter, setYearFilter] = useState<string>('latest')
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [sections, setSections] = useState<Record<SectionKey, boolean>>({
    kpis: true,
    enrollment: true,
    comparison: true,
    programmes: true,
    people: true,
    accreditations: true,
    sustainability: true,
  })

  useEffect(() => {
    let active = true
    fetchReportData().then((res) => {
      if (!active) return
      if (res.errorMessage) {
        setError(res.errorMessage)
        setLoading(false)
        return
      }
      setInstitutions(res.institutions)
      setProgrammes(res.programmes)
      setLeaders(res.leaders)
      setTeachers(res.teachers)
      setAccreditations(res.accreditations)
      setSustainability(res.sustainability)
      setProgrammeCourses(res.programmeCourses)
      setCourses(res.courses)
      setAnnualStats(res.annualStats)
      setLogoUrls(res.logoUrls)
      setWarnings(res.warnings)
      setGeneratedAt(new Date().toLocaleString())
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  const countries = useMemo(
    () => Array.from(new Set(institutions.map((i) => i.country))).sort((a, b) => a.localeCompare(b)),
    [institutions]
  )

  const years = useMemo(
    () => Array.from(new Set(annualStats.map((s) => s.academic_year))).sort((a, b) => b - a),
    [annualStats]
  )

  const institutionMap = useMemo(() => {
    const map: Record<string, Institution> = {}
    for (const inst of institutions) map[inst.institution_id] = inst
    return map
  }, [institutions])

  const programmeNameMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const prog of programmes) map[prog.programme_id] = prog.name
    return map
  }, [programmes])

  const courseCountsByProgramme = useMemo(() => {
    const map: Record<string, number> = {}
    for (const link of programmeCourses) {
      map[link.programme_id] = (map[link.programme_id] ?? 0) + 1
    }
    return map
  }, [programmeCourses])

  const scopedInstitutions = useMemo(() => {
    if (selectedInstitutionId !== 'all') {
      const single = institutionMap[selectedInstitutionId]
      return single ? [single] : []
    }
    if (countryFilter === 'all') return institutions
    return institutions.filter((i) => i.country === countryFilter)
  }, [institutions, institutionMap, selectedInstitutionId, countryFilter])

  const scopedInstitutionIds = useMemo(
    () => new Set(scopedInstitutions.map((i) => i.institution_id)),
    [scopedInstitutions]
  )

  const scopedProgrammes = useMemo(
    () => programmes.filter((p) => scopedInstitutionIds.has(p.institution_id)),
    [programmes, scopedInstitutionIds]
  )
  const scopedLeaders = useMemo(
    () => leaders.filter((l) => scopedInstitutionIds.has(l.institution_id)),
    [leaders, scopedInstitutionIds]
  )
  const scopedTeachers = useMemo(
    () => teachers.filter((t) => scopedInstitutionIds.has(t.institution_id)),
    [teachers, scopedInstitutionIds]
  )
  const scopedAccreditations = useMemo(
    () => accreditations.filter((a) => scopedInstitutionIds.has(a.institution_id)),
    [accreditations, scopedInstitutionIds]
  )
  const scopedSustainability = useMemo(
    () => sustainability.filter((s) => scopedInstitutionIds.has(s.institution_id)),
    [sustainability, scopedInstitutionIds]
  )
  const scopedCourses = useMemo(
    () => courses.filter((c) => scopedInstitutionIds.has(c.institution_id)),
    [courses, scopedInstitutionIds]
  )
  const scopedStats = useMemo(
    () => annualStats.filter((s) => scopedInstitutionIds.has(s.institution_id)),
    [annualStats, scopedInstitutionIds]
  )

  const deliveryBreakdown = useMemo(() => {
    const counts: Record<DeliveryMode, number> = {
      onsite: 0,
      online: 0,
      distance: 0,
      hybrid: 0,
    }
    let unspecified = 0
    for (const p of scopedProgrammes) {
      const modes = p.delivery_modes ?? []
      if (modes.length === 0) {
        unspecified += 1
      } else {
        for (const m of modes) {
          if (m in counts) counts[m] += 1
        }
      }
    }
    return { counts, unspecified }
  }, [scopedProgrammes])

  const facultyBreakdown = useMemo(() => {
    const counts: Record<EmploymentType, number> = {
      full_time: 0,
      adjunct: 0,
      missionary: 0,
    }
    for (const t of scopedTeachers) {
      counts[t.employment_type] = (counts[t.employment_type] ?? 0) + 1
    }
    return counts
  }, [scopedTeachers])

  const accreditationSplit = useMemo(() => {
    let institutionWide = 0
    let programmeLevel = 0
    for (const a of scopedAccreditations) {
      if (a.programme_id) programmeLevel += 1
      else institutionWide += 1
    }
    return { institutionWide, programmeLevel }
  }, [scopedAccreditations])

  const statForInstitution = useMemo(() => {
    const map: Record<string, InstitutionAnnualStat | null> = {}
    for (const inst of scopedInstitutions) {
      const instStats = scopedStats.filter((s) => s.institution_id === inst.institution_id)
      if (instStats.length === 0) {
        map[inst.institution_id] = null
        continue
      }
      if (yearFilter === 'latest') {
        map[inst.institution_id] = instStats[0]
      } else {
        const y = Number(yearFilter)
        map[inst.institution_id] = instStats.find((s) => s.academic_year === y) ?? null
      }
    }
    return map
  }, [scopedInstitutions, scopedStats, yearFilter])

  const headlineEnrollment = useMemo(() => {
    let maleStudents = 0
    let femaleStudents = 0
    let totalStudents = 0
    let maleGraduates = 0
    let femaleGraduates = 0
    let totalGraduates = 0
    let reportingCount = 0
    const statYears: number[] = []

    for (const inst of scopedInstitutions) {
      const stat = statForInstitution[inst.institution_id]
      if (!stat) continue
      reportingCount += 1
      statYears.push(stat.academic_year)
      maleStudents += stat.male_students
      femaleStudents += stat.female_students
      totalStudents += stat.total_students
      maleGraduates += stat.male_graduates
      femaleGraduates += stat.female_graduates
      totalGraduates += stat.total_graduates
    }

    const cumulativeGraduates = scopedStats.reduce((sum, s) => sum + s.total_graduates, 0)

    return {
      maleStudents,
      femaleStudents,
      totalStudents,
      maleGraduates,
      femaleGraduates,
      totalGraduates,
      cumulativeGraduates,
      reportingCount,
      statYears,
    }
  }, [scopedInstitutions, statForInstitution, scopedStats])

  const yearlyTrend = useMemo(() => {
    const byYear: Record<
      number,
      {
        year: number
        institutions: number
        maleStudents: number
        femaleStudents: number
        totalStudents: number
        maleGraduates: number
        femaleGraduates: number
        totalGraduates: number
      }
    > = {}

    for (const s of scopedStats) {
      if (!byYear[s.academic_year]) {
        byYear[s.academic_year] = {
          year: s.academic_year,
          institutions: 0,
          maleStudents: 0,
          femaleStudents: 0,
          totalStudents: 0,
          maleGraduates: 0,
          femaleGraduates: 0,
          totalGraduates: 0,
        }
      }
      const bucket = byYear[s.academic_year]
      bucket.institutions += 1
      bucket.maleStudents += s.male_students
      bucket.femaleStudents += s.female_students
      bucket.totalStudents += s.total_students
      bucket.maleGraduates += s.male_graduates
      bucket.femaleGraduates += s.female_graduates
      bucket.totalGraduates += s.total_graduates
    }

    const asc = Object.values(byYear).sort((a, b) => a.year - b.year)
    const withYoy = asc.map((row, idx) => {
      const prev = idx > 0 ? asc[idx - 1] : null
      return {
        ...row,
        prevYear: prev?.year ?? null,
        studentsYoy: yoyDelta(row.totalStudents, prev?.totalStudents ?? null),
        graduatesYoy: yoyDelta(row.totalGraduates, prev?.totalGraduates ?? null),
      }
    })
    return withYoy.reverse()
  }, [scopedStats])

  const comparisonRows = useMemo(() => {
    const rows = scopedInstitutions.map((inst) => {
      const instProgs = programmes.filter((p) => p.institution_id === inst.institution_id)
      const instLeaders = leaders.filter((l) => l.institution_id === inst.institution_id)
      const instTeachers = teachers.filter((t) => t.institution_id === inst.institution_id)
      const instAccs = accreditations.filter((a) => a.institution_id === inst.institution_id)
      const instSust = sustainability.filter((s) => s.institution_id === inst.institution_id)
      const instStat = statForInstitution[inst.institution_id] ?? null

      const ft = instTeachers.filter((t) => t.employment_type === 'full_time').length
      const adj = instTeachers.filter((t) => t.employment_type === 'adjunct').length
      const miss = instTeachers.filter((t) => t.employment_type === 'missionary').length
      const modeSet = new Set<DeliveryMode>()
      for (const p of instProgs) {
        for (const m of p.delivery_modes ?? []) modeSet.add(m)
      }

      return {
        inst,
        governingBodies: getGoverningBodies(inst),
        programmes: instProgs.length,
        modes: Array.from(modeSet),
        leaders: instLeaders.length,
        teachers: instTeachers.length,
        ft,
        adj,
        miss,
        accreditations: instAccs.length,
        sustainability: instSust.length,
        stat: instStat,
        students: instStat ? instStat.total_students : null,
        graduates: instStat ? instStat.total_graduates : null,
      }
    })

    const dir = sortDir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => {
      if (sortKey === 'name') return a.inst.name.localeCompare(b.inst.name) * dir
      if (sortKey === 'country') return a.inst.country.localeCompare(b.inst.country) * dir
      const av = a[sortKey]
      const bv = b[sortKey]
      if (av === null && bv === null) return a.inst.name.localeCompare(b.inst.name)
      if (av === null) return 1
      if (bv === null) return -1
      return (av - bv) * dir
    })
  }, [
    scopedInstitutions,
    programmes,
    leaders,
    teachers,
    accreditations,
    sustainability,
    statForInstitution,
    sortKey,
    sortDir,
  ])

  const institutionsWithSustainability = useMemo(
    () => new Set(scopedSustainability.map((s) => s.institution_id)).size,
    [scopedSustainability]
  )

  const maxTrendTotal = useMemo(
    () => Math.max(1, ...yearlyTrend.map((y) => Math.max(y.totalStudents, y.totalGraduates))),
    [yearlyTrend]
  )

  // Chart data derived directly from your existing datasets & CSS palette
  const chartData = useMemo(() => {
    const pairedBars: PairedBarItem[] = comparisonRows.map((r) => ({
      id: r.inst.institution_id,
      fullName: r.inst.name,
      subtitle: r.stat ? `${r.inst.country} · ${r.stat.academic_year}` : `${r.inst.country} · No stats`,
      primary: r.stat?.total_students ?? 0,
      secondary: r.stat?.total_graduates ?? 0,
    }))

    const trendPoints: TrendPoint[] = yearlyTrend.map((row) => ({
      year: row.year,
      enrolled: row.totalStudents,
      graduates: row.totalGraduates,
      schools: row.institutions,
    }))

    const totalInst = scopedInstitutions.length
    const coverageItems: CoverageItem[] = [
      {
        label: 'Annual Student Stats',
        count: comparisonRows.filter((r) => r.stat !== null).length,
        total: totalInst,
      },
      {
        label: 'Leadership Recorded',
        count: comparisonRows.filter((r) => r.leaders > 0).length,
        total: totalInst,
      },
      {
        label: 'Governing Bodies',
        count: comparisonRows.filter((r) => r.governingBodies.length > 0).length,
        total: totalInst,
      },
      {
        label: 'Accreditations',
        count: comparisonRows.filter((r) => r.accreditations > 0).length,
        total: totalInst,
      },
      {
        label: 'Faculty Assigned',
        count: comparisonRows.filter((r) => r.teachers > 0).length,
        total: totalInst,
      },
      {
        label: 'Sustainability Programs',
        count: institutionsWithSustainability,
        total: totalInst,
      },
    ]

    const modeColors = ['var(--accent)', '#0d9488', '#6366f1', '#1e3a8a']
    const deliverySegments: DonutSegment[] = [
      ...DELIVERY_MODE_OPTIONS.map((mode, idx) => ({
        label: DELIVERY_MODE_LABELS[mode],
        value: deliveryBreakdown.counts[mode],
        color: modeColors[idx % modeColors.length],
      })),
      ...(deliveryBreakdown.unspecified > 0
        ? [{ label: 'Unspecified', value: deliveryBreakdown.unspecified, color: '#64748b' }]
        : []),
    ]

    const facultySegments: DonutSegment[] = [
      { label: EMPLOYMENT_TYPE_LABELS.full_time, value: facultyBreakdown.full_time, color: 'var(--accent)' },
      { label: EMPLOYMENT_TYPE_LABELS.adjunct, value: facultyBreakdown.adjunct, color: '#0d9488' },
      { label: EMPLOYMENT_TYPE_LABELS.missionary, value: facultyBreakdown.missionary, color: '#6366f1' },
    ]

    const enrolledGenderSegments: DonutSegment[] = [
      { label: 'Male', value: headlineEnrollment.maleStudents, color: 'var(--accent)' },
      { label: 'Female', value: headlineEnrollment.femaleStudents, color: '#0d9488' },
    ]

    const gradGenderSegments: DonutSegment[] = [
      { label: 'Male', value: headlineEnrollment.maleGraduates, color: 'var(--accent)' },
      { label: 'Female', value: headlineEnrollment.femaleGraduates, color: '#0d9488' },
    ]

    const roleCounts = new Map<LeaderRole, number>()
    for (const l of scopedLeaders) {
      roleCounts.set(l.role, (roleCounts.get(l.role) ?? 0) + 1)
    }
    const leaderRoleItems: CoverageItem[] = Array.from(roleCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([role, count]) => ({
        label: LEADER_ROLE_LABELS[role] ?? role,
        count,
        total: scopedLeaders.length,
      }))

    return {
      pairedBars,
      trendPoints,
      coverageItems,
      deliverySegments,
      facultySegments,
      enrolledGenderSegments,
      gradGenderSegments,
      leaderRoleItems,
    }
  }, [
    comparisonRows,
    yearlyTrend,
    scopedInstitutions.length,
    institutionsWithSustainability,
    deliveryBreakdown,
    facultyBreakdown,
    headlineEnrollment,
    scopedLeaders,
  ])

  // Truncation hooks (all auto-expand during Print / Ctrl+P)
  const trendTrunc = useTableTruncation(yearlyTrend, 5, isPrinting)
  const comparisonTrunc = useTableTruncation(comparisonRows, 5, isPrinting)
  const programmesTrunc = useTableTruncation(scopedProgrammes, 5, isPrinting)
  const leadersTrunc = useTableTruncation(scopedLeaders, 5, isPrinting)
  const teachersTrunc = useTableTruncation(scopedTeachers, 5, isPrinting)
  const accreditationsTrunc = useTableTruncation(scopedAccreditations, 5, isPrinting)
  const sustainabilityTrunc = useTableTruncation(scopedSustainability, 5, isPrinting)

  const selectedInstitution =
    selectedInstitutionId !== 'all' ? (institutionMap[selectedInstitutionId] ?? null) : null

  const latestYearRange = formatYearRange(headlineEnrollment.statYears)
  const activeYearLabel =
    yearFilter === 'latest'
      ? latestYearRange
        ? `Latest per School (${latestYearRange})`
        : 'Latest Available'
      : yearFilter

  function toggleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(nextKey)
      setSortDir(nextKey === 'name' || nextKey === 'country' ? 'asc' : 'desc')
    }
  }

  function sortIndicator(key: SortKey): string {
    if (sortKey !== key) return ''
    return sortDir === 'asc' ? ' ▲' : ' ▼'
  }

  function toggleSection(key: SectionKey) {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  function handleExportCsv() {
    const stamp = new Date().toISOString().slice(0, 10)
    if (selectedInstitution) {
      const rows: Array<Array<string | number | null | undefined>> = [
        ['AWTEA Institution Report', selectedInstitution.name],
        ['Country', selectedInstitution.country, 'State/Province', selectedInstitution.state ?? ''],
        ['Governing Bodies', getGoverningBodies(selectedInstitution).join('; ')],
        ['Email', selectedInstitution.email ?? '', 'Phone', selectedInstitution.official_phone ?? ''],
        [],
        [
          'Enrollment & Graduates',
          'Academic Year',
          'Male Students',
          'Female Students',
          'Total Students',
          'Male Graduates',
          'Female Graduates',
          'Total Graduates',
        ],
      ]
      for (const s of scopedStats) {
        rows.push([
          '',
          s.academic_year,
          s.male_students,
          s.female_students,
          s.total_students,
          s.male_graduates,
          s.female_graduates,
          s.total_graduates,
        ])
      }
      rows.push(
        [],
        [
          'Programmes',
          'Qualification',
          'Delivery Modes',
          'Courses',
          'Duration (months)',
          'Currency',
          'Tuition Fee',
          'Last Revised',
        ]
      )
      for (const p of scopedProgrammes) {
        rows.push([
          p.name,
          p.qualification ?? '',
          (p.delivery_modes ?? []).map((m) => DELIVERY_MODE_LABELS[m] ?? m).join('; '),
          courseCountsByProgramme[p.programme_id] ?? 0,
          p.duration_months ?? '',
          p.currency_code ?? '',
          p.tuition_fee ?? '',
          p.last_revised_on ?? '',
        ])
      }
      rows.push([], ['Leaders', 'Role', 'Qualification', 'Email', 'Phone'])
      for (const l of scopedLeaders) {
        const person = unwrapOne(l.persons)
        rows.push([
          person?.full_name ?? '',
          LEADER_ROLE_LABELS[l.role] ?? l.role,
          person?.highest_qualification ?? '',
          person?.email ?? '',
          person?.phone ?? '',
        ])
      }
      rows.push([], ['Faculty', 'Employment Type', 'Qualification', 'Email', 'Phone'])
      for (const t of scopedTeachers) {
        const person = unwrapOne(t.persons)
        rows.push([
          person?.full_name ?? '',
          EMPLOYMENT_TYPE_LABELS[t.employment_type] ?? t.employment_type,
          person?.highest_qualification ?? '',
          person?.email ?? '',
          person?.phone ?? '',
        ])
      }
      rows.push([], ['Accreditations', 'Level', 'Scope / Programme'])
      for (const a of scopedAccreditations) {
        rows.push([
          a.body_name,
          a.level ?? '',
          a.programme_id
            ? (programmeNameMap[a.programme_id] ?? 'Linked Programme')
            : 'Institution-Wide',
        ])
      }
      rows.push([], ['Sustainability Programs'])
      for (const s of scopedSustainability) {
        rows.push([s.name])
      }
      const slug = selectedInstitution.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 40)
      triggerCsvDownload(`awtea-report-${slug}-${stamp}.csv`, rows)
      return
    }

    const header = [
      'Institution',
      'Country',
      'State/Province',
      'Governing Bodies',
      'Programmes',
      'Delivery Modes',
      'Leaders',
      'Teachers Total',
      'Full-Time',
      'Adjunct',
      'Missionary',
      'Accreditations',
      'Sustainability Programs',
      'Stats Year',
      'Male Students',
      'Female Students',
      'Total Students',
      'Male Graduates',
      'Female Graduates',
      'Total Graduates',
    ]
    const body = comparisonRows.map((r) => [
      r.inst.name,
      r.inst.country,
      r.inst.state ?? '',
      r.governingBodies.join('; '),
      r.programmes,
      r.modes.map((m) => DELIVERY_MODE_LABELS[m] ?? m).join('; '),
      r.leaders,
      r.teachers,
      r.ft,
      r.adj,
      r.miss,
      r.accreditations,
      r.sustainability,
      r.stat?.academic_year ?? '',
      r.stat?.male_students ?? '',
      r.stat?.female_students ?? '',
      r.stat?.total_students ?? '',
      r.stat?.male_graduates ?? '',
      r.stat?.female_graduates ?? '',
      r.stat?.total_graduates ?? '',
    ])
    triggerCsvDownload(`awtea-network-report-${yearFilter}-${stamp}.csv`, [header, ...body])
  }

  function handleDownloadPdf() {
    const stamp = new Date().toISOString().slice(0, 10)
    const pdfKpis: ReportPdfKpi[] = [
      {
        label: 'Institutions',
        value: String(scopedInstitutions.length),
        sublabel: `${new Set(scopedInstitutions.map((i) => i.country)).size} countries`,
      },
      {
        label: 'Programmes',
        value: String(scopedProgrammes.length),
        sublabel: `${scopedCourses.length} total courses`,
      },
      {
        label: 'Leaders',
        value: String(scopedLeaders.length),
        sublabel: `${scopedTeachers.length} faculty`,
      },
      {
        label: 'Accreditations',
        value: String(scopedAccreditations.length),
        sublabel: `${accreditationSplit.institutionWide} inst · ${accreditationSplit.programmeLevel} prog`,
      },
      {
        label: yearFilter === 'latest' ? 'Latest Enrollment' : `Students (${yearFilter})`,
        value:
          headlineEnrollment.reportingCount > 0
            ? headlineEnrollment.totalStudents.toLocaleString()
            : '—',
        sublabel:
          headlineEnrollment.reportingCount > 0
            ? `${headlineEnrollment.maleStudents}M / ${headlineEnrollment.femaleStudents}F (${headlineEnrollment.reportingCount}/${scopedInstitutions.length} rpt)`
            : 'No annual stats',
      },
      {
        label: yearFilter === 'latest' ? 'Graduates (Latest)' : `Graduates (${yearFilter})`,
        value:
          headlineEnrollment.reportingCount > 0
            ? headlineEnrollment.totalGraduates.toLocaleString()
            : '—',
        sublabel:
          yearFilter === 'latest' &&
          headlineEnrollment.cumulativeGraduates !== headlineEnrollment.totalGraduates
            ? `${headlineEnrollment.cumulativeGraduates.toLocaleString()} cumulative`
            : headlineEnrollment.reportingCount > 0
              ? `${headlineEnrollment.maleGraduates}M / ${headlineEnrollment.femaleGraduates}F`
              : 'No annual stats',
      },
    ]

    const tableHeaders = [
      'Institution',
      'Country',
      'Governing Bodies',
      'Progs',
      'Leaders',
      'Faculty',
      'Accred.',
      'Sust.',
      'Students',
      'Graduates',
    ]

    const tableRows = comparisonRows.map((r) => [
      r.inst.name,
      r.inst.country,
      r.governingBodies.length > 0 ? r.governingBodies.join(', ') : '—',
      r.programmes,
      r.leaders,
      r.teachers > 0 ? `${r.teachers} (${r.ft}/${r.adj}/${r.miss})` : '0',
      r.accreditations,
      r.sustainability,
      r.stat
        ? `${r.stat.total_students} (${r.stat.male_students}M/${r.stat.female_students}F · ${r.stat.academic_year})`
        : 'No stats',
      r.stat
        ? `${r.stat.total_graduates} (${r.stat.male_graduates}M/${r.stat.female_graduates}F)`
        : '—',
    ])

    const slug = selectedInstitution
      ? selectedInstitution.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 40)
      : `network-${yearFilter}`

    exportReportPdf({
      title: selectedInstitution
        ? selectedInstitution.name
        : countryFilter === 'all'
          ? 'All Member Institutions'
          : `${countryFilter} Member Institutions`,
      subtitle: selectedInstitution
        ? `${selectedInstitution.country}${selectedInstitution.state ? `, ${selectedInstitution.state}` : ''}`
        : countryFilter === 'all'
          ? 'All Countries'
          : countryFilter,
      yearScopeLabel: activeYearLabel,
      generatedAt,
      filename: `awtea-report-${slug}-${stamp}.pdf`,
      orientation: 'landscape',
      includeSections: {
        kpis: sections.kpis,
        charts: sections.enrollment,
        comparisonTable: sections.comparison && !selectedInstitution,
      },
      kpis: pdfKpis,
      pairedBars: chartData.pairedBars,
      trendData: chartData.trendPoints,
      coverage: chartData.coverageItems,
      tableHeaders,
      tableRows,
    })
  }

  if (loading) {
    return (
      <div className="emis-card py-14 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
        Compiling AWTEA report data...
      </div>
    )
  }

  if (error) {
    return <div className="emis-alert-error">Failed to load report data: {error}</div>
  }

  const singleLogoSrc =
    selectedInstitution?.logo_path && !brokenLogos[selectedInstitution.logo_path]
      ? (logoUrls[selectedInstitution.logo_path] ?? null)
      : null

  return (
    <div className="space-y-6">
      {/* Toolbar (hidden when printing) */}
      <section className="emis-card no-print print:hidden space-y-4 p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Reports &amp; Statistics
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Complete network comparison or single-institution scorecard, ready for PDF, print, or
              CSV
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleExportCsv} className="emis-btn-secondary">
              <DownloadIcon className="h-4 w-4" />
              Download CSV
            </button>
            <button type="button" onClick={() => window.print()} className="emis-btn-secondary">
              <PrinterIcon className="h-4 w-4" />
              Print
            </button>
            <button type="button" onClick={handleDownloadPdf} className="emis-btn-primary">
              <PdfFileIcon className="h-4 w-4" />
              Download PDF
            </button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Report Scope
            </label>
            <select
              value={selectedInstitutionId}
              onChange={(e) => setSelectedInstitutionId(e.target.value)}
              className="emis-input py-1.5 text-xs"
            >
              <option value="all">All Institutions (Network Report)</option>
              {institutions.map((i) => (
                <option key={i.institution_id} value={i.institution_id}>
                  {i.name} ({i.country})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Country Filter
            </label>
            <select
              disabled={selectedInstitutionId !== 'all'}
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="emis-input py-1.5 text-xs disabled:opacity-55"
            >
              <option value="all">All Countries</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Academic Year (KPIs &amp; Table)
            </label>
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="emis-input py-1.5 text-xs"
            >
              <option value="latest">Latest Available per Institution</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="mr-1 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            Sections:
          </span>
          {SECTION_LABELS.map((sec) => {
            const active = sections[sec.key]
            return (
              <label
                key={sec.key}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-input)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  color: active ? 'var(--accent-soft-text)' : 'var(--text-secondary)',
                }}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggleSection(sec.key)}
                  className="accent-blue-600"
                />
                {sec.label}
              </label>
            )
          })}
        </div>
      </section>

      {warnings.length > 0 && (
        <div className="emis-alert-info no-print print:hidden space-y-1">
          {warnings.map((w, idx) => (
            <p key={idx}>{w}</p>
          ))}
        </div>
      )}

      {/* Printable Report Header */}
      <section className="emis-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            {selectedInstitution && (
              <div
                className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border text-lg font-bold"
                style={{
                  backgroundColor: singleLogoSrc ? '#ffffff' : 'var(--accent-soft)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--accent-soft-text)',
                }}
              >
                {singleLogoSrc ? (
                  <img
                    src={singleLogoSrc}
                    alt={selectedInstitution.name}
                    className="h-full w-full object-contain"
                    onError={() => {
                      const path = selectedInstitution.logo_path
                      if (path) setBrokenLogos((prev) => ({ ...prev, [path]: true }))
                    }}
                  />
                ) : (
                  getInitials(selectedInstitution.name)
                )}
              </div>
            )}
            <div>
              <p
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {selectedInstitution ? 'Institution Scorecard' : 'AWTEA Network Report'}
              </p>
              <h3 className="mt-1 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
                {selectedInstitution
                  ? selectedInstitution.name
                  : countryFilter === 'all'
                    ? 'All Member Institutions'
                    : `${countryFilter} Member Institutions`}
              </h3>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                Year Scope: <strong>{activeYearLabel}</strong> · Generated {generatedAt}
              </p>
              {selectedInstitution && (
                <dl className="mt-3 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>Location</dt>
                    <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {selectedInstitution.country}
                      {selectedInstitution.state ? `, ${selectedInstitution.state}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>Governing Bodies</dt>
                    <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {getGoverningBodies(selectedInstitution).join(', ') || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>Email</dt>
                    <dd className="break-all font-medium" style={{ color: 'var(--text-primary)' }}>
                      {selectedInstitution.email ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--text-muted)' }}>Phone / P.O. Box</dt>
                    <dd className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {selectedInstitution.official_phone ?? '—'}
                      {selectedInstitution.po_box ? ` · P.O. Box ${selectedInstitution.po_box}` : ''}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </div>
          {selectedInstitution && (
            <button
              type="button"
              onClick={() => onOpenInstitution(selectedInstitution.institution_id)}
              className="emis-btn-secondary no-print print:hidden shrink-0 text-xs"
            >
              Open Profile
              <ArrowUpRightIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* 1. Summary KPIs + Visual Breakdown */}
      {sections.kpis && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              {
                label: 'Institutions',
                value: scopedInstitutions.length,
                sub: `${new Set(scopedInstitutions.map((i) => i.country)).size} countries`,
                icon: BuildingIcon,
              },
              {
                label: 'Programmes',
                value: scopedProgrammes.length,
                sub: `${scopedCourses.length} total courses`,
                icon: BookIcon,
              },
              {
                label: 'Leaders',
                value: scopedLeaders.length,
                sub: `${scopedTeachers.length} faculty members`,
                icon: ShieldUserIcon,
              },
              {
                label: 'Faculty Split',
                value: scopedTeachers.length,
                sub: `${facultyBreakdown.full_time} FT · ${facultyBreakdown.adjunct} Adj · ${facultyBreakdown.missionary} Miss`,
                icon: UsersIcon,
              },
              {
                label: 'Accreditations',
                value: scopedAccreditations.length,
                sub: `${accreditationSplit.institutionWide} inst-wide · ${accreditationSplit.programmeLevel} prog`,
                icon: AwardIcon,
              },
              {
                label: 'Sustainability',
                value: scopedSustainability.length,
                sub: `${institutionsWithSustainability} of ${scopedInstitutions.length} institutions`,
                icon: BuildingIcon,
              },
              {
                label:
                  yearFilter === 'latest'
                    ? 'Latest Reported Enrollment'
                    : `Students (${yearFilter})`,
                value:
                  headlineEnrollment.reportingCount > 0
                    ? headlineEnrollment.totalStudents.toLocaleString()
                    : '—',
                sub:
                  headlineEnrollment.reportingCount > 0
                    ? `${pct(headlineEnrollment.maleStudents, headlineEnrollment.totalStudents)} M · ${pct(headlineEnrollment.femaleStudents, headlineEnrollment.totalStudents)} F (${headlineEnrollment.reportingCount}/${scopedInstitutions.length} rpt${
                        yearFilter === 'latest' && latestYearRange ? ` · ${latestYearRange}` : ''
                      })`
                    : 'No annual stats',
                icon: GraduationCapIcon,
              },
              {
                label:
                  yearFilter === 'latest' ? 'Graduates (Latest Yr)' : `Graduates (${yearFilter})`,
                value:
                  headlineEnrollment.reportingCount > 0
                    ? headlineEnrollment.totalGraduates.toLocaleString()
                    : '—',
                sub:
                  headlineEnrollment.reportingCount > 0
                    ? yearFilter === 'latest' &&
                      headlineEnrollment.cumulativeGraduates !== headlineEnrollment.totalGraduates
                      ? `${pct(headlineEnrollment.maleGraduates, headlineEnrollment.totalGraduates)} M · ${pct(headlineEnrollment.femaleGraduates, headlineEnrollment.totalGraduates)} F (${headlineEnrollment.cumulativeGraduates.toLocaleString()} cumulative)`
                      : `${pct(headlineEnrollment.maleGraduates, headlineEnrollment.totalGraduates)} M · ${pct(headlineEnrollment.femaleGraduates, headlineEnrollment.totalGraduates)} F`
                    : 'No annual stats',
                icon: AwardIcon,
              },
            ].map((card) => {
              const Icon = card.icon
              return (
                <div key={card.label} className="emis-card p-4">
                  <div
                    className="flex items-center justify-between text-xs font-semibold"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>{card.label}</span>
                    <Icon className="h-4 w-4 shrink-0" />
                  </div>
                  <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
                    {card.value}
                  </p>
                  <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {card.sub}
                  </p>
                </div>
              )
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="break-inside-avoid">
              <DonutStatCard
                title="Programme Delivery Modes"
                segments={chartData.deliverySegments}
                centerValue={String(scopedProgrammes.length)}
                centerLabel="Programmes"
                emptyLabel="No programmes recorded for this scope."
              />
              <p className="mt-1.5 px-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Programmes may offer multiple delivery modes, so mode tags can exceed total
                programmes.
              </p>
            </div>

            <div className="break-inside-avoid">
              <DonutStatCard
                title="Faculty Employment Mix"
                segments={chartData.facultySegments}
                centerLabel="Faculty"
                emptyLabel="No faculty members recorded for this scope."
              />
            </div>
          </div>
        </section>
      )}

      {/* 2. Enrollment & Graduates Visual Dashboard + Yearly Table */}
      {sections.enrollment && (
        <section className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="break-inside-avoid">
              <PairedBarChart
                title="Enrolled vs. Graduates by Institution"
                subtitle={activeYearLabel}
                items={chartData.pairedBars}
              />
            </div>
            <div className="break-inside-avoid">
              <YearlyTrendChart
                title="Enrollment & Graduates by Recorded Year"
                subtitle="Includes count of reporting schools (n=) under each year"
                data={chartData.trendPoints}
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="break-inside-avoid">
              <DonutStatCard
                title="Enrolled Gender Split"
                segments={chartData.enrolledGenderSegments}
                centerLabel="Students"
                emptyLabel="No enrollment records for this selection."
              />
            </div>
            <div className="break-inside-avoid">
              <DonutStatCard
                title="Graduates Gender Split"
                segments={chartData.gradGenderSegments}
                centerLabel="Graduates"
                emptyLabel="No graduates recorded for this selection."
              />
            </div>
            <div className="break-inside-avoid">
              <HorizontalCoverageChart
                title="Data Completeness"
                subtitle="Institutions with at least one recorded entry"
                items={chartData.coverageItems}
              />
            </div>
          </div>

          <div className="emis-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-4">
              <div>
                <h4 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  Enrollment &amp; Graduates by Academic Year ({yearlyTrend.length})
                </h4>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Gender distribution and year-over-year change across recorded years
                </p>
              </div>
              <RowLimitSelect
                value={trendTrunc.limit}
                onChange={trendTrunc.setLimit}
                totalCount={trendTrunc.totalCount}
              />
            </div>

            {yearlyTrend.length === 0 ? (
              <p className="px-5 pb-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                No annual enrollment or graduation statistics recorded for this selection.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto px-5 pb-2">
                  <table className="w-full text-left text-xs">
                    <thead
                      className="text-[11px] uppercase tracking-wider"
                      style={{
                        backgroundColor: 'var(--bg-table-head)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <tr>
                        <th className="rounded-l-xl px-3 py-2.5 font-semibold">Year</th>
                        {!selectedInstitution && (
                          <th className="px-3 py-2.5 font-semibold">Reporting</th>
                        )}
                        <th className="px-3 py-2.5 text-right font-semibold">Male Stu.</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Female Stu.</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Total Stu.</th>
                        <th className="px-3 py-2.5 text-right font-semibold">% Female</th>
                        <th className="px-3 py-2.5 text-right font-semibold">YoY</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Male Grad.</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Female Grad.</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Total Grad.</th>
                        <th className="rounded-r-xl px-3 py-2.5 font-semibold">Distribution</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trendTrunc.visibleItems.map((row) => (
                        <tr
                          key={row.year}
                          className="border-b last:border-b-0"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <td
                            className="px-3 py-2.5 font-bold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {row.year}
                          </td>
                          {!selectedInstitution && (
                            <td className="px-3 py-2.5" style={{ color: 'var(--text-muted)' }}>
                              {row.institutions}/{scopedInstitutions.length}
                            </td>
                          )}
                          <td className="tabular-nums px-3 py-2.5 text-right">
                            {row.maleStudents.toLocaleString()}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right">
                            {row.femaleStudents.toLocaleString()}
                          </td>
                          <td
                            className="tabular-nums px-3 py-2.5 text-right font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {row.totalStudents.toLocaleString()}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right">
                            {pct(row.femaleStudents, row.totalStudents)}
                          </td>
                          <td
                            className="tabular-nums px-3 py-2.5 text-right"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {row.studentsYoy ? `${row.studentsYoy} (vs ${row.prevYear})` : '—'}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right">
                            {row.maleGraduates.toLocaleString()}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right">
                            {row.femaleGraduates.toLocaleString()}
                          </td>
                          <td
                            className="tabular-nums px-3 py-2.5 text-right font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {row.totalGraduates.toLocaleString()}
                          </td>
                          <td className="w-36 px-3 py-2.5">
                            <div className="space-y-1">
                              <div
                                className="h-1.5 overflow-hidden rounded-full"
                                style={{ backgroundColor: 'var(--bg-card-muted)' }}
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.round((row.totalStudents / maxTrendTotal) * 100)}%`,
                                    backgroundColor: 'var(--accent)',
                                  }}
                                />
                              </div>
                              <div
                                className="h-1.5 overflow-hidden rounded-full"
                                style={{ backgroundColor: 'var(--bg-card-muted)' }}
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.round((row.totalGraduates / maxTrendTotal) * 100)}%`,
                                    backgroundColor: '#0d9488',
                                  }}
                                />
                              </div>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <TruncatedTableFooter
                  shownCount={trendTrunc.visibleItems.length}
                  totalCount={trendTrunc.totalCount}
                  hiddenCount={trendTrunc.hiddenCount}
                  itemLabel="years"
                  onShowAll={trendTrunc.showAll}
                  onCollapse={trendTrunc.collapse}
                />
              </>
            )}
          </div>
        </section>
      )}

      {/* 3. All-Institutions Comparison Table (Truncated) */}
      {sections.comparison && !selectedInstitution && (
        <section className="emis-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-4">
            <div>
              <h4 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Institution Comparison Table ({comparisonRows.length})
              </h4>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Click any column header to sort, or click an institution name to open its profile.
              </p>
            </div>
            <RowLimitSelect
              value={comparisonTrunc.limit}
              onChange={comparisonTrunc.setLimit}
              totalCount={comparisonTrunc.totalCount}
            />
          </div>

          <div className="overflow-x-auto px-5 pb-2">
            <table className="w-full text-left text-xs">
              <thead
                className="text-[11px] uppercase tracking-wider"
                style={{ backgroundColor: 'var(--bg-table-head)', color: 'var(--text-muted)' }}
              >
                <tr>
                  <th className="rounded-l-xl px-3 py-2.5 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="cursor-pointer uppercase"
                    >
                      Institution{sortIndicator('name')}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('country')}
                      className="cursor-pointer uppercase"
                    >
                      Country{sortIndicator('country')}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-semibold">Governing Bodies</th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('programmes')}
                      className="cursor-pointer uppercase"
                    >
                      Progs{sortIndicator('programmes')}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('leaders')}
                      className="cursor-pointer uppercase"
                    >
                      Leaders{sortIndicator('leaders')}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('teachers')}
                      className="cursor-pointer uppercase"
                    >
                      Faculty{sortIndicator('teachers')}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('accreditations')}
                      className="cursor-pointer uppercase"
                    >
                      Accred.{sortIndicator('accreditations')}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('sustainability')}
                      className="cursor-pointer uppercase"
                    >
                      Sust.{sortIndicator('sustainability')}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('students')}
                      className="cursor-pointer uppercase"
                    >
                      Students{sortIndicator('students')}
                    </button>
                  </th>
                  <th className="rounded-r-xl px-3 py-2.5 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort('graduates')}
                      className="cursor-pointer uppercase"
                    >
                      Graduates{sortIndicator('graduates')}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {comparisonTrunc.visibleItems.map((row) => (
                  <tr
                    key={row.inst.institution_id}
                    className="border-b last:border-b-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <td
                      className="px-3 py-2.5 font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenInstitution(row.inst.institution_id)}
                        className="cursor-pointer text-left hover:underline"
                      >
                        {row.inst.name}
                      </button>
                    </td>
                    <td className="px-3 py-2.5" style={{ color: 'var(--text-secondary)' }}>
                      {row.inst.country}
                    </td>
                    <td className="px-3 py-2.5" style={{ color: 'var(--text-secondary)' }}>
                      {row.governingBodies.length > 0 ? row.governingBodies.join(', ') : '—'}
                    </td>
                    <td className="tabular-nums px-3 py-2.5 text-right">
                      {row.programmes}
                      {row.modes.length > 0 && (
                        <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {row.modes.map((m) => DELIVERY_MODE_LABELS[m] ?? m).join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="tabular-nums px-3 py-2.5 text-right">{row.leaders}</td>
                    <td className="tabular-nums px-3 py-2.5 text-right">
                      {row.teachers}
                      {row.teachers > 0 && (
                        <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {row.ft}/{row.adj}/{row.miss}
                        </p>
                      )}
                    </td>
                    <td className="tabular-nums px-3 py-2.5 text-right">{row.accreditations}</td>
                    <td className="tabular-nums px-3 py-2.5 text-right">{row.sustainability}</td>
                    <td className="tabular-nums px-3 py-2.5 text-right">
                      {row.stat ? (
                        <div>
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {row.stat.total_students.toLocaleString()}
                          </span>
                          <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {row.stat.male_students}M/{row.stat.female_students}F ·{' '}
                            {row.stat.academic_year}
                          </p>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>No stats</span>
                      )}
                    </td>
                    <td className="tabular-nums px-3 py-2.5 text-right">
                      {row.stat ? (
                        <div>
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {row.stat.total_graduates.toLocaleString()}
                          </span>
                          <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {row.stat.male_graduates}M/{row.stat.female_graduates}F
                          </p>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr
                  className="border-t font-bold"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg-table-head)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <td className="px-3 py-2.5" colSpan={3}>
                    Totals (all {comparisonRows.length} institutions)
                  </td>
                  <td className="tabular-nums px-3 py-2.5 text-right">{scopedProgrammes.length}</td>
                  <td className="tabular-nums px-3 py-2.5 text-right">{scopedLeaders.length}</td>
                  <td className="tabular-nums px-3 py-2.5 text-right">{scopedTeachers.length}</td>
                  <td className="tabular-nums px-3 py-2.5 text-right">
                    {scopedAccreditations.length}
                  </td>
                  <td className="tabular-nums px-3 py-2.5 text-right">
                    {scopedSustainability.length}
                  </td>
                  <td className="tabular-nums px-3 py-2.5 text-right">
                    {headlineEnrollment.reportingCount > 0
                      ? headlineEnrollment.totalStudents.toLocaleString()
                      : '—'}
                  </td>
                  <td className="tabular-nums px-3 py-2.5 text-right">
                    {headlineEnrollment.reportingCount > 0
                      ? headlineEnrollment.totalGraduates.toLocaleString()
                      : '—'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <TruncatedTableFooter
            shownCount={comparisonTrunc.visibleItems.length}
            totalCount={comparisonTrunc.totalCount}
            hiddenCount={comparisonTrunc.hiddenCount}
            itemLabel="institutions"
            onShowAll={comparisonTrunc.showAll}
            onCollapse={comparisonTrunc.collapse}
          />
        </section>
      )}

      {/* 4. Programmes & Delivery Modes (Truncated) */}
      {sections.programmes && (
        <section className="emis-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-4">
            <h4 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Programmes &amp; Delivery Modes ({scopedProgrammes.length})
            </h4>
            <RowLimitSelect
              value={programmesTrunc.limit}
              onChange={programmesTrunc.setLimit}
              totalCount={programmesTrunc.totalCount}
            />
          </div>

          {scopedProgrammes.length === 0 ? (
            <p className="px-5 pb-6 text-sm" style={{ color: 'var(--text-muted)' }}>
              No programmes recorded.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto px-5 pb-2">
                <table className="w-full text-left text-xs">
                  <thead
                    className="text-[11px] uppercase tracking-wider"
                    style={{ backgroundColor: 'var(--bg-table-head)', color: 'var(--text-muted)' }}
                  >
                    <tr>
                      {!selectedInstitution && (
                        <th className="rounded-l-xl px-3 py-2.5 font-semibold">Institution</th>
                      )}
                      <th
                        className={`px-3 py-2.5 font-semibold ${
                          selectedInstitution ? 'rounded-l-xl' : ''
                        }`}
                      >
                        Programme
                      </th>
                      <th className="px-3 py-2.5 font-semibold">Delivery Modes</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Courses</th>
                      <th className="px-3 py-2.5 font-semibold">Duration</th>
                      <th className="px-3 py-2.5 font-semibold">Last Revised</th>
                      <th className="rounded-r-xl px-3 py-2.5 text-right font-semibold">Tuition</th>
                    </tr>
                  </thead>
                  <tbody>
                    {programmesTrunc.visibleItems.map((p) => (
                      <tr
                        key={p.programme_id}
                        className="border-b last:border-b-0"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        {!selectedInstitution && (
                          <td className="px-3 py-2.5" style={{ color: 'var(--text-secondary)' }}>
                            {institutionMap[p.institution_id]?.name ?? '—'}
                          </td>
                        )}
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => onOpenProgramme(p.programme_id)}
                            className="cursor-pointer text-left font-semibold hover:underline"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {p.name}
                          </button>
                          {p.qualification && (
                            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {p.qualification}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {(p.delivery_modes ?? []).length === 0 ? (
                            <span style={{ color: 'var(--text-muted)' }}>—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {(p.delivery_modes ?? []).map((mode) => (
                                <span
                                  key={mode}
                                  className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                  style={{
                                    backgroundColor: 'var(--badge-bg)',
                                    color: 'var(--badge-text)',
                                  }}
                                >
                                  {DELIVERY_MODE_LABELS[mode] ?? mode}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="tabular-nums px-3 py-2.5 text-right">
                          {courseCountsByProgramme[p.programme_id] ?? 0}
                        </td>
                        <td className="px-3 py-2.5">
                          {p.duration_months ? `${p.duration_months} mo.` : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {formatDate(p.last_revised_on)}
                        </td>
                        <td className="tabular-nums whitespace-nowrap px-3 py-2.5 text-right">
                          {p.tuition_fee !== null && p.currency_code
                            ? `${p.currency_code} ${Number(p.tuition_fee).toLocaleString()}`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <TruncatedTableFooter
                shownCount={programmesTrunc.visibleItems.length}
                totalCount={programmesTrunc.totalCount}
                hiddenCount={programmesTrunc.hiddenCount}
                itemLabel="programmes"
                onShowAll={programmesTrunc.showAll}
                onCollapse={programmesTrunc.collapse}
              />
            </>
          )}
        </section>
      )}

      {/* 5. Leaders & Faculty (Chart + Truncated Rosters) */}
      {sections.people && (
        <section className="space-y-4">
          {chartData.leaderRoleItems.length > 0 && (
            <div className="break-inside-avoid">
              <HorizontalCoverageChart
                title="Leadership Role Distribution"
                subtitle="Share of recorded leadership positions by title"
                items={chartData.leaderRoleItems}
              />
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="emis-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
                <h4 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  Leadership Roster ({scopedLeaders.length})
                </h4>
                <RowLimitSelect
                  value={leadersTrunc.limit}
                  onChange={leadersTrunc.setLimit}
                  totalCount={leadersTrunc.totalCount}
                />
              </div>
              {scopedLeaders.length === 0 ? (
                <p className="px-5 pb-6 text-sm" style={{ color: 'var(--text-muted)' }}>
                  No leaders recorded.
                </p>
              ) : (
                <>
                  <div className="overflow-x-auto px-5 pb-2">
                    <table className="w-full text-left text-xs">
                      <thead
                        className="text-[11px] uppercase tracking-wider"
                        style={{
                          backgroundColor: 'var(--bg-table-head)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <tr>
                          <th className="rounded-l-xl px-3 py-2 font-semibold">Name</th>
                          <th className="px-3 py-2 font-semibold">Role</th>
                          {!selectedInstitution && (
                            <th className="rounded-r-xl px-3 py-2 font-semibold">Institution</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {leadersTrunc.visibleItems.map((l) => {
                          const person = unwrapOne(l.persons)
                          return (
                            <tr
                              key={l.leader_id}
                              className="border-b last:border-b-0"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              <td className="px-3 py-2">
                                <p
                                  className="font-semibold"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {person?.full_name ?? '—'}
                                </p>
                                {person?.highest_qualification && (
                                  <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                    {person.highest_qualification}
                                  </p>
                                )}
                              </td>
                              <td className="px-3 py-2">{LEADER_ROLE_LABELS[l.role] ?? l.role}</td>
                              {!selectedInstitution && (
                                <td className="px-3 py-2" style={{ color: 'var(--text-muted)' }}>
                                  {institutionMap[l.institution_id]?.name ?? '—'}
                                </td>
                              )}
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <TruncatedTableFooter
                    shownCount={leadersTrunc.visibleItems.length}
                    totalCount={leadersTrunc.totalCount}
                    hiddenCount={leadersTrunc.hiddenCount}
                    itemLabel="leaders"
                    onShowAll={leadersTrunc.showAll}
                    onCollapse={leadersTrunc.collapse}
                  />
                </>
              )}
            </div>

            <div className="emis-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
                <h4 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  Faculty Roster ({scopedTeachers.length})
                </h4>
                <RowLimitSelect
                  value={teachersTrunc.limit}
                  onChange={teachersTrunc.setLimit}
                  totalCount={teachersTrunc.totalCount}
                />
              </div>
              {scopedTeachers.length === 0 ? (
                <p className="px-5 pb-6 text-sm" style={{ color: 'var(--text-muted)' }}>
                  No faculty members recorded.
                </p>
              ) : (
                <>
                  <div className="overflow-x-auto px-5 pb-2">
                    <table className="w-full text-left text-xs">
                      <thead
                        className="text-[11px] uppercase tracking-wider"
                        style={{
                          backgroundColor: 'var(--bg-table-head)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <tr>
                          <th className="rounded-l-xl px-3 py-2 font-semibold">Name</th>
                          <th className="px-3 py-2 font-semibold">Type</th>
                          {!selectedInstitution && (
                            <th className="rounded-r-xl px-3 py-2 font-semibold">Institution</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {teachersTrunc.visibleItems.map((t) => {
                          const person = unwrapOne(t.persons)
                          return (
                            <tr
                              key={t.teacher_id}
                              className="border-b last:border-b-0"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              <td className="px-3 py-2">
                                <p
                                  className="font-semibold"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {person?.full_name ?? '—'}
                                </p>
                                {person?.highest_qualification && (
                                  <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                    {person.highest_qualification}
                                  </p>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                {EMPLOYMENT_TYPE_LABELS[t.employment_type] ?? t.employment_type}
                              </td>
                              {!selectedInstitution && (
                                <td className="px-3 py-2" style={{ color: 'var(--text-muted)' }}>
                                  {institutionMap[t.institution_id]?.name ?? '—'}
                                </td>
                              )}
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <TruncatedTableFooter
                    shownCount={teachersTrunc.visibleItems.length}
                    totalCount={teachersTrunc.totalCount}
                    hiddenCount={teachersTrunc.hiddenCount}
                    itemLabel="faculty"
                    onShowAll={teachersTrunc.showAll}
                    onCollapse={teachersTrunc.collapse}
                  />
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 6. Accreditations & 7. Sustainability Programs (Truncated) */}
      {(sections.accreditations || sections.sustainability) && (
        <section className="grid gap-5 lg:grid-cols-2">
          {sections.accreditations && (
            <div className="emis-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
                <h4 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  Accreditations ({scopedAccreditations.length})
                </h4>
                <RowLimitSelect
                  value={accreditationsTrunc.limit}
                  onChange={accreditationsTrunc.setLimit}
                  totalCount={accreditationsTrunc.totalCount}
                />
              </div>
              {scopedAccreditations.length === 0 ? (
                <p className="px-5 pb-6 text-sm" style={{ color: 'var(--text-muted)' }}>
                  No accreditations recorded.
                </p>
              ) : (
                <>
                  <ul className="space-y-2 px-5 pb-3">
                    {accreditationsTrunc.visibleItems.map((a) => (
                      <li
                        key={a.accreditation_id}
                        className="rounded-2xl border p-3 text-xs"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {a.body_name}
                          </span>
                          {a.level && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--badge-bg)',
                                color: 'var(--badge-text)',
                              }}
                            >
                              {a.level}
                            </span>
                          )}
                        </div>
                        <p className="mt-1" style={{ color: 'var(--text-muted)' }}>
                          {!selectedInstitution &&
                            `${institutionMap[a.institution_id]?.name ?? '—'} · `}
                          {a.programme_id
                            ? `Programme: ${programmeNameMap[a.programme_id] ?? 'Linked programme'}`
                            : 'Institution-wide'}
                        </p>
                      </li>
                    ))}
                  </ul>
                  <TruncatedTableFooter
                    shownCount={accreditationsTrunc.visibleItems.length}
                    totalCount={accreditationsTrunc.totalCount}
                    hiddenCount={accreditationsTrunc.hiddenCount}
                    itemLabel="accreditations"
                    onShowAll={accreditationsTrunc.showAll}
                    onCollapse={accreditationsTrunc.collapse}
                  />
                </>
              )}
            </div>
          )}

          {sections.sustainability && (
            <div className="emis-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
                <h4 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  Sustainability Programs ({scopedSustainability.length})
                </h4>
                <RowLimitSelect
                  value={sustainabilityTrunc.limit}
                  onChange={sustainabilityTrunc.setLimit}
                  totalCount={sustainabilityTrunc.totalCount}
                />
              </div>
              {scopedSustainability.length === 0 ? (
                <p className="px-5 pb-6 text-sm" style={{ color: 'var(--text-muted)' }}>
                  No sustainability programs recorded.
                </p>
              ) : (
                <>
                  <ul className="space-y-2 px-5 pb-3">
                    {sustainabilityTrunc.visibleItems.map((s, idx) => (
                      <li
                        key={`${s.institution_id}-${s.name}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {s.name}
                        </span>
                        {!selectedInstitution && (
                          <span style={{ color: 'var(--text-muted)' }}>
                            {institutionMap[s.institution_id]?.name ?? '—'}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  <TruncatedTableFooter
                    shownCount={sustainabilityTrunc.visibleItems.length}
                    totalCount={sustainabilityTrunc.totalCount}
                    hiddenCount={sustainabilityTrunc.hiddenCount}
                    itemLabel="programs"
                    onShowAll={sustainabilityTrunc.showAll}
                    onCollapse={sustainabilityTrunc.collapse}
                  />
                </>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  )
}