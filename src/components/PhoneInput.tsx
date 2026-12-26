import {
  AFRICA_COUNTRIES,
  OTHER_COUNTRIES,
  findCountryByName,
  formatInternationalPhone,
} from '../lib/countries'

type PhoneInputProps = {
  /** Country name whose dial code should prefix the number */
  country: string
  /** Local phone number (without the dial code) */
  value: string
  onChange: (localValue: string) => void
  /** Optional: allow picking a different country code inline */
  onCountryChange?: (countryName: string) => void
  placeholder?: string
  disabled?: boolean
}

export function PhoneInput({
  country,
  value,
  onChange,
  onCountryChange,
  placeholder,
  disabled = false,
}: PhoneInputProps) {
  const selected = findCountryByName(country)
  const activeDialCode = selected?.dialCode ?? ''
  const hasLeadingZero = value.trim().startsWith('0')
  const preview = formatInternationalPhone(activeDialCode, value)

  return (
    <div>
      <div
        className={`flex overflow-hidden rounded-xl border transition focus-within:border-blue-500 ${
          disabled ? 'opacity-60' : ''
        }`}
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-input)',
        }}
      >
        {onCountryChange ? (
          <select
            disabled={disabled}
            value={country}
            onChange={(e) => onCountryChange(e.target.value)}
            aria-label="Country dial code"
            className="shrink-0 border-r px-2.5 py-2 text-xs font-semibold outline-none"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-card-muted)',
              color: activeDialCode ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            <option value="">Code</option>
            <optgroup label="Africa">
              {AFRICA_COUNTRIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.dialCode} ({c.name})
                </option>
              ))}
            </optgroup>
            <optgroup label="Other Countries">
              {OTHER_COUNTRIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.dialCode} ({c.name})
                </option>
              ))}
            </optgroup>
          </select>
        ) : (
          <span
            className="flex shrink-0 items-center border-r px-3 text-sm font-semibold"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-card-muted)',
              color: activeDialCode ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            {activeDialCode || 'Code'}
          </span>
        )}

        <input
          type="tel"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? (activeDialCode ? 'e.g. 712 345 678' : 'Select country')}
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
      </div>

      {preview && (
        <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Saves as: <span className="font-semibold">{preview}</span>
        </p>
      )}
      {activeDialCode && hasLeadingZero && (
        <p className="mt-0.5 text-[11px]" style={{ color: '#d97706' }}>
          Starts with 0 — most countries drop the leading 0 after {activeDialCode}.
        </p>
      )}
    </div>
  )
}