// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { searchTitles, type SearchHit } from '../../lib/wiki'
import { selectCountry } from '../../map/core'
import { TopBar } from '../TopBar'

vi.mock('../../lib/sound', () => ({ play: vi.fn() }))
vi.mock('../../map/core', () => ({ selectCountry: vi.fn(), fitBounds: vi.fn() }))
vi.mock('../../lib/wiki', () => ({ searchTitles: vi.fn() }))
vi.mock('../../lib/geo', () => ({
  loadCountries: async () => ({
    fc: {
      features: ['India', 'Corea del Sur', 'Corea del Norte', 'Perú', 'Guinea', 'Guinea Ecuatorial'].map((name) => ({
        properties: { id: name, name, alt: [name] },
      })),
    },
    bounds: new Map(),
  }),
}))

function esperarWiki() {
  let resolve!: (hits: SearchHit[]) => void
  const promise = new Promise<SearchHit[]>((done) => { resolve = done })
  return { promise, resolve }
}

const input = () => screen.getByLabelText('Buscar')
const escribir = (value: string) => fireEvent.change(input(), { target: { value } })
const tecla = (key: string) => fireEvent.keyDown(input(), { key })
const esperar = async (ms = 0) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(searchTitles).mockResolvedValue([])
  render(<TopBar />)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
  location.hash = ''
})

describe('Buscador de la barra', () => {
  it('abre Perú de corrido sin esperar los 220 ms', async () => {
    escribir('peru')
    tecla('Enter')
    await esperar()
    expect(selectCountry).toHaveBeenCalledWith('Perú')
  })

  it('al completar Corea del Norte no abre Corea del Sur', async () => {
    escribir('corea del')
    await esperar(220)
    escribir('corea del norte')
    tecla('Enter')
    await esperar()
    expect(selectCountry).toHaveBeenCalledWith('Corea del Norte')
  })

  it('al completar Indiana espera a Wikipedia en vez de abrir India', async () => {
    const wiki = esperarWiki()
    vi.mocked(searchTitles).mockResolvedValueOnce([]).mockReturnValueOnce(wiki.promise)
    escribir('india')
    await esperar(220)
    escribir('indiana')
    tecla('Enter')
    await esperar()
    expect(selectCountry).not.toHaveBeenCalled()
    expect(location.hash).toBe('')
    await act(async () => wiki.resolve([{ title: 'Indiana' }, { title: 'Indiana Jones' }]))
    expect(location.hash).toBe('#/wiki/Indiana')
    expect(searchTitles).toHaveBeenCalledTimes(2)
  })

  it('si Wikipedia ya está buscando, Enter usa esa misma consulta', async () => {
    const wiki = esperarWiki()
    vi.mocked(searchTitles).mockReturnValueOnce(wiki.promise)
    escribir('indiana')
    await esperar(220)
    tecla('Enter')
    await act(async () => wiki.resolve([{ title: 'Indiana' }]))
    expect(location.hash).toBe('#/wiki/Indiana')
    expect(searchTitles).toHaveBeenCalledTimes(1)
  })

  it.each(['seguir escribiendo', 'borrar', 'Escape'])('cancela el Enter pendiente al %s', async (accion) => {
    const wiki = esperarWiki()
    vi.mocked(searchTitles).mockReturnValueOnce(wiki.promise)
    escribir('indiana')
    await esperar(220)
    tecla('Enter')
    if (accion === 'Escape') tecla('Escape')
    else escribir(accion === 'borrar' ? '' : 'indiana j')
    await act(async () => wiki.resolve([{ title: 'Indiana' }]))
    expect(location.hash).toBe('')
    expect(screen.queryByText('Indiana')).toBeNull()
    expect(searchTitles).toHaveBeenCalledTimes(1)
  })

  it('respeta la fila elegida con las flechas aunque llegue Wikipedia', async () => {
    const wiki = esperarWiki()
    vi.mocked(searchTitles).mockReturnValueOnce(wiki.promise)
    escribir('corea')
    await esperar(220)
    tecla('ArrowDown')
    await act(async () => wiki.resolve([{ title: 'Corea' }]))
    tecla('Enter')
    await esperar()
    expect(selectCountry).toHaveBeenCalledWith('Corea del Norte')
  })

  it('vuelve a la primera fila al cambiar el texto aunque Wikipedia siga buscando', async () => {
    escribir('corea')
    await esperar(220)
    tecla('ArrowDown')
    vi.mocked(searchTitles).mockReturnValueOnce(new Promise(() => {}))
    escribir('guinea')
    await esperar(220)
    tecla('Enter')
    await esperar()
    expect(selectCountry).toHaveBeenCalledWith('Guinea')
  })

  it('avisa que no hay resultados recién cuando termina de buscar', async () => {
    const wiki = esperarWiki()
    vi.mocked(searchTitles).mockReturnValueOnce(wiki.promise)
    escribir('  xyz  ')
    await esperar(220)
    expect(screen.queryByText(/No encontré/)).toBeNull()
    await act(async () => wiki.resolve([]))
    expect(screen.getByText('No encontré nada para «xyz»')).toBeTruthy()
    escribir('xyza')
    expect(screen.queryByText(/No encontré/)).toBeNull()
  })

  it('si falla Wikipedia avisa cuando no hay países y deja elegir los que sí encontró', async () => {
    vi.mocked(searchTitles).mockRejectedValue(new Error('sin red'))
    escribir('xyz')
    await esperar(220)
    expect(screen.getByText('No pude buscar en Wikipedia. Fijate si tenés conexión.')).toBeTruthy()
    escribir('peru')
    await esperar(220)
    expect(screen.queryByText(/No pude buscar/)).toBeNull()
    fireEvent.click(screen.getByText('Perú'))
    await esperar()
    expect(selectCountry).toHaveBeenCalledWith('Perú')
  })

  it('cada sección tiene nombre y título aunque sólo se vea el ícono', () => {
    for (const name of ['Explorar', 'Jugar', 'Wiki', 'Proyecciones']) {
      const boton = screen.getByRole('button', { name })
      expect(boton.getAttribute('aria-label')).toBe(name)
      expect(boton.title).toBe(name)
    }
  })
})
