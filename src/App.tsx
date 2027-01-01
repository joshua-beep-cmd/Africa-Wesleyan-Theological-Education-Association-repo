import { useEffect, useState, type ComponentType } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import type { NavSection, ThemeMode } from './lib/types'
import {
  AwardIcon,
  BookIcon,
  BuildingIcon,
  FileTextIcon,
  GraduationCapIcon,
  GridIcon,
  LogOutIcon,
  MoonIcon,
  RefreshIcon,
  ShieldUserIcon,
  SunIcon,
  UserCogIcon,
  UsersIcon,
} from './components/Icons'
import Tooltip from './components/Tooltip'
import LoginPage from './pages/LoginPage'
import OverviewPage from './pages/OverviewPage'
import InstitutionsPage from './pages/InstitutionsPage'
import InstitutionDetailPage from './pages/InstitutionDetailPage'
import ProgrammesPage from './pages/ProgrammesPage'
import ProgrammeDetailPage from './pages/ProgrammeDetailPage'
import LeadersPage from './pages/LeadersPage'
import AccreditationsPage from './pages/AccreditationsPage'
import TeachersPage from './pages/TeachersPage'
import StudentsPage from './pages/StudentsPage'
import ReportsPage from './pages/ReportsPage'
import UsersPage from './pages/UsersPage'

const BRAND_NAME = 'African Wesleyan Theological Education Association'

const NAV_ITEMS: Array<{
  id: NavSection
  label: string
  icon: ComponentType<{ className?: string }>
}> = [
  { id: 'overview', label: 'Overview', icon: GridIcon },
  { id: 'directory', label: 'Directory', icon: BuildingIcon },
  { id: 'programmes', label: 'Programmes', icon: BookIcon },
  { id: 'leaders', label: 'Leaders', icon: ShieldUserIcon },
  { id: 'accreditations', label: 'Accreditations', icon: AwardIcon },
  { id: 'teachers', label: 'Teachers', icon: UsersIcon },
  { id: 'students', label: 'Students', icon: GraduationCapIcon },
  { id: 'reports', label: 'Reports', icon: FileTextIcon },
]

type RouteState = {
  section: NavSection
  institutionId: string | null
  programmeId: string | null
}

const VALID_SECTIONS = new Set<NavSection>([
  'overview',
  'directory',
  'programmes',
  'leaders',
  'accreditations',
  'teachers',
  'students',
  'reports',
  'users',
])

