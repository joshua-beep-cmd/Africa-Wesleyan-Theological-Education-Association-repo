import { useState, type SyntheticEvent } from 'react'
import { supabase } from '../lib/supabase'
import type { ThemeMode } from '../lib/types'
import { MoonIcon, SunIcon } from '../components/Icons'
import Tooltip from '../components/Tooltip'

export default function LoginPage({
  theme,
  onToggleTheme,
}: {
  theme: ThemeMode
  onToggleTheme: () => void
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    setLoading(false)
  }

  return (
    <main
      className="relative flex min-h-screen items-center justify-center p-6"
      style={{ backgroundColor: 'var(--bg-frame)' }}
    >
      <div className="fixed right-5 top-5 z-20">
        <Tooltip
          label={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
          side="bottom"
          align="end"
        >
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border shadow-sm transition"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {theme === 'dark' ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
          </button>
        </Tooltip>
      </div>

      <div className="emis-card w-full max-w-md p-8 shadow-xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src="/wesleyan-logo.jpeg"
            alt="African Wesleyan Theological Education Association"
            className="mb-3 h-14 w-14 rounded-2xl border bg-white object-contain p-1.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <h1
            className="text-lg font-bold leading-snug tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            African Wesleyan Theological Education Association
          </h1>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            Sign in with your staff account
          </p>
        </div>

        {error && <div className="emis-alert-error mb-4">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@institution.edu"
              className="emis-input"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="emis-input"
            />
          </div>

          <button type="submit" disabled={loading} className="emis-btn-primary mt-2 w-full py-2.5">
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  )
}