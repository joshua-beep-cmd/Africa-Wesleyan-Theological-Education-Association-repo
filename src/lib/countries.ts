export type CountryOption = {
  name: string
  dialCode: string
  region: 'Africa' | 'Other'
}

export const COUNTRIES: CountryOption[] = [
  // Africa
  { name: 'Algeria', dialCode: '+213', region: 'Africa' },
  { name: 'Angola', dialCode: '+244', region: 'Africa' },
  { name: 'Benin', dialCode: '+229', region: 'Africa' },
  { name: 'Botswana', dialCode: '+267', region: 'Africa' },
  { name: 'Burkina Faso', dialCode: '+226', region: 'Africa' },
  { name: 'Burundi', dialCode: '+257', region: 'Africa' },
  { name: 'Cabo Verde', dialCode: '+238', region: 'Africa' },
  { name: 'Cameroon', dialCode: '+237', region: 'Africa' },
  { name: 'Central African Republic', dialCode: '+236', region: 'Africa' },
  { name: 'Chad', dialCode: '+235', region: 'Africa' },
  { name: 'Comoros', dialCode: '+269', region: 'Africa' },
  { name: "Côte d'Ivoire", dialCode: '+225', region: 'Africa' },
  { name: 'Democratic Republic of the Congo', dialCode: '+243', region: 'Africa' },
  { name: 'Djibouti', dialCode: '+253', region: 'Africa' },
  { name: 'Egypt', dialCode: '+20', region: 'Africa' },
  { name: 'Equatorial Guinea', dialCode: '+240', region: 'Africa' },
  { name: 'Eritrea', dialCode: '+291', region: 'Africa' },
  { name: 'Eswatini', dialCode: '+268', region: 'Africa' },
  { name: 'Ethiopia', dialCode: '+251', region: 'Africa' },
  { name: 'Gabon', dialCode: '+241', region: 'Africa' },
  { name: 'Gambia', dialCode: '+220', region: 'Africa' },
  { name: 'Ghana', dialCode: '+233', region: 'Africa' },
  { name: 'Guinea', dialCode: '+224', region: 'Africa' },
  { name: 'Guinea-Bissau', dialCode: '+245', region: 'Africa' },
  { name: 'Kenya', dialCode: '+254', region: 'Africa' },
  { name: 'Lesotho', dialCode: '+266', region: 'Africa' },
  { name: 'Liberia', dialCode: '+231', region: 'Africa' },
  { name: 'Libya', dialCode: '+218', region: 'Africa' },
  { name: 'Madagascar', dialCode: '+261', region: 'Africa' },
  { name: 'Malawi', dialCode: '+265', region: 'Africa' },
  { name: 'Mali', dialCode: '+223', region: 'Africa' },
  { name: 'Mauritania', dialCode: '+222', region: 'Africa' },
  { name: 'Mauritius', dialCode: '+230', region: 'Africa' },
  { name: 'Mayotte', dialCode: '+262', region: 'Africa' },
  { name: 'Morocco', dialCode: '+212', region: 'Africa' },
  { name: 'Mozambique', dialCode: '+258', region: 'Africa' },
  { name: 'Namibia', dialCode: '+264', region: 'Africa' },
  { name: 'Niger', dialCode: '+227', region: 'Africa' },
  { name: 'Nigeria', dialCode: '+234', region: 'Africa' },
  { name: 'Republic of the Congo', dialCode: '+242', region: 'Africa' },
  { name: 'Réunion', dialCode: '+262', region: 'Africa' },
  { name: 'Rwanda', dialCode: '+250', region: 'Africa' },
  { name: 'Saint Helena', dialCode: '+290', region: 'Africa' },
  { name: 'São Tomé and Príncipe', dialCode: '+239', region: 'Africa' },
  { name: 'Senegal', dialCode: '+221', region: 'Africa' },
  { name: 'Seychelles', dialCode: '+248', region: 'Africa' },
  { name: 'Sierra Leone', dialCode: '+232', region: 'Africa' },
  { name: 'Somalia', dialCode: '+252', region: 'Africa' },
  { name: 'South Africa', dialCode: '+27', region: 'Africa' },
  { name: 'South Sudan', dialCode: '+211', region: 'Africa' },
  { name: 'Sudan', dialCode: '+249', region: 'Africa' },
  { name: 'Tanzania', dialCode: '+255', region: 'Africa' },
  { name: 'Togo', dialCode: '+228', region: 'Africa' },
  { name: 'Tunisia', dialCode: '+216', region: 'Africa' },
  { name: 'Uganda', dialCode: '+256', region: 'Africa' },
  { name: 'Zambia', dialCode: '+260', region: 'Africa' },
  { name: 'Zimbabwe', dialCode: '+263', region: 'Africa' },

  // Other Countries & Territories
  { name: 'Afghanistan', dialCode: '+93', region: 'Other' },
  { name: 'Albania', dialCode: '+355', region: 'Other' },
  { name: 'Andorra', dialCode: '+376', region: 'Other' },
  { name: 'Antigua and Barbuda', dialCode: '+1-268', region: 'Other' },
  { name: 'Argentina', dialCode: '+54', region: 'Other' },
  { name: 'Armenia', dialCode: '+374', region: 'Other' },
  { name: 'Australia', dialCode: '+61', region: 'Other' },
  { name: 'Austria', dialCode: '+43', region: 'Other' },
  { name: 'Azerbaijan', dialCode: '+994', region: 'Other' },
  { name: 'Bahamas', dialCode: '+1-242', region: 'Other' },
  { name: 'Bahrain', dialCode: '+973', region: 'Other' },
  { name: 'Bangladesh', dialCode: '+880', region: 'Other' },
  { name: 'Barbados', dialCode: '+1-246', region: 'Other' },
  { name: 'Belarus', dialCode: '+375', region: 'Other' },
  { name: 'Belgium', dialCode: '+32', region: 'Other' },
  { name: 'Belize', dialCode: '+501', region: 'Other' },
  { name: 'Bhutan', dialCode: '+975', region: 'Other' },
  { name: 'Bolivia', dialCode: '+591', region: 'Other' },
  { name: 'Bosnia and Herzegovina', dialCode: '+387', region: 'Other' },
  { name: 'Brazil', dialCode: '+55', region: 'Other' },
  { name: 'Brunei', dialCode: '+673', region: 'Other' },
  { name: 'Bulgaria', dialCode: '+359', region: 'Other' },
  { name: 'Cambodia', dialCode: '+855', region: 'Other' },
  { name: 'Canada', dialCode: '+1', region: 'Other' },
  { name: 'Chile', dialCode: '+56', region: 'Other' },
  { name: 'China', dialCode: '+86', region: 'Other' },
  { name: 'Colombia', dialCode: '+57', region: 'Other' },
  { name: 'Costa Rica', dialCode: '+506', region: 'Other' },
  { name: 'Croatia', dialCode: '+385', region: 'Other' },
  { name: 'Cuba', dialCode: '+53', region: 'Other' },
  { name: 'Cyprus', dialCode: '+357', region: 'Other' },
  { name: 'Czech Republic', dialCode: '+420', region: 'Other' },
  { name: 'Denmark', dialCode: '+45', region: 'Other' },
  { name: 'Dominica', dialCode: '+1-767', region: 'Other' },
  { name: 'Dominican Republic', dialCode: '+1-809', region: 'Other' },
  { name: 'Ecuador', dialCode: '+593', region: 'Other' },
  { name: 'El Salvador', dialCode: '+503', region: 'Other' },
  { name: 'Estonia', dialCode: '+372', region: 'Other' },
  { name: 'Fiji', dialCode: '+679', region: 'Other' },
  { name: 'Finland', dialCode: '+358', region: 'Other' },
  { name: 'France', dialCode: '+33', region: 'Other' },
  { name: 'Georgia', dialCode: '+995', region: 'Other' },
  { name: 'Germany', dialCode: '+49', region: 'Other' },
  { name: 'Greece', dialCode: '+30', region: 'Other' },
  { name: 'Grenada', dialCode: '+1-473', region: 'Other' },
  { name: 'Guatemala', dialCode: '+502', region: 'Other' },
  { name: 'Guyana', dialCode: '+592', region: 'Other' },
  { name: 'Haiti', dialCode: '+509', region: 'Other' },
  { name: 'Honduras', dialCode: '+504', region: 'Other' },
  { name: 'Hong Kong', dialCode: '+852', region: 'Other' },
  { name: 'Hungary', dialCode: '+36', region: 'Other' },
  { name: 'Iceland', dialCode: '+354', region: 'Other' },
  { name: 'India', dialCode: '+91', region: 'Other' },
  { name: 'Indonesia', dialCode: '+62', region: 'Other' },
  { name: 'Iran', dialCode: '+98', region: 'Other' },
  { name: 'Iraq', dialCode: '+964', region: 'Other' },
  { name: 'Ireland', dialCode: '+353', region: 'Other' },
  { name: 'Israel', dialCode: '+972', region: 'Other' },
  { name: 'Italy', dialCode: '+39', region: 'Other' },
  { name: 'Jamaica', dialCode: '+1-876', region: 'Other' },
  { name: 'Japan', dialCode: '+81', region: 'Other' },
  { name: 'Jordan', dialCode: '+962', region: 'Other' },
  { name: 'Kazakhstan', dialCode: '+7', region: 'Other' },
  { name: 'Kiribati', dialCode: '+686', region: 'Other' },
  { name: 'Kosovo', dialCode: '+383', region: 'Other' },
  { name: 'Kuwait', dialCode: '+965', region: 'Other' },
  { name: 'Kyrgyzstan', dialCode: '+996', region: 'Other' },
  { name: 'Laos', dialCode: '+856', region: 'Other' },
  { name: 'Latvia', dialCode: '+371', region: 'Other' },
  { name: 'Lebanon', dialCode: '+961', region: 'Other' },
  { name: 'Liechtenstein', dialCode: '+423', region: 'Other' },
  { name: 'Lithuania', dialCode: '+370', region: 'Other' },
  { name: 'Luxembourg', dialCode: '+352', region: 'Other' },
  { name: 'Macau', dialCode: '+853', region: 'Other' },
  { name: 'Malaysia', dialCode: '+60', region: 'Other' },
  { name: 'Maldives', dialCode: '+960', region: 'Other' },
  { name: 'Malta', dialCode: '+356', region: 'Other' },
  { name: 'Marshall Islands', dialCode: '+692', region: 'Other' },
  { name: 'Mexico', dialCode: '+52', region: 'Other' },
  { name: 'Micronesia', dialCode: '+691', region: 'Other' },
  { name: 'Moldova', dialCode: '+373', region: 'Other' },
  { name: 'Monaco', dialCode: '+377', region: 'Other' },
  { name: 'Mongolia', dialCode: '+976', region: 'Other' },
  { name: 'Montenegro', dialCode: '+382', region: 'Other' },
  { name: 'Myanmar', dialCode: '+95', region: 'Other' },
  { name: 'Nauru', dialCode: '+674', region: 'Other' },
  { name: 'Nepal', dialCode: '+977', region: 'Other' },
  { name: 'Netherlands', dialCode: '+31', region: 'Other' },
  { name: 'New Zealand', dialCode: '+64', region: 'Other' },
  { name: 'Nicaragua', dialCode: '+505', region: 'Other' },
  { name: 'North Korea', dialCode: '+850', region: 'Other' },
  { name: 'North Macedonia', dialCode: '+389', region: 'Other' },
  { name: 'Norway', dialCode: '+47', region: 'Other' },
  { name: 'Oman', dialCode: '+968', region: 'Other' },
  { name: 'Pakistan', dialCode: '+92', region: 'Other' },
  { name: 'Palau', dialCode: '+680', region: 'Other' },
  { name: 'Palestine', dialCode: '+970', region: 'Other' },
  { name: 'Panama', dialCode: '+507', region: 'Other' },
  { name: 'Papua New Guinea', dialCode: '+675', region: 'Other' },
  { name: 'Paraguay', dialCode: '+595', region: 'Other' },
  { name: 'Peru', dialCode: '+51', region: 'Other' },
  { name: 'Philippines', dialCode: '+63', region: 'Other' },
  { name: 'Poland', dialCode: '+48', region: 'Other' },
  { name: 'Portugal', dialCode: '+351', region: 'Other' },
  { name: 'Qatar', dialCode: '+974', region: 'Other' },
  { name: 'Romania', dialCode: '+40', region: 'Other' },
  { name: 'Russia', dialCode: '+7', region: 'Other' },
  { name: 'Saint Kitts and Nevis', dialCode: '+1-869', region: 'Other' },
  { name: 'Saint Lucia', dialCode: '+1-758', region: 'Other' },
  { name: 'Saint Vincent and the Grenadines', dialCode: '+1-784', region: 'Other' },
  { name: 'Samoa', dialCode: '+685', region: 'Other' },
  { name: 'San Marino', dialCode: '+378', region: 'Other' },
  { name: 'Saudi Arabia', dialCode: '+966', region: 'Other' },
  { name: 'Serbia', dialCode: '+381', region: 'Other' },
  { name: 'Singapore', dialCode: '+65', region: 'Other' },
  { name: 'Slovakia', dialCode: '+421', region: 'Other' },
  { name: 'Slovenia', dialCode: '+386', region: 'Other' },
  { name: 'Solomon Islands', dialCode: '+677', region: 'Other' },
  { name: 'South Korea', dialCode: '+82', region: 'Other' },
  { name: 'Spain', dialCode: '+34', region: 'Other' },
  { name: 'Sri Lanka', dialCode: '+94', region: 'Other' },
  { name: 'Suriname', dialCode: '+597', region: 'Other' },
  { name: 'Sweden', dialCode: '+46', region: 'Other' },
  { name: 'Switzerland', dialCode: '+41', region: 'Other' },
  { name: 'Syria', dialCode: '+963', region: 'Other' },
  { name: 'Taiwan', dialCode: '+886', region: 'Other' },
  { name: 'Tajikistan', dialCode: '+992', region: 'Other' },
  { name: 'Thailand', dialCode: '+66', region: 'Other' },
  { name: 'Timor-Leste', dialCode: '+670', region: 'Other' },
  { name: 'Tonga', dialCode: '+676', region: 'Other' },
  { name: 'Trinidad and Tobago', dialCode: '+1-868', region: 'Other' },
  { name: 'Türkiye', dialCode: '+90', region: 'Other' },
  { name: 'Turkmenistan', dialCode: '+993', region: 'Other' },
  { name: 'Tuvalu', dialCode: '+688', region: 'Other' },
  { name: 'Ukraine', dialCode: '+380', region: 'Other' },
  { name: 'United Arab Emirates', dialCode: '+971', region: 'Other' },
  { name: 'United Kingdom', dialCode: '+44', region: 'Other' },
  { name: 'United States', dialCode: '+1', region: 'Other' },
  { name: 'Uruguay', dialCode: '+598', region: 'Other' },
  { name: 'Uzbekistan', dialCode: '+998', region: 'Other' },
  { name: 'Vanuatu', dialCode: '+678', region: 'Other' },
  { name: 'Vatican City', dialCode: '+39', region: 'Other' },
  { name: 'Venezuela', dialCode: '+58', region: 'Other' },
  { name: 'Vietnam', dialCode: '+84', region: 'Other' },
  { name: 'Yemen', dialCode: '+967', region: 'Other' },
]

