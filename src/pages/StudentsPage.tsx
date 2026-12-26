import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import {
  createSignedLogoMap,
  getInitials,
  isMissingLogoColumnError,
  type InstitutionAnnualStat,
  type InstitutionOption,
} from '../lib/types'
import {
  ArrowUpRightIcon,
  AwardIcon,
  CloseIcon,
  GraduationCapIcon,
  PlusIcon,
} from '../components/Icons'

type InstitutionChoice = InstitutionOption & {
  logo_path?: string | null
}

type FormState = {
  institution_id: string
  academic_year: string
  male_students: string
  female_students: string
  male_graduates: string
  female_graduates: string
}

function defaultForm(defaultInstitutionId = ''): FormState {
  return {
    institution_id: defaultInstitutionId,
    academic_year: String(new Date().getFullYear()),
    male_students: '',
    female_students: '',
    male_graduates: '',
    female_graduates: '',
  }
}

function isMissingRelationError(message: string | undefined): boolean {
  if (!message) return false
  const lower = message.toLowerCase()
  return lower.includes('does not exist') || lower.includes('could not find the table')
}

function isDuplicateError(code: string | undefined, message: string | undefined): boolean {
  return code === '23505' || Boolean(message?.toLowerCase().includes('duplicate key'))
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim()
  if (trimmed === '') return 0
  if (!/^\d+$/.test(trimmed)) return null
  const num = Number(trimmed)
  if (!Number.isSafeInteger(num) || num < 0) return null
  return num
}

function formatYearRange(years: number[]): string {
  if (years.length === 0) return ''
  const min = Math.min(...years)
  const max = Math.max(...years)
  return min === max ? String(max) : `${min}–${max}`
}

async function fetchStudentsData(): Promise<{
  stats: InstitutionAnnualStat[]
  institutions: InstitutionChoice[]
  logoUrls: Record<string, string>
  statsTableMissing: boolean
  errorMessage: string | null
}> {
  let logoColumnMissing = false
  let institutions: InstitutionChoice[]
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
    institutions = (fallback.data as InstitutionChoice[]) ?? []
    instError = fallback.error?.message ?? null
  } else {
    institutions = (instWithLogo.data as InstitutionChoice[]) ?? []
    instError = instWithLogo.error?.message ?? null
  }

  const statsRes = await supabase
    .from('institution_annual_stats')
    .select(
      'stat_id, institution_id, academic_year, male_students, female_students, total_students, male_graduates, female_graduates, total_graduates'
    )
    .order('academic_year', { ascending: false })

  const statsTableMissing = Boolean(
    statsRes.error && isMissingRelationError(statsRes.error.message)
  )
  const stats = statsRes.error ? [] : ((statsRes.data as InstitutionAnnualStat[]) ?? [])

  const logoUrls = logoColumnMissing
    ? {}
    : await createSignedLogoMap(institutions.map((i) => i.logo_path))

  return {
    stats,
    institutions,
    logoUrls,
    statsTableMissing,
    errorMessage:
      instError ?? (!statsTableMissing ? (statsRes.error?.message ?? null) : null),
  }
}

