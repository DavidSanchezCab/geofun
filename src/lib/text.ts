// Utilidades de texto: comparar respuestas sin importar tildes ni mayúsculas, y formatear números.

const ARTICLES = /^(el|la|los|las|the|le|les|l|il|lo|o|a|as|os)\s+/

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(ARTICLES, '')
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
    }
    prev = cur
  }
  return prev[b.length]
}

export type MatchResult = { ok: boolean; exact: boolean; matched?: string }

/** Compara lo que escribió el jugador contra las respuestas válidas, perdonando errores chicos.
 * `rivals`: otros nombres del juego. Si escribió exactamente uno de ellos no es un error de tipeo
 * («Austria» está a dos letras de «Australia», pero es otro país). */
export function matchAnswer(input: string, accepted: string[], rivals: string[] = []): MatchResult {
  const guess = normalize(input)
  if (!guess) return { ok: false, exact: false }
  const exactHit = accepted.find((name) => normalize(name) === guess)
  if (exactHit) return { ok: true, exact: true, matched: exactHit }
  if (rivals.some((r) => normalize(r) === guess)) return { ok: false, exact: false }
  let best: { d: number; name: string } | null = null
  for (const name of accepted) {
    const target = normalize(name)
    if (!target) continue
    if (target === guess) return { ok: true, exact: true, matched: name }
    // "san miguel de tucuman" ≈ "tucuman": aceptar si escribe la palabra clave completa de un nombre largo
    const words = target.split(' ')
    if (words.length > 2 && guess.length >= 5 && words.includes(guess) && guess === words[words.length - 1]) {
      return { ok: true, exact: false, matched: name }
    }
    const d = levenshtein(guess, target)
    if (!best || d < best.d) best = { d, name }
  }
  if (best) {
    const len = normalize(best.name).length
    const tolerance = len <= 4 ? 0 : len <= 7 ? 1 : len <= 12 ? 2 : 3
    if (best.d <= tolerance) return { ok: true, exact: false, matched: best.name }
  }
  return { ok: false, exact: false }
}

const intFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const oneDec = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 })

export function fmtInt(n: number): string {
  return intFmt.format(n)
}

export function fmtPopulation(n: number): string {
  if (n >= 1e9) return `${oneDec.format(n / 1e9)} mil millones`
  if (n >= 1e6) return `${oneDec.format(n / 1e6)} millones`
  if (n >= 1e4) return `${oneDec.format(n / 1e3)} mil`
  return intFmt.format(n)
}

export function fmtArea(km2: number): string {
  if (km2 >= 1e6) return `${oneDec.format(km2 / 1e6)} millones de km²`
  return `${intFmt.format(km2)} km²`
}

export function fmtKm(km: number): string {
  return km < 10 ? `${oneDec.format(km)} km` : `${intFmt.format(km)} km`
}

/** Año legible: -43 → "44 a. C." (numeración astronómica, como la de xsd:dateTime). */
export function fmtYear(year: number): string {
  if (year <= 0) return `${fmtInt(1 - year)} a. C.`
  return String(year)
}

/** Año de una fecha de Wikidata en SPARQL ("1816-07-09T00:00:00Z", "-0043-03-15T00:00:00Z"). */
export function wikidataYear(value: string): number | null {
  const m = /^(-?)(\d+)-/.exec(value)
  if (!m) return null
  const y = Number(m[2])
  return m[1] ? -y : y
}

export function fmtWikidataDate(value: string): string {
  const year = wikidataYear(value)
  if (year === null) return value
  const m = /^-?\d+-(\d\d)-(\d\d)/.exec(value)
  if (m && m[1] !== '00' && m[2] !== '00' && !(m[1] === '01' && m[2] === '01')) {
    const date = new Date(Date.UTC(2000, Number(m[1]) - 1, Number(m[2])))
    const dayMonth = date.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    return `${dayMonth} de ${fmtYear(year)}`
  }
  return fmtYear(year)
}

export function centuryOf(year: number): string {
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI', 'XXII']
  if (year <= 0) {
    const c = Math.ceil((1 - year) / 100)
    return `Siglo ${roman[c - 1] ?? c} a. C.`
  }
  const c = Math.ceil(year / 100)
  return `Siglo ${roman[c - 1] ?? c}`
}

export function shuffle<T>(items: T[]): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function sample<T>(items: T[], n: number): T[] {
  return shuffle(items).slice(0, n)
}

export function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

/** Primera(s) oración(es) de un texto, sin pasarse de un largo. */
export function firstSentences(text: string, max = 260): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  const dot = cut.lastIndexOf('. ')
  return dot > 80 ? cut.slice(0, dot + 1) : `${cut.replace(/\s+\S*$/, '')}…`
}

/** Minutos de diferencia con UTC de una etiqueta de Wikidata («UTC−05:00», «UTC-4», «UTC+5:30», «UTC±00:00»). */
export function utcOffsetMinutes(label: string): number | null {
  // El signo menos viene escrito de varias formas: guion, signo menos y hasta raya («UTC–05:00», en Brasil).
  const m = /^UTC\s*(?:([+\-−–—±])\s*(\d{1,2})(?::?(\d{2}))?)?$/.exec(label.trim())
  if (!m) return null
  if (!m[1]) return 0
  const minutes = Number(m[2]) * 60 + Number(m[3] ?? 0)
  return '-−–—'.includes(m[1]) ? -minutes : minutes
}

/** «UTC−5», «UTC+5:30», «UTC»: siempre igual, venga como venga escrita. */
export function fmtUtcOffset(minutes: number): string {
  if (minutes === 0) return 'UTC'
  const abs = Math.abs(minutes)
  const h = Math.floor(abs / 60)
  const mm = abs % 60
  return `UTC${minutes < 0 ? '−' : '+'}${h}${mm ? `:${String(mm).padStart(2, '0')}` : ''}`
}

export function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text
}
