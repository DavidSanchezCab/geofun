import { describe, expect, it } from 'vitest'
import { centuryOf, firstSentences, fmtYear, matchAnswer, normalize, wikidataYear } from '../text'

describe('normalize', () => {
  it('ignora tildes, mayúsculas, signos y artículos iniciales', () => {
    expect(normalize('  El Cairo ')).toBe('cairo')
    expect(normalize('Taskent')).toBe(normalize('TASKÉNT'))
    expect(normalize('Côte d’Ivoire')).toBe('cote d ivoire')
    expect(normalize('Río de la Plata (estuario)')).toBe('rio de la plata')
  })
})

describe('matchAnswer', () => {
  it('acepta la respuesta exacta sin tildes', () => {
    expect(matchAnswer('bogota', ['Bogotá'])).toMatchObject({ ok: true, exact: true })
  })
  it('perdona un error de tipeo en nombres medianos', () => {
    expect(matchAnswer('Tashkent', ['Taskent'])).toMatchObject({ ok: true, exact: false })
  })
  it('no perdona errores en nombres muy cortos', () => {
    expect(matchAnswer('Lime', ['Lima']).ok).toBe(false)
  })
  it('rechaza respuestas distintas', () => {
    expect(matchAnswer('Lima', ['Quito']).ok).toBe(false)
    expect(matchAnswer('', ['Quito']).ok).toBe(false)
  })
  it('acepta cualquiera de los nombres válidos', () => {
    expect(matchAnswer('Sucre', ['La Paz', 'Sucre']).ok).toBe(true)
  })
  it('acepta la palabra final de un nombre largo', () => {
    expect(matchAnswer('Tucumán', ['San Miguel de Tucumán']).ok).toBe(true)
  })
})

describe('fechas', () => {
  it('lee años de Wikidata, también antes de Cristo', () => {
    expect(wikidataYear('1816-07-09T00:00:00Z')).toBe(1816)
    expect(wikidataYear('-0043-03-15T00:00:00Z')).toBe(-43)
    expect(wikidataYear('cualquier cosa')).toBeNull()
  })
  it('formatea años astronómicos (0 = 1 a. C.)', () => {
    expect(fmtYear(1492)).toBe('1492')
    expect(fmtYear(0)).toBe('1 a. C.')
    expect(fmtYear(-43)).toBe('44 a. C.')
  })
  it('calcula el siglo en números romanos', () => {
    expect(centuryOf(1816)).toBe('Siglo XIX')
    expect(centuryOf(2000)).toBe('Siglo XX')
    expect(centuryOf(2001)).toBe('Siglo XXI')
    expect(centuryOf(-43)).toBe('Siglo I a. C.')
  })
})

describe('firstSentences', () => {
  it('corta en una oración completa', () => {
    const long = 'Primera oración bastante larga para pasar el mínimo de ochenta caracteres sin problema. Segunda oración que no entra.'
    expect(firstSentences(long, 100)).toBe('Primera oración bastante larga para pasar el mínimo de ochenta caracteres sin problema.')
  })
  it('deja el texto corto como está', () => {
    expect(firstSentences('Corto.', 100)).toBe('Corto.')
  })
})