export default function StudentsPage({
  role,
  onOpenInstitution,
}: {
  role: string | null
  onOpenInstitution: (institutionId: string) => void
}) {
  const canEdit = role === 'admin'
  const canDelete = role === 'admin'

  const [stats, setStats] = useState<InstitutionAnnualStat[]>([])
  const [institutions, setInstitutions] = useState<InstitutionChoice[]>([])
  const [logoUrls, setLogoUrls] = useState<Record<string, string>>({})
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({})
  const [statsTableMissing, setStatsTableMissing] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [institutionFilter, setInstitutionFilter] = useState('all')
  const [yearFilter, setYearFilter] = useState('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<InstitutionAnnualStat | null>(null)
  const [form, setForm] = useState<FormState>(() => defaultForm())
  const [saving, setSaving] = useState(false)

  async function loadData() {
    setLoading(true)
    setError(null)
    const result = await fetchStudentsData()
    if (result.errorMessage) {
      setError(result.errorMessage)
      setLoading(false)
      return
    }
    setStats(result.stats)
    setInstitutions(result.institutions)
    setLogoUrls(result.logoUrls)
    setStatsTableMissing(result.statsTableMissing)
    setBrokenLogos({})
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    async function init() {
      const result = await fetchStudentsData()
      if (!active) return
      if (result.errorMessage) {
        setError(result.errorMessage)
        setLoading(false)
        return
      }
      setStats(result.stats)
      setInstitutions(result.institutions)
      setLogoUrls(result.logoUrls)
      setStatsTableMissing(result.statsTableMissing)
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
        setForm(defaultForm())
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [modalOpen])

  const institutionById = useMemo(() => {
    const map = new Map<string, InstitutionChoice>()
    for (const inst of institutions) map.set(inst.institution_id, inst)
    return map
  }, [institutions])

  const availableYears = useMemo(() => {
    return Array.from(new Set(stats.map((s) => s.academic_year))).sort((a, b) => b - a)
  }, [stats])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()

    const byInstAndSearch = stats.filter((row) => {
      if (institutionFilter !== 'all' && row.institution_id !== institutionFilter) {
        return false
      }
      if (!q) return true
      const inst = institutionById.get(row.institution_id)
      return (
        (inst?.name ?? '').toLowerCase().includes(q) ||
        (inst?.country ?? '').toLowerCase().includes(q) ||
        String(row.academic_year).includes(q)
      )
    })

    let result: InstitutionAnnualStat[]
    if (yearFilter === 'latest') {
      const seen = new Set<string>()
      result = []
      // stats are already ordered academic_year DESC
      for (const row of byInstAndSearch) {
        if (seen.has(row.institution_id)) continue
        seen.add(row.institution_id)
        result.push(row)
      }
    } else if (yearFilter !== 'all') {
      result = byInstAndSearch.filter((row) => String(row.academic_year) === yearFilter)
    } else {
      result = byInstAndSearch
    }

    return [...result].sort((a, b) => {
      if (b.academic_year !== a.academic_year) return b.academic_year - a.academic_year
      const nameA = institutionById.get(a.institution_id)?.name ?? ''
      const nameB = institutionById.get(b.institution_id)?.name ?? ''
      return nameA.localeCompare(nameB)
    })
  }, [stats, institutionFilter, yearFilter, search, institutionById])

  const kpis = useMemo(() => {
    // Deduplicate to each institution's latest row inside the filtered set so headcount isn't double-counted
    const latestPerInst = new Map<string, InstitutionAnnualStat>()
    for (const row of filtered) {
      const existing = latestPerInst.get(row.institution_id)
      if (!existing || row.academic_year > existing.academic_year) {
        latestPerInst.set(row.institution_id, row)
      }
    }

    const latestRows = Array.from(latestPerInst.values())
    const enrolledYears = latestRows.map((r) => r.academic_year)
    const maleStudents = latestRows.reduce((sum, r) => sum + r.male_students, 0)
    const femaleStudents = latestRows.reduce((sum, r) => sum + r.female_students, 0)
    const totalStudents = maleStudents + femaleStudents
    const studentMalePct =
      totalStudents > 0 ? Math.round((maleStudents / totalStudents) * 100) : 0
    const studentFemalePct = totalStudents > 0 ? 100 - studentMalePct : 0

    // Graduates sum across all filtered rows when viewing "All Years", or exact rows otherwise
    const maleGraduates = filtered.reduce((sum, r) => sum + r.male_graduates, 0)
    const femaleGraduates = filtered.reduce((sum, r) => sum + r.female_graduates, 0)
    const totalGraduates = maleGraduates + femaleGraduates
    const gradMalePct =
      totalGraduates > 0 ? Math.round((maleGraduates / totalGraduates) * 100) : 0
    const gradFemalePct = totalGraduates > 0 ? 100 - gradMalePct : 0

    const distinctYearsInFiltered = Array.from(
      new Set(filtered.map((r) => r.academic_year))
    )

    return {
      reportingCount: latestRows.length,
      enrolledRange: formatYearRange(enrolledYears),
      enrolledLabel:
        yearFilter === 'all' && distinctYearsInFiltered.length > 1
          ? `Latest yr / school (${formatYearRange(enrolledYears)})`
          : formatYearRange(enrolledYears),
      graduatesLabel:
        yearFilter === 'all' && distinctYearsInFiltered.length > 1
          ? `Cumulative (${formatYearRange(distinctYearsInFiltered)})`
          : formatYearRange(distinctYearsInFiltered),
      maleStudents,
      femaleStudents,
      totalStudents,
      studentMalePct,
      studentFemalePct,
      maleGraduates,
      femaleGraduates,
      totalGraduates,
      gradMalePct,
      gradFemalePct,
    }
  }, [filtered, yearFilter])

  const yearlyTotals = useMemo(() => {
    const map = new Map<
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
    >()

    for (const row of stats) {
      const current = map.get(row.academic_year) ?? {
        year: row.academic_year,
        institutions: 0,
        maleStudents: 0,
        femaleStudents: 0,
        totalStudents: 0,
        maleGraduates: 0,
        femaleGraduates: 0,
        totalGraduates: 0,
      }
      current.institutions += 1
      current.maleStudents += row.male_students
      current.femaleStudents += row.female_students
      current.totalStudents += row.total_students
      current.maleGraduates += row.male_graduates
      current.femaleGraduates += row.female_graduates
      current.totalGraduates += row.total_graduates
      map.set(row.academic_year, current)
    }

    return Array.from(map.values()).sort((a, b) => b.year - a.year)
  }, [stats])

  function getLogoUrl(logoPath: string | null | undefined): string | null {
    if (!logoPath || brokenLogos[logoPath]) return null
    return logoUrls[logoPath] ?? null
  }

  function openNewModal() {
    setEditing(null)
    setForm(defaultForm(institutionFilter !== 'all' ? institutionFilter : ''))
    setError(null)
    setModalOpen(true)
  }

  function startEdit(row: InstitutionAnnualStat) {
    setEditing(row)
    setForm({
      institution_id: row.institution_id,
      academic_year: String(row.academic_year),
      male_students: String(row.male_students),
      female_students: String(row.female_students),
      male_graduates: String(row.male_graduates),
      female_graduates: String(row.female_graduates),
    })
    setError(null)
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setEditing(null)
    setForm(defaultForm())
  }

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!editing && !form.institution_id) {
      setError('Please select an institution.')
      return
    }

    const yearTrimmed = form.academic_year.trim()
    if (!/^\d{4}$/.test(yearTrimmed)) {
      setError('Academic year must be a 4-digit whole year (1900–2100).')
      return
    }
    const academicYear = Number(yearTrimmed)
    if (academicYear < 1900 || academicYear > 2100) {
      setError('Academic year must be between 1900 and 2100.')
      return
    }

    const maleStudents = parseNonNegativeInt(form.male_students)
    const femaleStudents = parseNonNegativeInt(form.female_students)
    const maleGraduates = parseNonNegativeInt(form.male_graduates)
    const femaleGraduates = parseNonNegativeInt(form.female_graduates)

    if (
      maleStudents === null ||
      femaleStudents === null ||
      maleGraduates === null ||
      femaleGraduates === null
    ) {
      setError('Student and graduate counts must be whole numbers of 0 or greater.')
      return
    }

    setSaving(true)
    setError(null)

    // Never include total_students or total_graduates — Postgres auto-computes both generated columns
    if (editing) {
      const { error: updErr } = await supabase
        .from('institution_annual_stats')
        .update({
          academic_year: academicYear,
          male_students: maleStudents,
          female_students: femaleStudents,
          male_graduates: maleGraduates,
          female_graduates: femaleGraduates,
        })
        .eq('stat_id', editing.stat_id)

      if (updErr) {
        setError(
          isDuplicateError(updErr.code, updErr.message)
            ? `A record for this institution in ${academicYear} already exists.`
            : updErr.message
        )
        setSaving(false)
        return
      }
    } else {
      const { error: insErr } = await supabase.from('institution_annual_stats').insert({
        institution_id: form.institution_id,
        academic_year: academicYear,
        male_students: maleStudents,
        female_students: femaleStudents,
        male_graduates: maleGraduates,
        female_graduates: femaleGraduates,
      })

      if (insErr) {
        setError(
          isDuplicateError(insErr.code, insErr.message)
            ? `A record for this institution in ${academicYear} already exists. Edit the existing row instead.`
            : insErr.message
        )
        setSaving(false)
        return
      }
    }

    setSaving(false)
    closeModal()
    await loadData()
  }

  async function handleDelete(row: InstitutionAnnualStat) {
    const instName = institutionById.get(row.institution_id)?.name ?? 'this institution'
    if (
      !window.confirm(
        `Delete the ${row.academic_year} student and graduation record for "${instName}"?`
      )
    ) {
      return
    }
    setError(null)
    const { error: delErr } = await supabase
      .from('institution_annual_stats')
      .delete()
      .eq('stat_id', row.stat_id)
    if (delErr) {
      setError(delErr.message)
      return
    }
    await loadData()
  }

  const previewMaleStudents = parseNonNegativeInt(form.male_students) ?? 0
  const previewFemaleStudents = parseNonNegativeInt(form.female_students) ?? 0
  const previewTotalStudents = previewMaleStudents + previewFemaleStudents

  const previewMaleGraduates = parseNonNegativeInt(form.male_graduates) ?? 0
  const previewFemaleGraduates = parseNonNegativeInt(form.female_graduates) ?? 0
  const previewTotalGraduates = previewMaleGraduates + previewFemaleGraduates

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Students & Graduations
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Annual institution-level enrollment and graduation totals · Male and female counts
            sum automatically
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openNewModal}
            disabled={statsTableMissing || institutions.length === 0}
            className="emis-btn-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PlusIcon className="h-4 w-4" />
            Add Annual Record
          </button>
        )}
      </div>

      {statsTableMissing && (
        <div className="emis-alert-info">
          Run <strong>004_institution_logos_courses_students.sql</strong> in your Supabase SQL
          Editor to enable annual student and graduation tracking.
        </div>
      )}

      {error && !modalOpen && <div className="emis-alert-error">{error}</div>}

      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="emis-card p-4">
          <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            Institutions Reporting
          </p>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading ? '—' : kpis.reportingCount}
            <span className="ml-1.5 text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
              / {institutions.length}
            </span>
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {filtered.length} annual {filtered.length === 1 ? 'record' : 'records'} shown
          </p>
        </div>

        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Enrolled Students</span>
            <GraduationCapIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading ? '—' : kpis.totalStudents.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {kpis.maleStudents.toLocaleString()} M · {kpis.femaleStudents.toLocaleString()} F
            {kpis.enrolledLabel ? ` · ${kpis.enrolledLabel}` : ''}
          </p>
        </div>

        <div className="emis-card p-4">
          <div
            className="flex items-center justify-between text-xs font-semibold"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Graduates</span>
            <AwardIcon className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {loading ? '—' : kpis.totalGraduates.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {kpis.maleGraduates.toLocaleString()} M · {kpis.femaleGraduates.toLocaleString()} F
            {kpis.graduatesLabel ? ` · ${kpis.graduatesLabel}` : ''}
          </p>
        </div>

        <div className="emis-card p-4">
          <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            Student Gender Split
          </p>
          {kpis.totalStudents > 0 ? (
            <>
              <p className="mt-2 text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                {kpis.studentMalePct}% M{' '}
                <span className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                  /
                </span>{' '}
                {kpis.studentFemalePct}% F
              </p>
              <div
                className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-card-muted)' }}
              >
                <div
                  style={{
                    width: `${kpis.studentMalePct}%`,
                    backgroundColor: 'var(--accent)',
                  }}
                />
                <div
                  style={{
                    width: `${kpis.studentFemalePct}%`,
                    backgroundColor: '#0d9488',
                  }}
                />
              </div>
              {kpis.totalGraduates > 0 && (
                <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Graduates: {kpis.gradMalePct}% M · {kpis.gradFemalePct}% F
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
              —
            </p>
          )}
        </div>
      </section>

      {/* Network Yearly Summary (only when viewing all institutions & multiple years exist) */}
      {!loading &&
        institutionFilter === 'all' &&
        yearFilter === 'all' &&
        yearlyTotals.length > 1 && (
          <section className="emis-card overflow-hidden p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Yearly Network Totals
                </h3>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Click a year row to filter the records table below.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead
                  className="text-[11px] uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--bg-table-head)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <tr>
                    <th className="rounded-l-xl px-4 py-2 font-semibold">Year</th>
                    <th className="px-4 py-2 font-semibold">Schools</th>
                    <th className="px-4 py-2 font-semibold">Enrolled (M / F)</th>
                    <th className="px-4 py-2 font-semibold">Total Students</th>
                    <th className="px-4 py-2 font-semibold">Graduated (M / F)</th>
                    <th className="rounded-r-xl px-4 py-2 text-right font-semibold">
                      Total Graduated
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {yearlyTotals.map((y) => (
                    <tr
                      key={y.year}
                      onClick={() => setYearFilter(String(y.year))}
                      className="cursor-pointer border-b transition last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.backgroundColor = 'var(--bg-table-hover)')
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.backgroundColor = 'transparent')
                      }
                    >
                      <td className="px-4 py-2.5 font-bold" style={{ color: 'var(--text-primary)' }}>
                        {y.year}
                      </td>
                      <td className="px-4 py-2.5" style={{ color: 'var(--text-secondary)' }}>
                        {y.institutions}
                      </td>
                      <td className="px-4 py-2.5" style={{ color: 'var(--text-secondary)' }}>
                        {y.maleStudents.toLocaleString()} M / {y.femaleStudents.toLocaleString()} F
                      </td>
                      <td
                        className="px-4 py-2.5 font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {y.totalStudents.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5" style={{ color: 'var(--text-secondary)' }}>
                        {y.maleGraduates.toLocaleString()} M / {y.femaleGraduates.toLocaleString()}{' '}
                        F
                      </td>
                      <td
                        className="px-4 py-2.5 text-right font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {y.totalGraduates.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

      {/* Main Records Table */}
      <div className="emis-card overflow-hidden p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Annual Records{' '}
              <span
                className="ml-1 rounded-full px-2 py-0.5 text-xs"
                style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
              >
                {filtered.length}
              </span>
            </span>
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

          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={institutionFilter}
              onChange={(e) => setInstitutionFilter(e.target.value)}
              className="emis-input py-1.5 text-xs sm:w-52"
            >
              <option value="all">All Institutions</option>
              {institutions.map((inst) => (
                <option key={inst.institution_id} value={inst.institution_id}>
                  {inst.name} ({inst.country})
                </option>
              ))}
            </select>

            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="emis-input py-1.5 text-xs sm:w-44"
            >
              <option value="all">All Years</option>
              {availableYears.length > 0 && (
                <option value="latest">Latest Year / School</option>
              )}
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr}
                </option>
              ))}
            </select>

            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search institution, year..."
              className="emis-input py-1.5 text-xs sm:w-52"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading student and graduation records...
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {statsTableMissing
              ? 'Student tracking table is not installed yet.'
              : stats.length === 0
                ? 'No annual student or graduation records entered yet. Click "Add Annual Record" to get started.'
                : 'No records match your current filter.'}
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
                  <th className="px-4 py-2.5 font-semibold">Year</th>
                  <th className="px-4 py-2.5 font-semibold">Enrolled (M / F)</th>
                  <th className="px-4 py-2.5 font-semibold">Gender Split</th>
                  <th className="px-4 py-2.5 font-semibold">Total Students</th>
                  <th className="px-4 py-2.5 font-semibold">Graduated (M / F)</th>
                  <th
                    className={`px-4 py-2.5 text-right font-semibold ${
                      canEdit || canDelete ? '' : 'rounded-r-xl'
                    }`}
                  >
                    Total Graduated
                  </th>
                  {(canEdit || canDelete) && (
                    <th className="rounded-r-xl px-4 py-2.5 text-right font-semibold">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const inst = institutionById.get(row.institution_id)
                  const instName = inst?.name ?? 'Unknown Institution'
                  const logoSrc = getLogoUrl(inst?.logo_path)
                  const malePct =
                    row.total_students > 0
                      ? Math.round((row.male_students / row.total_students) * 100)
                      : 0
                  const femalePct = row.total_students > 0 ? 100 - malePct : 0

                  return (
                    <tr
                      key={row.stat_id}
                      className="border-b transition last:border-b-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.backgroundColor = 'var(--bg-table-hover)')
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.backgroundColor = 'transparent')
                      }
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border text-xs font-bold"
                            style={{
                              backgroundColor: logoSrc ? '#ffffff' : 'var(--accent-soft)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--accent-soft-text)',
                            }}
                          >
                            {logoSrc ? (
                              <img
                                src={logoSrc}
                                alt={`${instName} logo`}
                                className="h-full w-full object-contain p-0.5"
                                onError={() => {
                                  const path = inst?.logo_path
                                  if (path) {
                                    setBrokenLogos((prev) => ({ ...prev, [path]: true }))
                                  }
                                }}
                              />
                            ) : (
                              getInitials(instName)
                            )}
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenInstitution(row.institution_id)}
                              className="inline-flex cursor-pointer items-center gap-1 text-left font-semibold hover:underline focus:underline focus:outline-none"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              <span className="truncate">{instName}</span>
                              <ArrowUpRightIcon className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                            </button>
                            {inst?.country && (
                              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {inst.country}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-bold" style={{ color: 'var(--text-primary)' }}>
                        {row.academic_year}
                      </td>

                      <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {row.male_students.toLocaleString()} M /{' '}
                        {row.female_students.toLocaleString()} F
                      </td>

                      <td className="px-4 py-3.5">
                        {row.total_students > 0 ? (
                          <div className="w-32 space-y-1">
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

                      {(canEdit || canDelete) && (
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <div className="flex justify-end gap-2">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => startEdit(row)}
                                className="emis-btn-secondary py-1 text-xs"
                              >
                                Edit
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(row)}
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

      {/* Add / Edit Annual Record Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop)' }}
          onClick={closeModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="students-modal-title"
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
                id="students-modal-title"
                className="text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {editing ? 'Edit Annual Record' : 'Add Annual Record'}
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

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Institution *
                  </label>
                  <select
                    required
                    disabled={Boolean(editing)}
                    value={form.institution_id}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, institution_id: e.target.value }))
                    }
                    className="emis-input disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="">Select institution...</option>
                    {institutions.map((inst) => (
                      <option key={inst.institution_id} value={inst.institution_id}>
                        {inst.name} ({inst.country})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Year *
                  </label>
                  <input
                    required
                    type="number"
                    min={1900}
                    max={2100}
                    step={1}
                    inputMode="numeric"
                    value={form.academic_year}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, academic_year: e.target.value }))
                    }
                    className="emis-input"
                  />
                </div>
              </div>

              {/* Enrollment Section */}
              <div
                className="space-y-3 rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    Enrolled Students
                  </p>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                  >
                    Total: {previewTotalStudents.toLocaleString()}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Male Students
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      placeholder="0"
                      value={form.male_students}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, male_students: e.target.value }))
                      }
                      className="emis-input"
                    />
                  </div>
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Female Students
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      placeholder="0"
                      value={form.female_students}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, female_students: e.target.value }))
                      }
                      className="emis-input"
                    />
                  </div>
                </div>
              </div>

              {/* Graduations Section */}
              <div
                className="space-y-3 rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    Graduates
                  </p>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--badge-text)' }}
                  >
                    Total: {previewTotalGraduates.toLocaleString()}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Male Graduates
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      placeholder="0"
                      value={form.male_graduates}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, male_graduates: e.target.value }))
                      }
                      className="emis-input"
                    />
                  </div>
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Female Graduates
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      placeholder="0"
                      value={form.female_graduates}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, female_graduates: e.target.value }))
                      }
                      className="emis-input"
                    />
                  </div>
                </div>
                {previewTotalStudents > 0 && previewTotalGraduates > previewTotalStudents && (
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Note: Graduates exceed enrolled students for this year—double-check if
                    unintended.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} className="emis-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="emis-btn-primary">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}