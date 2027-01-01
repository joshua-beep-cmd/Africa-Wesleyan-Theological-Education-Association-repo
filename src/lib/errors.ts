type ErrorLike = {
  message?: unknown
  code?: unknown
  details?: unknown
  hint?: unknown
  status?: unknown
  statusCode?: unknown
  name?: unknown
}

function asErrorLike(err: unknown): ErrorLike | null {
  if (typeof err === 'object' && err !== null) {
    return err as ErrorLike
  }
  return null
}

function formatFieldName(column: string): string {
  const cleaned = column.replace(/_id$/, '').replace(/_/g, ' ').trim()
  if (!cleaned) return 'A required field'
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}

function isTechnicalError(message: string): boolean {
  return /constraint|relation\s+"|column\s+"|violates|syntax error|pgrst|jwt|sql|schema cache|bucket|rls/i.test(
    message
  )
}

function getDuplicateMessage(combined: string): string {
  if (combined.includes('teacher_programmes')) {
    return 'This teacher is already assigned to that programme.'
  }
  if (combined.includes('institution_leaders')) {
    return 'This person already holds that leadership role at this institution.'
  }
  if (combined.includes('institution_annual_stats') || combined.includes('academic_year')) {
    return 'Annual figures for this institution and year already exist. Edit the existing entry instead.'
  }
  if (combined.includes('sustainability_programs')) {
    return 'A sustainability program with this name already exists for this institution.'
  }
  if (combined.includes('email')) {
    return 'That email address is already linked to another record.'
  }
  if (combined.includes('teachers')) {
    return 'This person is already listed as a teacher at this institution.'
  }
  if (combined.includes('institutions')) {
    return 'An institution with these details already exists.'
  }
  return 'A record with these details already exists. Check for duplicates and try again.'
}

/**
 * Converts Supabase / Postgres / Storage / Auth / network errors into clear user-facing copy.
 * Use an infinitive verb phrase for `action`, e.g. 'save this teacher' or 'upload the logo'.
 */
export function getErrorMessage(err: unknown, action = 'complete this action'): string {
  if (import.meta.env.DEV) {
    console.error(`[EMIS] Failed to ${action}:`, err)
  }

  const errLike = asErrorLike(err)
  const raw =
    typeof err === 'string'
      ? err.trim()
      : typeof errLike?.message === 'string'
        ? errLike.message.trim()
        : ''
  const details = typeof errLike?.details === 'string' ? errLike.details.trim() : ''
  const code = typeof errLike?.code === 'string' ? errLike.code : ''
  const name = typeof errLike?.name === 'string' ? errLike.name : ''
  const status =
    typeof errLike?.status === 'number'
      ? errLike.status
      : typeof errLike?.statusCode === 'number'
        ? errLike.statusCode
        : typeof errLike?.statusCode === 'string'
          ? Number(errLike.statusCode) || 0
          : 0

  const lower = raw.toLowerCase()
  const combined = `${lower} ${details.toLowerCase()}`

  // Network / timeout
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed')
  ) {
    return "Couldn't reach the server. Check your internet connection and try again."
  }
  if (name === 'AbortError' || lower.includes('timeout')) {
    return 'The request took too long and timed out. Please try again.'
  }

  // Auth & session
  if (code === 'PGRST301' || status === 401 || lower.includes('jwt expired')) {
    return 'Your session has expired. Please sign in again and retry.'
  }
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Double-check your details and try again.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address from your inbox before signing in.'
  }
  if (lower.includes('already registered') || lower.includes('already been registered')) {
    return 'An account with this email already exists. Try signing in instead.'
  }
  if (lower.includes('password should be at least')) {
    return 'Your password is too short. Please choose a stronger password.'
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts in a short time. Please wait a minute and try again.'
  }

  // Storage uploads
  if (lower.includes('bucket not found')) {
    return "File storage isn't configured yet. Contact an administrator."
  }
  if (
    status === 413 ||
    lower.includes('payload too large') ||
    lower.includes('exceeded the maximum allowed size')
  ) {
    return 'This file is too large. Upload a JPEG, PNG, or WebP image under 5 MB.'
  }
  if (lower.includes('mime type') || lower.includes('invalid file type')) {
    return 'Unsupported file format. Upload a JPEG, PNG, or WebP image.'
  }

  // Permissions / RLS
  if (
    code === '42501' ||
    status === 403 ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    return `You don't have permission to ${action}. Sign in with an admin account if you need access.`
  }

  // PostgreSQL & PostgREST errors
  if (code === '23505' || lower.includes('duplicate key')) {
    return getDuplicateMessage(combined)
  }
  if (code === '23503' || lower.includes('foreign key')) {
    if (
      combined.includes('still referenced') ||
      action.startsWith('delete') ||
      action.startsWith('remove')
    ) {
      return 'This record cannot be deleted because other records still depend on it. Remove the linked items first, then try again.'
    }
    return 'One of the selected records is no longer available. Refresh the page and try again.'
  }
  if (code === '23502' || lower.includes('not-null constraint')) {
    const colMatch = raw.match(/column "([^"]+)"/i)
    const field = colMatch?.[1] ? formatFieldName(colMatch[1]) : 'A required field'
    return `${field} is required. Fill it in and try again.`
  }
  if (code === '23514' || lower.includes('check constraint')) {
    return 'One or more values are outside the allowed range. Check counts, years, durations, and fees, then try again.'
  }
  if (code === '22P02') {
    return "One of the values entered isn't in a valid format. Check your numbers and selections, then try again."
  }
  if (code === '22003') {
    return 'One of the numbers entered is too large. Please check the value and try again.'
  }
  if (code === '22001') {
    return 'One of the fields is too long. Please shorten it and try again.'
  }
  if (code === 'PGRST116') {
    return 'This record could not be found. It may have been deleted — refresh the page to update the list.'
  }
  if (code === '42703' || code === 'PGRST204') {
    return "This database field isn't set up yet. Contact an administrator to apply the latest updates."
  }
  if (code === '42P01' || code === 'PGRST205') {
    return "This section isn't set up in the database yet. Contact an administrator to complete setup."
  }

  // Pass through friendly non-technical messages (e.g., thrown validation errors)
  if (raw && !isTechnicalError(raw)) {
    return raw
  }

  return `Something went wrong while trying to ${action}. Please try again.`
}

/**
 * Formats two-step saves where the main record succeeded but a linked update/upload failed.
 */
export function getPartialSaveMessage(
  savedLabel: string,
  failedAction: string,
  err: unknown
): string {
  const detail = getErrorMessage(err, failedAction)
  return `${savedLabel}, but we couldn't ${failedAction}. ${detail}`
}