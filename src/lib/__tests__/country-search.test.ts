import { describe, expect, it } from 'vitest'
import { searchCountries } from '../country-search'
import type { CountryFeature } from '../geo'

function pais(name: string, ...alt: string[]) {
  return { properties: { name, alt: [name, ...alt] } } as CountryFeature
}

describe('Búsqueda de países', () => {
  it.each([
    ['Estados Unidos', 'Venezuela', 'Estados Unidos de Venezuela'],
    ['Sudán', 'Sudán del Sur'],
    ['Samoa', 'Samoa Estadounidense'],
    ['Níger', 'Nigeria'],
    ['Malí', 'Somalia'],
    ['Laos', 'Palaos'],
    ['Guinea', 'Papúa Nueva Guinea'],
    ['Georgia', 'Islas Georgias del Sur'],
    ['Dominica', 'República Dominicana'],
    ['Chipre', 'Chipre del Norte'],
    ['China', 'República de China', 'China'],
  ])('pone a %s primero aunque en los datos venga después de %s', (nombre, otro, ...alias) => {
    const exacto = pais(nombre)
    const lista = [pais(otro, ...alias), exacto]
    expect(searchCountries(lista, nombre)[0]).toBe(exacto)
  })

  it('prioriza el nombre exacto sobre el alias exacto de un país más corto', () => {
    const exacto = pais('Estados Unidos')
    expect(searchCountries([pais('México', 'Estados Unidos'), exacto], 'estados unidos')[0]).toBe(exacto)
  })

  it('ordena antes de cortar en cuatro y desempata por el nombre más corto', () => {
    const lista = [pais('Tierra del Sol'), pais('Sol del Norte'), pais('Solar'), pais('Isla', 'Sol naciente'), pais('Luna', 'Sol'), pais('Sol')]
    expect(searchCountries(lista, 'sol').map((f) => f.properties.name)).toEqual(['Sol', 'Luna', 'Solar', 'Sol del Norte'])
  })

  it('un alias que empieza gana a una palabra del nombre y ésta a una coincidencia en el medio', () => {
    const lista = [pais('Isol'), pais('Mar del Sol'), pais('Islas lejanas', 'Solar')]
    expect(searchCountries(lista, 'sol')).toEqual([lista[2], lista[1], lista[0]])
  })

  it('si al normalizar no queda nada, no trae países', () => {
    expect(searchCountries([pais('Perú')], '%%%')).toEqual([])
  })
})
