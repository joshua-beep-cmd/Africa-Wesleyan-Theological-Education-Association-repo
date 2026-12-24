import { useEffect, useState, type ComponentType } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import type { NavSection, ThemeMode } from './lib/types'
import {
  AwardIcon,
  BookIcon,
  BuildingIcon,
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
import ProgrammesPage from './pages/ProgrammesPage'
import LeadersPage from './pages/LeadersPage'
import AccreditationsPage from './pages/AccreditationsPage'
import TeachersPage from './pages/TeachersPage'
import UsersPage from './pages/UsersPage'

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
]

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
  const [activeNav, setActiveNav] = useState<NavSection>('overview')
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

  const userInitial = (session.user.email ?? 'U').charAt(0).toUpperCase()
  const visibleNavItems =
  role === 'admin'
    ? [...NAV_ITEMS, { id: 'users' as NavSection, label: 'Users & Roles', icon: UserCogIcon }]
    : NAV_ITEMS

  return (
    <div className="min-h-screen p-3 sm:p-5" style={{ backgroundColor: 'var(--bg-frame)' }}>
      <div
        className="mx-auto flex min-h-[calc(100vh-2.5rem)] max-w-360 rounded-[28px] shadow-2xl"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        {/* Slim Dark Icon Rail (z-30 & no overflow-hidden so tooltips never clip) */}
        <aside
          className="relative z-30 flex w-16 shrink-0 flex-col items-center justify-between rounded-l-[28px] border-r py-5"
          style={{
            backgroundColor: 'var(--rail-bg)',
            borderColor: 'var(--rail-border)',
          }}
        >
          <div className="flex flex-col items-center gap-6">
            <Tooltip label="School EMIS — Overview" side="right">
              <button
                type="button"
                onClick={() => setActiveNav('overview')}
                aria-label="School EMIS Overview"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border text-sm font-bold transition"
                style={{
                  borderColor: 'var(--rail-border)',
                  backgroundColor: 'var(--rail-hover)',
                  color: '#60a5fa',
                }}
              >
                SE
              </button>
            </Tooltip>

            <nav aria-label="Primary navigation" className="flex flex-col items-center gap-2">
              {visibleNavItems.map((item) => {
                const Icon = item.icon
                const isActive = activeNav === item.id
                return (
                  <Tooltip key={item.id} label={item.label} side="right">
                    <button
                      type="button"
                      onClick={() => setActiveNav(item.id)}
                      aria-label={item.label}
                      aria-current={isActive ? 'page' : undefined}
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition"
                      style={{
                        backgroundColor: isActive ? 'var(--rail-active)' : 'transparent',
                        color: isActive ? 'var(--rail-active-text)' : 'var(--rail-icon)',
                      }}
                    >
                      <Icon className="h-5 w-5" />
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
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition hover:opacity-80"
                style={{ color: 'var(--rail-icon)' }}
              >
                <LogOutIcon className="h-4 w-4" />
              </button>
            </Tooltip>

            <Tooltip
              label={`${session.user.email ?? 'User'} (${role ?? 'loading'})`}
              side="right"
            >
              <div
                tabIndex={0}
                className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold"
                style={{ backgroundColor: '#60a5fa', color: '#020617' }}
              >
                {userInitial}
              </div>
            </Tooltip>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="min-w-0 flex-1 rounded-r-[28px] p-5 sm:p-8">
          {/* Unified Header */}
          <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <h1
                className="text-2xl font-bold tracking-tight sm:text-3xl"
                style={{ color: 'var(--text-primary)' }}
              >
                Managing{' '}
                <span style={{ color: 'var(--text-muted)' }}>Your Schools</span> and{' '}
                <span
                  className="inline-block rounded-lg px-2 py-0.5"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-soft-text)',
                  }}
                >
                  Data
                </span>
              </h1>
              <p className="mt-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                {session.user.email} · Role:{' '}
                <span className="font-semibold uppercase" style={{ color: 'var(--accent)' }}>
                  {role ?? '...'}
                </span>
              </p>
            </div>

            {/* Right Utility Icon Group with Hover Tooltips */}
            <div className="flex items-center gap-2.5">
              <Tooltip label="Refresh current view" side="bottom" align="end">
                <button
                  type="button"
                  onClick={() => setRefreshKey((k) => k + 1)}
                  aria-label="Refresh current view"
                  className="emis-btn-secondary h-10 w-10 p-0"
                >
                  <RefreshIcon className="h-4 w-4" />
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
                  className="emis-btn-secondary h-10 w-10 p-0"
                >
                  {theme === 'dark' ? (
                    <SunIcon className="h-4 w-4" />
                  ) : (
                    <MoonIcon className="h-4 w-4" />
                  )}
                </button>
              </Tooltip>

              <Tooltip label="Sign out" side="bottom" align="end">
                <button
                  type="button"
                  onClick={() => supabase.auth.signOut()}
                  aria-label="Sign out"
                  className="emis-btn-secondary h-10 w-10 p-0"
                >
                  <LogOutIcon className="h-4 w-4" />
                </button>
              </Tooltip>
            </div>
          </header>

          {/* Working Horizontal Pill Tabs (synced with left rail) */}
          <nav aria-label="Section tabs" className="mb-6 flex flex-wrap items-center gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = activeNav === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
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
            <OverviewPage key={refreshKey} role={role} onNavigate={setActiveNav} />
          )}
          {activeNav === 'directory' && <InstitutionsPage key={refreshKey} role={role} />}
          {activeNav === 'programmes' && <ProgrammesPage key={refreshKey} role={role} />}
          {activeNav === 'leaders' && <LeadersPage key={refreshKey} role={role} />}
          {activeNav === 'accreditations' && <AccreditationsPage key={refreshKey} role={role} />}
          {activeNav === 'teachers' && <TeachersPage key={refreshKey} role={role} />}
          {activeNav === 'users' && role === 'admin' && (
  <UsersPage key={refreshKey} currentUserId={session.user.id} />
)}
{activeNav === 'users' && role !== 'admin' && (
  <OverviewPage key={refreshKey} role={role} onNavigate={setActiveNav} />
)}
        </main>
      </div>
    </div>
  )
}