export const AFRICA_COUNTRIES = COUNTRIES.filter((c) => c.region === 'Africa')
export const OTHER_COUNTRIES = COUNTRIES.filter((c) => c.region === 'Other')

const COUNTRY_ALIASES: Record<string, string> = {
  'cape verde': 'Cabo Verde',
  'congo': 'Republic of the Congo',
  'congo-brazzaville': 'Republic of the Congo',
  'congo-kinshasa': 'Democratic Republic of the Congo',
  'drc': 'Democratic Republic of the Congo',
  'dr congo': 'Democratic Republic of the Congo',
  'east timor': 'Timor-Leste',
  'ivory coast': "Côte d'Ivoire",
  'macedonia': 'North Macedonia',
  'republic of congo': 'Republic of the Congo',
  'swaziland': 'Eswatini',
  'turkey': 'Türkiye',
  'uk': 'United Kingdom',
  'united states of america': 'United States',
  'usa': 'United States',
}

export function findCountryByName(name: string | null | undefined): CountryOption | null {
  if (!name) return null
  const normalized = name.trim().toLowerCase()
  if (!normalized) return null

  const canonical = COUNTRY_ALIASES[normalized]?.toLowerCase() ?? normalized
  return COUNTRIES.find((c) => c.name.toLowerCase() === canonical) ?? null
}

