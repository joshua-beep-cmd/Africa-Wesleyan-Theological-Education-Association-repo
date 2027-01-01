const IGNORED_INITIAL_WORDS = new Set([
  'of',
  'de',
  'da',
  'do',
  'dos',
  'das',
  'and',
  'the',
  'la',
  'le',
  'du',
  'des',
  'for',
  'in',
])

export function shortInstitutionLabel(name: string): string {
  const match = name.match(/\(([^)]{2,10})\)\s*$/)
  if (match?.[1]) return match[1].trim().toUpperCase()

  const words = name
    .replace(/[^a-zA-ZÀ-ÿ0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !IGNORED_INITIAL_WORDS.has(w.toLowerCase()))

  if (words.length === 0) return name.slice(0, 6).toUpperCase()
  if (words.length === 1) return words[0].slice(0, 6).toUpperCase()
  return words
    .slice(0, 4)
    .map((w) => w[0].toUpperCase())
    .join('')
}