function parseHash(hash: string): RouteState {
  const cleaned = hash.replace(/^#\/?/, '').trim()
  if (!cleaned) {
    return { section: 'overview', institutionId: null, programmeId: null }
  }

  const [first, second] = cleaned.split('/').filter(Boolean)
  let decodedId: string | null = null
  if (second) {
    try {
      decodedId = decodeURIComponent(second)
    } catch {
      decodedId = null
    }
  }

  if (first === 'institutions' && decodedId) {
    return { section: 'directory', institutionId: decodedId, programmeId: null }
  }
  if (first === 'programmes' && decodedId) {
    return { section: 'programmes', institutionId: null, programmeId: decodedId }
  }
  if (VALID_SECTIONS.has(first as NavSection)) {
    return { section: first as NavSection, institutionId: null, programmeId: null }
  }
  return { section: 'overview', institutionId: null, programmeId: null }
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('school-emis-theme')
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // ignore storage errors
  }
  return 'light'
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [role, setRole] = useState<string | null>(null)
  const [roleError, setRoleError] = useState<string | null>(null)
  const [route, setRoute] = useState<RouteState>(() => parseHash(window.location.hash))
  const [programmeReturnInstitutionId, setProgrammeReturnInstitutionId] = useState<string | null>(
    null
  )
  const [refreshKey, setRefreshKey] = useState(0)
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      window.localStorage.setItem('school-emis-theme', theme)
    } catch {
      // ignore storage errors
    }
  }, [theme])

  useEffect(() => {
    function handleHashChange() {
      const next = parseHash(window.location.hash)
      setRoute(next)
      if (!next.programmeId) {
        setProgrammeReturnInstitutionId(null)
      }
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  function navigateHash(nextHash: string) {
    const normalized = nextHash.startsWith('#') ? nextHash : `#${nextHash}`
    if (window.location.hash === normalized) {
      setRoute(parseHash(normalized))
      window.scrollTo({ top: 0 })
    } else {
      window.location.hash = normalized
    }
  }

  function navigateToSection(section: NavSection) {
    setProgrammeReturnInstitutionId(null)
    navigateHash(`#/${section}`)
  }

  function openInstitution(institutionId: string) {
    setProgrammeReturnInstitutionId(null)
    navigateHash(`#/institutions/${encodeURIComponent(institutionId)}`)
  }

  function openProgrammeFromList(programmeId: string) {
    setProgrammeReturnInstitutionId(null)
    navigateHash(`#/programmes/${encodeURIComponent(programmeId)}`)
  }

  function openProgrammeFromInstitution(programmeId: string) {
    setProgrammeReturnInstitutionId(route.institutionId)
    navigateHash(`#/programmes/${encodeURIComponent(programmeId)}`)
  }

  function handleProgrammeBack() {
    if (programmeReturnInstitutionId) {
      const targetId = programmeReturnInstitutionId
      setProgrammeReturnInstitutionId(null)
      navigateHash(`#/institutions/${encodeURIComponent(targetId)}`)
    } else {
      navigateHash('#/programmes')
    }
  }

  function toggleTheme() {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))
  }

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setAuthLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      if (!nextSession) {
        setRole(null)
        setRoleError(null)
      }
      setAuthLoading(false)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const userId = session?.user.id
    if (!userId) return

    let active = true
    async function loadRole() {
      const { data, error } = await supabase
        .from('profiles')
        .select('role')
        .eq('user_id', userId)
        .single()

      if (!active) return
      if (error) {
        setRole(null)
        setRoleError(error.message)
        return
      }
      setRoleError(null)
      setRole(data?.role ?? null)
    }

    loadRole()
    return () => {
      active = false
    }
  }, [session?.user.id])

  if (authLoading) {
    return (
      <main
        className="flex min-h-screen items-center justify-center p-6 text-sm"
        style={{ backgroundColor: 'var(--bg-frame)', color: 'var(--text-muted)' }}
      >
        Checking session...
      </main>
    )
  }

  if (!session) {
    return <LoginPage theme={theme} onToggleTheme={toggleTheme} />
  }

  const activeNav = route.section
  const userInitial = (session.user.email ?? 'U').charAt(0).toUpperCase()
  const visibleNavItems =
    role === 'admin'
      ? [...NAV_ITEMS, { id: 'users' as NavSection, label: 'Users & Roles', icon: UserCogIcon }]
      : NAV_ITEMS

  return (
    <div
      className="flex min-h-screen w-full"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Slim Dark Icon Rail (sticky so it stays pinned while scrolling; z-30 & no overflow-hidden so tooltips never clip) */}
      <aside
        className="no-print sticky top-0 z-30 flex h-screen w-20 shrink-0 flex-col items-center justify-between border-r py-5"
        style={{
          backgroundColor: 'var(--rail-bg)',
          borderColor: 'var(--rail-border)',
        }}
      >
        <div className="flex flex-col items-center gap-6">
          <Tooltip label={`${BRAND_NAME} — Overview`} side="right">
            <button
              type="button"
              onClick={() => navigateToSection('overview')}
              aria-label={`${BRAND_NAME} Overview`}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl bg-white p-1.5 shadow-sm transition hover:opacity-90"
            >
              <img
                src="/wesleyan-logo.jpeg"
                alt={BRAND_NAME}
                className="h-full w-full object-contain"
              />
            </button>
          </Tooltip>

          <nav aria-label="Primary navigation" className="flex flex-col items-center gap-2.5">
            {visibleNavItems.map((item) => {
              const Icon = item.icon
              const isActive = activeNav === item.id
              return (
                <Tooltip key={item.id} label={item.label} side="right">
                  <button
                    type="button"
                    onClick={() => navigateToSection(item.id)}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full transition"
                    style={{
                      backgroundColor: isActive ? 'var(--rail-active)' : 'transparent',
                      color: isActive ? 'var(--rail-active-text)' : 'var(--rail-icon)',
                    }}
                  >
                    <Icon className="h-6 w-6" />
                  </button>
                </Tooltip>
              )
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3">
          <Tooltip label="Sign out" side="right">
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              aria-label="Sign out"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full transition hover:opacity-80"
              style={{ color: 'var(--rail-icon)' }}
            >
              <LogOutIcon className="h-5 w-5" />
            </button>
          </Tooltip>

          <Tooltip
            label={`${session.user.email ?? 'User'} (${role ?? 'loading'})`}
            side="right"
          >
            <div
              tabIndex={0}
              className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold"
              style={{ backgroundColor: '#60a5fa', color: '#020617' }}
            >
              {userInitial}
            </div>
          </Tooltip>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="min-w-0 flex-1 p-5 sm:p-8">
        {/* Unified Header */}
        <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <h1
  className="text-xl font-bold leading-tight tracking-tight sm:text-2xl"
  style={{ color: 'var(--text-primary)' }}
>
  Africa Wesleyan Theological Education Association
</h1>
            <p className="mt-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              {session.user.email} · Role:{' '}
              <span className="font-semibold uppercase" style={{ color: 'var(--accent)' }}>
                {role ?? '...'}
              </span>
            </p>
          </div>

          {/* Right Utility Icon Group with Hover Tooltips */}
          <div className="no-print flex items-center gap-2.5">
            <Tooltip label="Refresh current view" side="bottom" align="end">
              <button
                type="button"
                onClick={() => setRefreshKey((k) => k + 1)}
                aria-label="Refresh current view"
                className="emis-btn-secondary h-11 w-11 p-0"
              >
                <RefreshIcon className="h-5 w-5" />
              </button>
            </Tooltip>

            <Tooltip
              label={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
              side="bottom"
              align="end"
            >
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                className="emis-btn-secondary h-11 w-11 p-0"
              >
                {theme === 'dark' ? (
                  <SunIcon className="h-5 w-5" />
                ) : (
                  <MoonIcon className="h-5 w-5" />
                )}
              </button>
            </Tooltip>

            <Tooltip label="Sign out" side="bottom" align="end">
              <button
                type="button"
                onClick={() => supabase.auth.signOut()}
                aria-label="Sign out"
                className="emis-btn-secondary h-11 w-11 p-0"
              >
                <LogOutIcon className="h-5 w-5" />
              </button>
            </Tooltip>
          </div>
        </header>

        {/* Working Horizontal Pill Tabs (synced with left rail) */}
        <nav aria-label="Section tabs" className="no-print mb-6 flex flex-wrap items-center gap-2">
          {visibleNavItems.map((item) => {
            const isActive = activeNav === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToSection(item.id)}
                className="cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold transition"
                style={{
                  backgroundColor: isActive ? 'var(--accent)' : 'var(--bg-card)',
                  color: isActive ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                  border: isActive ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                }}
              >
                {item.label}
              </button>
            )
          })}
        </nav>

        {roleError && <div className="emis-alert-error mb-5">Could not load role: {roleError}</div>}

        {activeNav === 'overview' && (
          <OverviewPage key={refreshKey} role={role} onNavigate={navigateToSection} onOpenInstitution={openInstitution} />
        )}
        {activeNav === 'directory' && !route.institutionId && (
          <InstitutionsPage key={refreshKey} role={role} onOpenInstitution={openInstitution} />
        )}
        {activeNav === 'directory' && route.institutionId && (
          <InstitutionDetailPage
            key={`${refreshKey}-${route.institutionId}`}
            institutionId={route.institutionId}
            role={role}
            onBack={() => navigateHash('#/directory')}
            onOpenProgramme={openProgrammeFromInstitution}
          />
        )}
        {activeNav === 'programmes' && !route.programmeId && (
          <ProgrammesPage key={refreshKey} role={role} onOpenProgramme={openProgrammeFromList} />
        )}
        {activeNav === 'programmes' && route.programmeId && (
          <ProgrammeDetailPage
            key={`${refreshKey}-${route.programmeId}`}
            programmeId={route.programmeId}
            role={role}
            backLabel={
              programmeReturnInstitutionId ? 'Back to Institution' : 'Back to Programmes'
            }
            onBack={handleProgrammeBack}
            onOpenInstitution={openInstitution}
          />
        )}
        {activeNav === 'leaders' && <LeadersPage key={refreshKey} role={role} />}
        {activeNav === 'accreditations' && <AccreditationsPage key={refreshKey} role={role} />}
        {activeNav === 'teachers' && <TeachersPage key={refreshKey} role={role} />}
        {activeNav === 'students' && (
          <StudentsPage key={refreshKey} role={role} onOpenInstitution={openInstitution} />
        )}
        {activeNav === 'reports' && (
  <ReportsPage
    key={refreshKey}
    onOpenInstitution={openInstitution}
    onOpenProgramme={openProgrammeFromList}
  />
)}
        {activeNav === 'users' && role === 'admin' && (
          <UsersPage key={refreshKey} currentUserId={session.user.id} />
        )}
        {activeNav === 'users' && role !== 'admin' && (
          <OverviewPage key={refreshKey} role={role} onNavigate={navigateToSection} onOpenInstitution={openInstitution} />
        )}
      </main>
    </div>
  )
}