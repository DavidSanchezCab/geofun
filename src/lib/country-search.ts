import type { CountryFeature } from './geo'
import { normalize } from './text'

export function searchCountries(features: CountryFeature[], text: string): CountryFeature[] {
  const q = normalize(text)
  if (!q) return []

  function rank({ properties }: CountryFeature) {
    const name = normalize(properties.name)
    if (name === q) return 0
    const aliases = properties.alt.map(normalize)
    if (aliases.includes(q)) return 1
    if (name.startsWith(q)) return 2
    if (aliases.some((a) => a.startsWith(q))) return 3
    if (name.includes(' ' + q)) return 4
    if (name.includes(q)) return 5
    return Infinity
  }

  return features
    .map((f) => ({ f, rank: rank(f) }))
    .filter((r) => r.rank !== Infinity)
    .sort((a, b) => a.rank - b.rank || a.f.properties.name.length - b.f.properties.name.length)
    .slice(0, 4)
    .map(({ f }) => f)
}
