import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  EMPLOYMENT_TYPE_LABELS,
  createSignedLogoMap,
  getInitials,
  isMissingLogoColumnError,
  type EmploymentType,
  type InstitutionAnnualStat,
  type InstitutionOption,
  type NavSection,
} from '../lib/types'
import {
  ArrowUpRightIcon,
  AwardIcon,
  BookIcon,
  BuildingIcon,
  GraduationCapIcon,
  ShieldUserIcon,
  UsersIcon,
} from '../components/Icons'

type InstitutionSummary = InstitutionOption & {
  logo_path?: string | null
}

type ProgrammeSummary = {
  programme_id: string
  institution_id: string
}

type LeaderSummary = {
  institution_id: string
}

type TeacherSummary = {
  institution_id: string
  employment_type: EmploymentType
}

type AccreditationSummary = {
  accreditation_id: string
  institution_id: string
}

function isMissingRelationError(message: string | undefined): boolean {
  if (!message) return false
  const lower = message.toLowerCase()
  return lower.includes('does not exist') || lower.includes('could not find the table')
}

function formatYearRange(years: number[]): string {
  if (years.length === 0) return ''
  const min = Math.min(...years)
  const max = Math.max(...years)
  return min === max ? String(max) : `${min}–${max}`
}

type OverviewPayload = {
  institutions: InstitutionSummary[]
  programmes: ProgrammeSummary[]
  leaders: LeaderSummary[]
  teachers: TeacherSummary[]
  accreditations: AccreditationSummary[]
  coursesCount: number
  annualStats: InstitutionAnnualStat[]
  logoUrls: Record<string, string>
  migrationPending: boolean
  errorMessage: string | null
}

async function fetchOverviewData(): Promise<OverviewPayload> {
  let logoColumnMissing = false
  let institutions: InstitutionSummary[]
  let instError: string | null

  const instWithLogo = await supabase
    .from('institutions')
    .select('institution_id, name, country, logo_path')
    .order('name', { ascending: true })

  if (instWithLogo.error && isMissingLogoColumnError(instWithLogo.error.message)) {
    logoColumnMissing = true
    const fallback = await supabase
      .from('institutions')
      .select('institution_id, name, country')
      .order('name', { ascending: true })
    institutions = (fallback.data as InstitutionSummary[]) ?? []
    instError = fallback.error?.message ?? null
  } else {
    institutions = (instWithLogo.data as InstitutionSummary[]) ?? []
    instError = instWithLogo.error?.message ?? null
  }

  const [progRes, leaderRes, teacherRes, accRes, coursesRes, statsRes] = await Promise.all([
    supabase.from('programmes').select('programme_id, institution_id'),
    supabase.from('institution_leaders').select('institution_id'),
    supabase.from('teachers').select('institution_id, employment_type'),
    supabase.from('accreditations').select('accreditation_id, institution_id'),
    supabase.from('courses').select('course_id', { count: 'exact', head: true }),
    supabase
      .from('institution_annual_stats')
      .select(
        'stat_id, institution_id, academic_year, male_students, female_students, total_students, male_graduates, female_graduates, total_graduates'
      )
      .order('academic_year', { ascending: false }),
  ])

  const coursesMissing = Boolean(
    coursesRes.error && isMissingRelationError(coursesRes.error.message)
  )
  const statsMissing = Boolean(statsRes.error && isMissingRelationError(statsRes.error.message))

  const logoUrls = logoColumnMissing
    ? {}
    : await createSignedLogoMap(institutions.map((i) => i.logo_path))

  return {
    institutions,
    programmes: (progRes.data as ProgrammeSummary[]) ?? [],
    leaders: (leaderRes.data as LeaderSummary[]) ?? [],
    teachers: (teacherRes.data as TeacherSummary[]) ?? [],
    accreditations: (accRes.data as AccreditationSummary[]) ?? [],
    coursesCount: coursesMissing ? 0 : (coursesRes.count ?? 0),
    annualStats: statsMissing ? [] : ((statsRes.data as InstitutionAnnualStat[]) ?? []),
    logoUrls,
    migrationPending: logoColumnMissing || coursesMissing || statsMissing,
    errorMessage:
      instError ??
      progRes.error?.message ??
      leaderRes.error?.message ??
      teacherRes.error?.message ??
      accRes.error?.message ??
      null,
  }
}

