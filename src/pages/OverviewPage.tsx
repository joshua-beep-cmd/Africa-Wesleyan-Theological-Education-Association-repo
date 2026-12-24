import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  ArrowUpRightIcon,
  AwardIcon,
  BookIcon,
  BuildingIcon,
  ShieldUserIcon,
  UsersIcon,
} from '../components/Icons'
import Tooltip from '../components/Tooltip'
import { isMissingPhotoColumnError, type NavSection } from '../lib/types'

type OverviewStats = {
  institutions: number
  countries: number
  institutionsWithEmail: number
  programmes: number
  programmesWithFees: number
  leaders: number
  leadersWithPhoto: number
  accreditations: number
  teachers: number
  teacherLinks: number
  photoColumnMissing: boolean
}

const emptyStats: OverviewStats = {
  institutions: 0,
  countries: 0,
  institutionsWithEmail: 0,
  programmes: 0,
  programmesWithFees: 0,
  leaders: 0,
  leadersWithPhoto: 0,
  accreditations: 0,
  teachers: 0,
  teacherLinks: 0,
  photoColumnMissing: false,
}

export default function OverviewPage({
  role,
  onNavigate,
}: {
  role: string | null
  onNavigate: (tab: NavSection) => void
}) {
  const canEdit = role === 'admin' || role === 'editor'
  const [stats, setStats] = useState<OverviewStats>(emptyStats)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function fetchOverview() {
      const [instRes, progRes, accRes, teacherRes, tpRes, leaderRes] = await Promise.all([
        supabase.from('institutions').select('institution_id, country, email'),
        supabase.from('programmes').select('programme_id, tuition_fee'),
        supabase.from('accreditations').select('accreditation_id', { count: 'exact', head: true }),
        supabase.from('teachers').select('teacher_id', { count: 'exact', head: true }),
        supabase.from('teacher_programmes').select('teacher_id', { count: 'exact', head: true }),
        supabase.from('institution_leaders').select('leader_id, persons(photo_path)'),
      ])

      if (!active) return

      let photoColumnMissing = false
      let leaderCount 
      let leadersWithPhoto = 0

      if (leaderRes.error) {
        if (isMissingPhotoColumnError(leaderRes.error.message)) {
          photoColumnMissing = true
          const fallback = await supabase
            .from('institution_leaders')
            .select('leader_id', { count: 'exact', head: true })
          if (!active) return
          if (fallback.error) {
            setError(fallback.error.message)
            setLoading(false)
            return
          }
          leaderCount = fallback.count ?? 0
        } else {
          setError(leaderRes.error.message)
          setLoading(false)
          return
        }
      } else {
        const rows = leaderRes.data ?? []
        leaderCount = rows.length
        leadersWithPhoto = rows.filter((r) => {
          const p = Array.isArray(r.persons) ? r.persons[0] : r.persons
          return Boolean(p?.photo_path)
        }).length
      }

      const firstError =
        instRes.error ?? progRes.error ?? accRes.error ?? teacherRes.error ?? tpRes.error
      if (firstError) {
        setError(firstError.message)
        setLoading(false)
        return
      }

      const instRows = instRes.data ?? []
      const progRows = progRes.data ?? []
      const countries = new Set(instRows.map((i) => i.country.trim().toLowerCase())).size
      const institutionsWithEmail = instRows.filter((i) => Boolean(i.email)).length
      const programmesWithFees = progRows.filter((p) => p.tuition_fee !== null).length

      setStats({
        institutions: instRows.length,
        countries,
        institutionsWithEmail,
        programmes: progRows.length,
        programmesWithFees,
        leaders: leaderCount,
        leadersWithPhoto,
        accreditations: accRes.count ?? 0,
        teachers: teacherRes.count ?? 0,
        teacherLinks: tpRes.count ?? 0,
        photoColumnMissing,
      })
      setLoading(false)
    }

    fetchOverview()
    return () => {
      active = false
    }
  }, [])

  const emailPct =
    stats.institutions > 0 ? Math.round((stats.institutionsWithEmail / stats.institutions) * 100) : 0
  const feePct =
    stats.programmes > 0 ? Math.round((stats.programmesWithFees / stats.programmes) * 100) : 0
  const photoPct =
    stats.leaders > 0 ? Math.round((stats.leadersWithPhoto / stats.leaders) * 100) : 0

  const chartItems: Array<{ label: string; count: number; target: NavSection }> = [
    { label: 'Schools', count: stats.institutions, target: 'directory' },
    { label: 'Courses', count: stats.programmes, target: 'programmes' },
    { label: 'Leaders', count: stats.leaders, target: 'leaders' },
    { label: 'Accred.', count: stats.accreditations, target: 'accreditations' },
    { label: 'Teachers', count: stats.teachers, target: 'teachers' },
    { label: 'Links', count: stats.teacherLinks, target: 'teachers' },
  ]
  const maxCount = Math.max(1, ...chartItems.map((c) => c.count))

  const quickLinks: Array<{
    tab: NavSection
    title: string
    desc: string
    count: number
    icon: typeof BuildingIcon
  }> = [
    {
      tab: 'directory',
      title: 'Directory',
      desc: 'Browse, filter, and edit registered schools.',
      count: stats.institutions,
      icon: BuildingIcon,
    },
    {
      tab: 'programmes',
      title: 'Programmes',
      desc: 'Academic catalog, durations, and tuition fees.',
      count: stats.programmes,
      icon: BookIcon,
    },
    {
      tab: 'leaders',
      title: 'Leaders',
      desc: 'Principals, deans, and uploaded staff photos.',
      count: stats.leaders,
      icon: ShieldUserIcon,
    },
    {
      tab: 'accreditations',
      title: 'Accreditations',
      desc: 'Institution-level and programme-level awards.',
      count: stats.accreditations,
      icon: AwardIcon,
    },
    {
      tab: 'teachers',
      title: 'Teachers',
      desc: 'Faculty directory and course assignments.',
      count: stats.teachers,
      icon: UsersIcon,
    },
  ]

  return (
    <div className="space-y-6">
      {error && <div className="emis-alert-error">{error}</div>}
      {stats.photoColumnMissing && (
        <div className="emis-alert-info">
          Run <strong>003_leader_photos.sql</strong> in Supabase SQL Editor to enable leader photo
          uploads.
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_270px]">
        <div className="space-y-5">
          {/* 3-Card Bento Row */}
          <div className="grid gap-4 md:grid-cols-3">
            <button
              type="button"
              onClick={() => onNavigate('directory')}
              className="cursor-pointer rounded-3xl border p-5 text-left transition hover:-translate-y-0.5"
              style={{
                backgroundColor: 'var(--bg-card-muted)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div
                className="flex items-center justify-between text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span>Institutions</span>
                <BuildingIcon className="h-4 w-4" />
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span
                  className="text-4xl font-bold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {loading ? '—' : stats.institutions}
                </span>
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  in {stats.countries} {stats.countries === 1 ? 'country' : 'countries'}
                </span>
              </div>

              <div className="mt-5 flex gap-1.5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <span
                    key={i}
                    className="h-6 flex-1 rounded-full"
                    style={{
                      backgroundColor:
                        i < Math.min(8, stats.institutions)
                          ? 'var(--accent)'
                          : 'var(--border-subtle)',
                    }}
                  />
                ))}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('leaders')}
              className="cursor-pointer rounded-3xl p-5 text-left transition hover:-translate-y-0.5"
              style={{ backgroundColor: 'var(--accent-soft)' }}
            >
              <div
                className="flex items-center justify-between text-xs font-semibold"
                style={{ color: 'var(--accent-soft-muted)' }}
              >
                <span>Leaders & Photos</span>
                <ShieldUserIcon className="h-4 w-4" />
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span
                  className="text-4xl font-bold tracking-tight"
                  style={{ color: 'var(--accent-soft-text)' }}
                >
                  {loading ? '—' : stats.leaders}
                </span>
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {photoPct}% w/ photo
                </span>
              </div>

              <div className="mt-5 flex gap-1.5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <span
                    key={i}
                    className="h-6 flex-1 rounded-full"
                    style={{
                      backgroundColor:
                        i < Math.round((photoPct / 100) * 8)
                          ? 'var(--accent)'
                          : 'var(--accent-bar-empty)',
                    }}
                  />
                ))}
              </div>
            </button>

            <div
              className="flex flex-col justify-between rounded-3xl p-5"
              style={{
                backgroundColor: 'var(--feature-bg)',
                color: 'var(--feature-text)',
              }}
            >
              <div>
                <p className="text-base font-semibold leading-snug">
                  Data Completeness Check
                </p>
                <div className="mt-3 space-y-2 text-xs" style={{ color: 'var(--feature-muted)' }}>
                  <div className="flex justify-between">
                    <span>Schools w/ email</span>
                    <strong style={{ color: 'var(--feature-text)' }}>{emailPct}%</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Programmes w/ tuition</span>
                    <strong style={{ color: 'var(--feature-text)' }}>{feePct}%</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Leaders w/ photo</span>
                    <strong style={{ color: 'var(--feature-text)' }}>{photoPct}%</strong>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(canEdit ? 'leaders' : 'directory')}
                className="mt-5 w-full cursor-pointer rounded-full py-2 text-xs font-semibold transition hover:opacity-90"
                style={{
                  backgroundColor: 'var(--feature-btn-bg)',
                  color: 'var(--feature-btn-text)',
                }}
              >
                {canEdit ? 'Manage Leaders →' : 'Open Directory →'}
              </button>
            </div>
          </div>

          {/* Live Database Record Counts Chart */}
          <div className="emis-card p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Live Database Records
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Click any bar to jump straight to that table.
                </p>
              </div>
              <span
                className="rounded-full px-3 py-1 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--badge-bg)',
                  color: 'var(--badge-text)',
                }}
              >
                {chartItems.reduce((sum, item) => sum + item.count, 0)} total rows
              </span>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-4 sm:grid-cols-6">
              {chartItems.map((item) => {
                const heightPct = item.count > 0 ? Math.max(10, Math.round((item.count / maxCount) * 100)) : 4
                return (
                  <Tooltip key={item.label} label={`Open ${item.label}: ${item.count}`} side="top">
                    <button
                      type="button"
                      onClick={() => onNavigate(item.target)}
                      className="flex w-full cursor-pointer flex-col items-center gap-2 focus:outline-none"
                    >
                      <span
                        className="text-xs font-bold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {loading ? '—' : item.count}
                      </span>
                      <div
                        className="flex h-36 w-9 flex-col justify-end overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--bg-card-muted)' }}
                      >
                        <div
                          style={{
                            height: `${heightPct}%`,
                            backgroundColor: item.count > 0 ? 'var(--accent)' : 'var(--border-subtle)',
                          }}
                          className="w-full rounded-full transition-all duration-300"
                        />
                      </div>
                      <span
                        className="text-[11px] font-medium"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {item.label}
                      </span>
                    </button>
                  </Tooltip>
                )
              })}
            </div>
          </div>
        </div>

        {/* Right Quick-Links Rail */}
        <aside className="space-y-3">
          {quickLinks.map((item) => {
            const Icon = item.icon
            return (
              <Tooltip key={item.tab} label={`Go to ${item.title}`} side="left">
                <button
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className="emis-card flex w-full cursor-pointer items-start justify-between gap-3 p-4 text-left transition hover:-translate-y-0.5"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: 'var(--badge-bg)',
                        color: 'var(--badge-text)',
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {item.title}{' '}
                        <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                          ({loading ? '—' : item.count})
                        </span>
                      </p>
                      <p
                        className="mt-0.5 text-[11px] leading-relaxed"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {item.desc}
                      </p>
                    </div>
                  </div>
                  <ArrowUpRightIcon className="mt-1 h-4 w-4 shrink-0 text-blue-500" />
                </button>
              </Tooltip>
            )
          })}
        </aside>
      </div>
    </div>
  )
}