export function getDialCodeForCountry(name: string | null | undefined): string {
  return findCountryByName(name)?.dialCode ?? ''
}

function buildDialCodeStripRegex(dialCode: string): RegExp {
  const digits = dialCode.replace(/\D/g, '').split('').join('[\\s\\-]*')
  return new RegExp(`^\\s*${digits}[\\s\\-]*(.*)$`)
}

/**
 * Strips the matching country dial code when loading an existing record
 * into the local-number input, so users never see "+254 +254 ...".
 */
export function stripDialCodeForEdit(
  fullPhone: string | null | undefined,
  countryName: string | null | undefined
): string {
  const trimmed = (fullPhone ?? '').trim()
  if (!trimmed) return ''

  const dialCode = getDialCodeForCountry(countryName)
  if (!dialCode) return trimmed

  if (trimmed.startsWith('+') || trimmed.startsWith('00')) {
    const withoutPrefix = trimmed.replace(/^(\+|00)/, '')
    const match = withoutPrefix.match(buildDialCodeStripRegex(dialCode))
    if (match) return match[1].trim()
  }

  return trimmed
}

/**
 * Combines the selected country's dial code and the local phone input.
 * Returns null if no local number was entered (never saves a bare "+254").
 */
export function formatInternationalPhone(
  dialCode: string,
  localInput: string
): string | null {
  const cleaned = localInput.trim()
  if (!cleaned) return null
  if (!dialCode) return cleaned

  if (cleaned.startsWith('+')) {
    const withoutPlus = cleaned.slice(1)
    const match = withoutPlus.match(buildDialCodeStripRegex(dialCode))
    if (match) {
      const rest = match[1].trim()
      return rest ? `${dialCode} ${rest}` : null
    }
    // Preserve explicitly typed foreign numbers (e.g. "+44 ...")
    return cleaned
  }

  return `${dialCode} ${cleaned}`
}