export default function OverviewPage({
  role,
  onNavigate,
  onOpenInstitution,
}: {
  role: string | null
  onNavigate: (section: NavSection) => void
  onOpenInstitution: (institutionId: string) => void
}) {
  const isAdmin = role === 'admin'

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [institutions, setInstitutions] = useState<InstitutionSummary[]>([])
  const [programmes, setProgrammes] = useState<ProgrammeSummary[]>([])
  const [leaders, setLeaders] = useState<LeaderSummary[]>([])
  const [teachers, setTeachers] = useState<TeacherSummary[]>([])
  const [accreditations, setAccreditations] = useState<AccreditationSummary[]>([])
  const [coursesCount, setCoursesCount] = useState(0)
  const [annualStats, setAnnualStats] = useState<InstitutionAnnualStat[]>([])
  const [logoUrls, setLogoUrls] = useState<Record<string, string>>({})
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({})
  const [migrationPending, setMigrationPending] = useState(false)

  useEffect(() => {
    let active = true
    async function init() {
      const data = await fetchOverviewData()
      if (!active) return
      if (data.errorMessage) setError(data.errorMessage)
      setInstitutions(data.institutions)
      setProgrammes(data.programmes)
      setLeaders(data.leaders)
      setTeachers(data.teachers)
      setAccreditations(data.accreditations)
      setCoursesCount(data.coursesCount)
      setAnnualStats(data.annualStats)
      setLogoUrls(data.logoUrls)
      setMigrationPending(data.migrationPending)
      setLoading(false)
    }
    init()
    return () => {
      active = false
    }
  }, [])

  const stats = useMemo(() => {
    const countryCounts = new Map<string, number>()
    for (const inst of institutions) {
      const c = inst.country.trim()
      countryCounts.set(c, (countryCounts.get(c) ?? 0) + 1)
    }
    const byCountry = Array.from(countryCounts.entries())
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.country.localeCompare(b.country)))

    const progCountByInst = new Map<string, number>()
    for (const p of programmes) {
      progCountByInst.set(p.institution_id, (progCountByInst.get(p.institution_id) ?? 0) + 1)
    }

    const teacherCountByInst = new Map<string, number>()
    const employmentCounts: Record<EmploymentType, number> = {
      full_time: 0,
      adjunct: 0,
      missionary: 0,
    }
    for (const t of teachers) {
      teacherCountByInst.set(t.institution_id, (teacherCountByInst.get(t.institution_id) ?? 0) + 1)
      if (t.employment_type in employmentCounts) {
        employmentCounts[t.employment_type] += 1
      }
    }

    const schoolsWithLeaders = new Set(leaders.map((l) => l.institution_id)).size
    const schoolsWithAccreditations = new Set(accreditations.map((a) => a.institution_id)).size

    // Deduplicate to latest year per institution (annualStats sorted academic_year DESC)
    const latestStatByInst = new Map<string, InstitutionAnnualStat>()
    for (const row of annualStats) {
      if (!latestStatByInst.has(row.institution_id)) {
        latestStatByInst.set(row.institution_id, row)
      }
    }
    const latestRows = Array.from(latestStatByInst.values())
    const latestYearRange = formatYearRange(latestRows.map((r) => r.academic_year))

    const maleStudents = latestRows.reduce((s, r) => s + r.male_students, 0)
    const femaleStudents = latestRows.reduce((s, r) => s + r.female_students, 0)
    const totalStudents = maleStudents + femaleStudents
    const studentMalePct =
      totalStudents > 0 ? Math.round((maleStudents / totalStudents) * 100) : 0
    const studentFemalePct = totalStudents > 0 ? 100 - studentMalePct : 0

    const latestMaleGraduates = latestRows.reduce((s, r) => s + r.male_graduates, 0)
    const latestFemaleGraduates = latestRows.reduce((s, r) => s + r.female_graduates, 0)
    const latestTotalGraduates = latestMaleGraduates + latestFemaleGraduates
    const gradMalePct =
      latestTotalGraduates > 0
        ? Math.round((latestMaleGraduates / latestTotalGraduates) * 100)
        : 0
    const gradFemalePct = latestTotalGraduates > 0 ? 100 - gradMalePct : 0

    const cumulativeGraduates = annualStats.reduce((s, r) => s + r.total_graduates, 0)

    const yearMap = new Map<
      number,
      { year: number; schools: number; students: number; graduates: number }
    >()
    for (const row of annualStats) {
      const entry = yearMap.get(row.academic_year) ?? {
        year: row.academic_year,
        schools: 0,
        students: 0,
        graduates: 0,
      }
      entry.schools += 1
      entry.students += row.total_students
      entry.graduates += row.total_graduates
      yearMap.set(row.academic_year, entry)
    }
    const recentYears = Array.from(yearMap.values())
      .sort((a, b) => b.year - a.year)
      .slice(0, 5)

    const snapshot = [...institutions]
      .map((inst) => ({
        inst,
        programmes: progCountByInst.get(inst.institution_id) ?? 0,
        teachers: teacherCountByInst.get(inst.institution_id) ?? 0,
        latestStat: latestStatByInst.get(inst.institution_id) ?? null,
      }))
      .sort((a, b) => {
        const diffStudents =
          (b.latestStat?.total_students ?? -1) - (a.latestStat?.total_students ?? -1)
        if (diffStudents !== 0) return diffStudents
        return a.inst.name.localeCompare(b.inst.name)
      })
      .slice(0, 6)

    return {
      byCountry,
      employmentCounts,
      schoolsWithLeaders,
      schoolsWithAccreditations,
      reportingSchools: latestRows.length,
      latestYearRange,
      maleStudents,
      femaleStudents,
      totalStudents,
      studentMalePct,
      studentFemalePct,
      latestMaleGraduates,
      latestFemaleGraduates,
      latestTotalGraduates,
      gradMalePct,
      gradFemalePct,
      cumulativeGraduates,
      recentYears,
      snapshot,
    }
  }, [institutions, programmes, leaders, teachers, accreditations, annualStats])

  function getLogoUrl(logoPath: string | null | undefined): string | null {
    if (!logoPath || brokenLogos[logoPath]) return null
    return logoUrls[logoPath] ?? null
  }

  const maxCountryCount = stats.byCountry[0]?.count ?? 1

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Overview
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {loading
              ? 'Loading network summary...'
              : `${institutions.length} ${institutions.length === 1 ? 'institution' : 'institutions'} across ${stats.byCountry.length} ${stats.byCountry.length === 1 ? 'country' : 'countries'}${
                  stats.latestYearRange ? ` · Latest student data: ${stats.latestYearRange}` : ''
                }`}
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('directory')}
              className="emis-btn-secondary py-1.5 text-xs"
            >
              Manage Institutions
            </button>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="emis-btn-primary py-1.5 text-xs"
            >
              Update Student Stats
            </button>
          </div>
        )}
      </div>

      {migrationPending && (
        <div className="emis-alert-info">
          Some overview metrics are paused until you run{' '}
          <strong>004_institution_logos_courses_students.sql</strong> in your Supabase SQL Editor.
        </div>
      )}

      {error && <div className="emis-alert-error">{error}</div>}

      {/* Row 1: Structural KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('directory')}
          className="emis-card group cursor-pointer p-5 text-left transition hover:opacity-95"
        >
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Institutions</span>
            <BuildingIcon className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading ? '—' : institutions.length}
          </p>
          <p
            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            {stats.byCountry.length} {stats.byCountry.length === 1 ? 'country' : 'countries'}
            <ArrowUpRightIcon className="h-3 w-3 text-blue-500" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('programmes')}
          className="emis-card group cursor-pointer p-5 text-left transition hover:opacity-95"
        >
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Programmes</span>
            <BookIcon className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading ? '—' : programmes.length}
          </p>
          <p
            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            {coursesCount} catalog {coursesCount === 1 ? 'course' : 'courses'}
            <ArrowUpRightIcon className="h-3 w-3 text-blue-500" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('teachers')}
          className="emis-card group cursor-pointer p-5 text-left transition hover:opacity-95"
        >
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Teachers & Faculty</span>
            <UsersIcon className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading ? '—' : teachers.length}
          </p>
          <p
            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            {stats.employmentCounts.full_time} full-time
            <ArrowUpRightIcon className="h-3 w-3 text-blue-500" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('leaders')}
          className="emis-card group cursor-pointer p-5 text-left transition hover:opacity-95"
        >
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Leaders</span>
            <ShieldUserIcon className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading ? '—' : leaders.length}
          </p>
          <p
            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            {stats.schoolsWithLeaders} / {institutions.length} schools covered
            <ArrowUpRightIcon className="h-3 w-3 text-blue-500" />
          </p>
        </button>
      </section>

      {/* Row 2: Accreditations, Enrolled Students, Graduates */}
      <section className="grid gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('accreditations')}
          className="emis-card cursor-pointer p-5 text-left transition hover:opacity-95"
        >
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Accreditations</span>
            <AwardIcon className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading ? '—' : accreditations.length}
          </p>
          <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Across {stats.schoolsWithAccreditations}{' '}
            {stats.schoolsWithAccreditations === 1 ? 'institution' : 'institutions'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="emis-card cursor-pointer p-5 text-left transition hover:opacity-95"
        >
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>
              Enrolled Students {stats.latestYearRange ? `(${stats.latestYearRange})` : ''}
            </span>
            <GraduationCapIcon className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading
              ? '—'
              : stats.reportingSchools > 0
                ? stats.totalStudents.toLocaleString()
                : '—'}
          </p>
          <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {stats.reportingSchools > 0
              ? `${stats.maleStudents.toLocaleString()} M · ${stats.femaleStudents.toLocaleString()} F · ${stats.reportingSchools}/${institutions.length} reporting`
              : 'Latest year per institution'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="emis-card cursor-pointer p-5 text-left transition hover:opacity-95"
        >
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Graduates {stats.latestYearRange ? `(${stats.latestYearRange})` : ''}</span>
            <AwardIcon className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading
              ? '—'
              : stats.reportingSchools > 0
                ? stats.latestTotalGraduates.toLocaleString()
                : '—'}
          </p>
          <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {stats.reportingSchools > 0
              ? stats.cumulativeGraduates !== stats.latestTotalGraduates
                ? `${stats.latestMaleGraduates.toLocaleString()} M · ${stats.latestFemaleGraduates.toLocaleString()} F (${stats.cumulativeGraduates.toLocaleString()} cumulative)`
                : `${stats.latestMaleGraduates.toLocaleString()} M · ${stats.latestFemaleGraduates.toLocaleString()} F`
              : 'Latest year per institution'}
          </p>
        </button>
      </section>

      {/* Row 3: Country Breakdown & Student Gender / Yearly Totals */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="emis-card p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Institutions by Country
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('directory')}
              className="cursor-pointer text-xs font-semibold hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              Open Directory
            </button>
          </div>

          {loading ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Loading distribution...
            </p>
          ) : stats.byCountry.length === 0 ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              No institutions registered yet.
            </p>
          ) : (
            <ul className="space-y-3">
              {stats.byCountry.map((item) => {
                const widthPct = Math.max(8, Math.round((item.count / maxCountryCount) * 100))
                return (
                  <li key={item.country} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {item.country}
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>
                        {item.count} {item.count === 1 ? 'school' : 'schools'}
                      </span>
                    </div>
                    <div
                      className="h-2.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-card-muted)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="emis-card p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Student Demographics
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="cursor-pointer text-xs font-semibold hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              Open Students
            </button>
          </div>

          {loading ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Loading demographics...
            </p>
          ) : stats.reportingSchools === 0 ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              No annual student records entered yet. Add counts in the <strong>Students</strong>{' '}
              tab.
            </p>
          ) : (
            <div className="space-y-5">
              {/* Enrolled Gender Split */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Enrolled ({stats.latestYearRange})
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {stats.studentMalePct}% M · {stats.studentFemalePct}% F
                  </span>
                </div>
                <div
                  className="flex h-3 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-card-muted)' }}
                >
                  <div
                    style={{
                      width: `${stats.studentMalePct}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                  <div
                    style={{
                      width: `${stats.studentFemalePct}%`,
                      backgroundColor: '#0d9488',
                    }}
                  />
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {stats.maleStudents.toLocaleString()} Male ·{' '}
                  {stats.femaleStudents.toLocaleString()} Female
                </p>
              </div>

              {/* Graduates Gender Split */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Graduates ({stats.latestYearRange})
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {stats.latestTotalGraduates > 0
                      ? `${stats.gradMalePct}% M · ${stats.gradFemalePct}% F`
                      : 'No graduates recorded'}
                  </span>
                </div>
                {stats.latestTotalGraduates > 0 && (
                  <>
                    <div
                      className="flex h-3 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-card-muted)' }}
                    >
                      <div
                        style={{
                          width: `${stats.gradMalePct}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                      <div
                        style={{
                          width: `${stats.gradFemalePct}%`,
                          backgroundColor: '#0d9488',
                        }}
                      />
                    </div>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {stats.latestMaleGraduates.toLocaleString()} Male ·{' '}
                      {stats.latestFemaleGraduates.toLocaleString()} Female
                    </p>
                  </>
                )}
              </div>

              {/* Recent Years Compact Table */}
              {stats.recentYears.length > 0 && (
                <div
                  className="overflow-hidden rounded-xl border"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <table className="w-full text-left text-xs">
                    <thead
                      className="text-[10px] uppercase tracking-wider"
                      style={{
                        backgroundColor: 'var(--bg-table-head)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <tr>
                        <th className="px-3 py-2 font-semibold">Year</th>
                        <th className="px-3 py-2 font-semibold">Schools</th>
                        <th className="px-3 py-2 text-right font-semibold">Enrolled</th>
                        <th className="px-3 py-2 text-right font-semibold">Graduated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.recentYears.map((yr) => (
                        <tr
                          key={yr.year}
                          className="border-t"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <td className="px-3 py-2 font-bold" style={{ color: 'var(--text-primary)' }}>
                            {yr.year}
                          </td>
                          <td className="px-3 py-2" style={{ color: 'var(--text-secondary)' }}>
                            {yr.schools}
                          </td>
                          <td
                            className="px-3 py-2 text-right font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {yr.students.toLocaleString()}
                          </td>
                          <td
                            className="px-3 py-2 text-right font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {yr.graduates.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Row 4: Faculty Mix & Institution Snapshot */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="emis-card p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Faculty Employment Mix
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('teachers')}
              className="cursor-pointer text-xs font-semibold hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              View Teachers
            </button>
          </div>

          {loading ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Loading faculty mix...
            </p>
          ) : teachers.length === 0 ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              No faculty members recorded yet.
            </p>
          ) : (
            <div className="space-y-3.5">
              {(['full_time', 'adjunct', 'missionary'] as EmploymentType[]).map((type) => {
                const count = stats.employmentCounts[type]
                const pct = Math.round((count / teachers.length) * 100)
                return (
                  <div key={type} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {EMPLOYMENT_TYPE_LABELS[type]}
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div
                      className="h-2.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-card-muted)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor:
                            type === 'full_time'
                              ? 'var(--accent)'
                              : type === 'adjunct'
                                ? '#0d9488'
                                : '#6366f1',
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="emis-card p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Institution Snapshot
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('directory')}
              className="cursor-pointer text-xs font-semibold hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              View all ({institutions.length})
            </button>
          </div>

          {loading ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Loading institutions...
            </p>
          ) : stats.snapshot.length === 0 ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              No institutions added yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {stats.snapshot.map(
                ({ inst, programmes: progCount, teachers: tCount, latestStat }) => {
                  const logoSrc = getLogoUrl(inst.logo_path)
                  return (
                    <li key={inst.institution_id}>
                      <button
                        type="button"
                        onClick={() => onOpenInstitution(inst.institution_id)}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left transition hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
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

                        <div className="min-w-0 flex-1">
                          <p
                            className="truncate text-sm font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {inst.name}
                          </p>
                          <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {inst.country} · {progCount} prog · {tCount} staff
                          </p>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                            {latestStat ? latestStat.total_students.toLocaleString() : '—'}
                          </p>
                          <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {latestStat ? `${latestStat.academic_year} enrolled` : 'No stats'}
                          </p>
                        </div>
                      </button>
                    </li>
                  )
                }
              )}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}