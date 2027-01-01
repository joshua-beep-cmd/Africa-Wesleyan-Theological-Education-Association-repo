import { supabase } from './supabase'

export type NavSection =
  | 'overview'
  | 'directory'
  | 'programmes'
  | 'leaders'
  | 'accreditations'
  | 'teachers'
  | 'students'
  | 'reports'
  | 'users'

export type AppRole = 'admin' | 'viewer'

export const APP_ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Admin',
  viewer: 'Viewer',
}
export type DeliveryMode = 'onsite' | 'online' | 'distance' | 'hybrid'

export const DELIVERY_MODE_OPTIONS: DeliveryMode[] = [
  'onsite',
  'online',
  'distance',
  'hybrid',
]

export const DELIVERY_MODE_LABELS: Record<DeliveryMode, string> = {
  onsite: 'Onsite',
  online: 'Online',
  distance: 'Distance',
  hybrid: 'Hybrid',
}
export type ThemeMode = 'light' | 'dark'

export type LeaderRole =
  | 'principal'
  | 'chancellor'
  | 'vice_chancellor'
  | 'rector'
  | 'academic_dean'
  | 'student_dean'

export type EmploymentType = 'full_time' | 'adjunct' | 'missionary'

export const LEADER_ROLE_LABELS: Record<LeaderRole, string> = {
  principal: 'Principal',
  chancellor: 'Chancellor',
  vice_chancellor: 'Vice Chancellor',
  rector: 'Rector',
  academic_dean: 'Academic Dean',
  student_dean: 'Student Dean',
}

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: 'Full-Time',
  adjunct: 'Adjunct',
  missionary: 'Missionary',
}

export type Institution = {
  institution_id: string
  name: string
  country: string
  state: string | null
  governing_body: string | null // keep temporarily until legacy column is dropped
  governing_bodies?: string[]
  official_phone: string | null
  email: string | null
  po_box: string | null
  logo_path?: string | null
}

export type InstitutionOption = {
  institution_id: string
  name: string
  country: string
}

export type ProgrammeOption = {
  programme_id: string
  institution_id: string
  name: string
}

export type PersonRow = {
  person_id: string
  full_name: string
  highest_qualification: string | null
  qualifications?: string[] | null
  email: string | null
  phone: string | null
  photo_path?: string | null
}

export type CourseRow = {
  course_id: string
  institution_id: string
  code: string
  name: string
}

export type ProgrammeCourseRow = {
  programme_id: string
  course_id: string
  institution_id: string
  semester: number
  courses?: CourseRow | CourseRow[] | null
}

export type InstitutionAnnualStat = {
  stat_id: string
  institution_id: string
  academic_year: number
  male_students: number
  female_students: number
  total_students: number
  male_graduates: number
  female_graduates: number
  total_graduates: number
  institutions?: { name: string; country: string } | { name: string; country: string }[] | null
}

export function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null
  return Array.isArray(val) ? (val[0] ?? null) : val
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export const ALLOWED_PHOTO_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024

export function validatePhotoFile(file: File): string | null {
  if (!ALLOWED_PHOTO_TYPES[file.type]) {
    return 'Please upload a JPEG, PNG, or WebP image (SVGs are not allowed).'
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return 'Image must be 5 MB or smaller.'
  }
  return null
}

export function getGoverningBodies(
  inst: Pick<Institution, 'governing_body' | 'governing_bodies'>
): string[] {
  if (inst.governing_bodies && inst.governing_bodies.length > 0) {
    return inst.governing_bodies
  }
  const legacy = inst.governing_body?.trim()
  return legacy ? [legacy] : []
}

async function createSignedStorageMap(
  bucket: string,
  paths: Array<string | null | undefined>
): Promise<Record<string, string>> {
  const uniquePaths = Array.from(
    new Set(paths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0))
  )
  if (uniquePaths.length === 0) return {}

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(uniquePaths, 3600)

  if (error || !data) return {}

  const map: Record<string, string> = {}
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) {
      map[item.path] = item.signedUrl
    }
  }
  return map
}

export function createSignedPhotoMap(
  paths: Array<string | null | undefined>
): Promise<Record<string, string>> {
  return createSignedStorageMap('leader-photos', paths)
}

export function createSignedLogoMap(
  paths: Array<string | null | undefined>
): Promise<Record<string, string>> {
  return createSignedStorageMap('institution-logos', paths)
}

export function isMissingPhotoColumnError(message: string | undefined): boolean {
  if (!message) return false
  return message.includes('photo_path') && message.toLowerCase().includes('does not exist')
}

export function isMissingLogoColumnError(message: string | undefined): boolean {
  if (!message) return false
  return message.includes('logo_path') && message.toLowerCase().includes('does not exist')
}

export function getQualifications(
  person: Pick<PersonRow, 'qualifications' | 'highest_qualification'> | null | undefined
): string[] {
  if (!person) return []
  if (Array.isArray(person.qualifications) && person.qualifications.length > 0) {
    return person.qualifications.map((q) => q.trim()).filter(Boolean)
  }
  const legacy = person.highest_qualification?.trim()
  return legacy ? [legacy] : []
}