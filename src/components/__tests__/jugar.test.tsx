// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useStore } from '../../store'
import PlayView from '../../views/play/PlayView'
import type { Question } from '../../views/play/games'
import { fitBounds, getCamera, setCamera, setData, setLabels, setQuizLine } from '../../map/core'

const { make, mapa, capas } = vi.hoisted(() => ({
  make: vi.fn<() => Promise<Question[]>>(),
  mapa: { tocar: null as (() => void) | null },
  capas: { type: 'FeatureCollection', features: [] },
}))

vi.mock('../../lib/sound', () => ({ play: vi.fn() }))
vi.mock('../../views/play/games', () => {
  const GAMES = ['prueba', 'otro', 'provincias'].map((id) => ({
    id, title: id, lens: 'geografia', labels: false, textModes: true, make,
  }))
  return {
    GAMES, GAME_BY_ID: new Map(GAMES.map((g) => [g.id, g])),
    clearGameMarks: vi.fn(), yearScore: (a: number, b: number) => a === b ? 100 : 0,
  }
})
vi.mock('../../map/core', () => ({
  setLabels: vi.fn(), setLeanMap: vi.fn(), setHoverMode: vi.fn(), setData: vi.fn(),
  focusCountry: vi.fn(), getCamera: vi.fn(() => null), setCamera: vi.fn(),
  fitBounds: vi.fn(), pulseAt: vi.fn(), setQuizLine: vi.fn(),
  getMap: () => ({ getSource: () => ({ getData: async () => capas }), getGlobalState: () => ({ focus: 'pais' }) }),
  queryAt: () => [],
  onMapClick: (fn: (event: unknown) => void) => {
    mapa.tocar = () => fn({ point: {}, lngLat: { lng: 1, lat: 2 } })
    return () => { mapa.tocar = null }
  },
}))

const primera: Question = {
  key: 'a', kind: 'text', prompt: 'Primera', options: ['Uno', 'Dos', 'Tres', 'Cuatro'], answer: 'Uno', hints: ['Pista A'],
}
const segunda: Question = { ...primera, key: 'b', prompt: 'Segunda', hints: ['Pista B'] }
const anio: Question = { key: 'c', kind: 'year', prompt: 'Año', yearRange: [10, 20], year: 15, answer: '15' }
const lugar: Question = {
  key: 'd', kind: 'map', prompt: 'Lugar', answer: 'Acá', evaluate: vi.fn(() => ({ ok: true })),
  reveal: { bounds: [[0, 0], [2, 2]], label: [1, 1] },
}

const esperar = (ms = 400) => act(() => { vi.advanceTimersByTime(ms) })
const tecla = (key: string, repeat = false, target: HTMLElement | Window = window) => fireEvent.keyDown(target, { key, repeat })
const seguir = () => fireEvent.click(screen.getByRole('button', { name: /Seguir/ }))
const salir = () => fireEvent.click(screen.getByLabelText('Salir del juego'))

async function mostrar(param: string | null) {
  useStore.getState().setRoute('jugar', param)
  await act(async () => { render(<StrictMode><PlayView /></StrictMode>) })
}

async function empezar(preguntas: Question[], escribir = false, juego = 'prueba') {
  make.mockResolvedValue(preguntas)
  await mostrar(juego)
  if (escribir) fireEvent.click(screen.getByText(/Escribiendo/))
  await act(async () => { fireEvent.click(screen.getByText('¡Empezar!')) })
}

async function volver(param: string | null = null) {
  cleanup()
  useStore.getState().setRoute('wiki', null)
  await mostrar(param)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})

afterEach(() => {
  if (screen.queryByLabelText('Salir del juego')) salir()
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('el segundo clic de Empezar o Seguir no marca el mapa ni evalúa la pregunta nueva', async () => {
  await empezar([lugar, { ...lugar, key: 'e' }])
  for (let i = 0; i < 2; i++) {
    esperar(399)
    act(() => mapa.tocar?.())
    expect(lugar.evaluate).toHaveBeenCalledTimes(i)
    esperar(1)
    act(() => {
      mapa.tocar?.()
      mapa.tocar?.()
    })
    expect(lugar.evaluate).toHaveBeenCalledTimes(i + 1)
    expect(screen.getByText(i ? '210 pts' : '100 pts')).toBeTruthy()
    esperar()
    seguir()
  }
})

it('ignora clics y atajos 1–4 recién al mostrar cada pregunta y acepta a los 400 ms', async () => {
  await empezar([primera, segunda])
  for (const q of [primera, segunda]) {
    esperar(399)
    fireEvent.click(screen.getByText('Uno'))
    for (const key of ['1', '2', '3', '4']) tecla(key)
    expect(screen.getByText(q.prompt)).toBeTruthy()
    esperar(1)
    tecla('1', true)
    expect(screen.queryByText(/Seguir/)).toBeNull()
    if (q === primera) tecla('1')
    else fireEvent.click(screen.getByText('Uno'))
    esperar()
    seguir()
  }
  expect(screen.getByText('210 puntos')).toBeTruthy()
})

it('deja escribir enseguida pero espera para aceptar el texto', async () => {
  await empezar([primera], true)
  const campo = screen.getByRole('textbox')
  fireEvent.change(campo, { target: { value: 'Uno' } })
  esperar(399)
  fireEvent.click(screen.getByText('OK'))
  expect(screen.queryByText(/Seguir/)).toBeNull()
  esperar(1)
  fireEvent.click(screen.getByText('OK'))
  expect(screen.getByText('100 pts')).toBeTruthy()
})

it('el doble Enter del año y dos Seguir rápidos no saltean el resultado ni la pregunta siguiente', async () => {
  await empezar([anio, segunda])
  const campo = screen.getByLabelText('Año exacto')
  esperar(399)
  tecla('Enter', false, campo)
  fireEvent.click(screen.getByText(/Es en/))
  esperar(1)
  tecla('Enter', true, campo)
  expect(screen.queryByText(/Seguir/)).toBeNull()
  tecla('Enter', false, campo)
  tecla('Enter')
  esperar(399)
  seguir()
  esperar(1)
  tecla('Enter', true)
  expect(screen.getByText(/Fue en/)).toBeTruthy()
  const boton = screen.getByRole('button', { name: /Seguir/ })
  act(() => {
    boton.click()
    boton.click()
  })
  tecla('Enter')
  expect(screen.getByText('Segunda')).toBeTruthy()
  expect(screen.getByText('Uno')).toBeTruthy()
})

it('al volver mantiene pistas, puntaje, racha y mapa sin volver a responder ni pedir preguntas', async () => {
  const onShow = vi.fn()
  const onReveal = vi.fn()
  await empezar([primera, { ...segunda, onShow, onReveal }])
  expect(make).toHaveBeenCalledTimes(1)
  esperar()
  tecla('1')
  esperar()
  tecla('Enter')
  tecla('p')
  await volver()
  expect(screen.getByText(/2\/2/)).toBeTruthy()
  expect(screen.getByText(/Pista B/)).toBeTruthy()
  expect(screen.getByText('100 pts')).toBeTruthy()
  esperar()
  tecla('1')
  onShow.mockClear()
  onReveal.mockClear()
  await volver('prueba')
  expect(make).toHaveBeenCalledTimes(1)
  expect(onShow.mock.invocationCallOrder[0]).toBeLessThan(onReveal.mock.invocationCallOrder[0])
  expect(setLabels).toHaveBeenLastCalledWith(true)
  expect(screen.getByText(/Racha x2/)).toBeTruthy()
  expect(screen.getByText('180 pts')).toBeTruthy()
  esperar()
  tecla('1')
  seguir()
  expect(screen.getByText('180 puntos')).toBeTruthy()
  await volver()
  expect(screen.getByText(/¿Jugamos/)).toBeTruthy()
})

it('recupera el modo y el borrador, y la cruz descarta la partida', async () => {
  await empezar([primera], true)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Un' } })
  await volver()
  expect(screen.getByDisplayValue('Un')).toBeTruthy()
  salir()
  await volver()
  expect(screen.getByText(/¿Jugamos/)).toBeTruthy()
})

it('empezar otro juego reemplaza la partida anterior', async () => {
  await empezar([primera])
  cleanup()
  await empezar([segunda], false, 'otro')
  await volver()
  expect(screen.getByText('Segunda')).toBeTruthy()
  expect(make).toHaveBeenCalledTimes(2)
})

it('si cambia de sección durante la carga espera la misma tanda', async () => {
  let resolver!: (qs: Question[]) => void
  const carga = new Promise<Question[]>((resolve) => { resolver = resolve })
  make.mockReturnValue(carga)
  await mostrar('prueba')
  fireEvent.click(screen.getByText('¡Empezar!'))
  await volver()
  esperar(1200)
  await act(async () => { resolver([primera]) })
  tecla('1')
  expect(screen.getByText('Uno')).toBeTruthy()
  expect(make).toHaveBeenCalledTimes(1)
})

it('retoma desde la barra sin agregar otra ruta y permite elegir Otros juegos al terminar', async () => {
  await empezar([primera])
  history.replaceState(null, '', '#/jugar')
  await volver()
  expect(location.hash).toBe('#/jugar')
  esperar()
  tecla('1')
  esperar()
  seguir()
  fireEvent.click(screen.getByText('Otros juegos'))
  expect(screen.getByText(/¿Jugamos/)).toBeTruthy()
})

it('al retomar provincias repone los polígonos antes de mostrar la pregunta', async () => {
  const onShow = vi.fn()
  await empezar([{ ...lugar, onShow }], false, 'provincias')
  vi.clearAllMocks()
  await volver()
  expect(setData).toHaveBeenCalledWith('admin1', capas)
  expect(vi.mocked(setData).mock.invocationCallOrder.at(-1)).toBeLessThan(onShow.mock.invocationCallOrder.at(-1)!)
})

it('al volver a un error muestra el toque sin reevaluar y después recupera la cámara anterior', async () => {
  const evaluate = vi.fn(() => ({ ok: false }))
  const camara = { center: [1, 2] as [number, number], zoom: 4, bearing: 0, pitch: 0 }
  await empezar([{ ...lugar, evaluate }, segunda])
  esperar()
  vi.mocked(getCamera).mockReturnValueOnce(camara)
  act(() => mapa.tocar?.())
  await volver()
  expect(evaluate).toHaveBeenCalledTimes(1)
  expect(setQuizLine).toHaveBeenCalledWith([1, 2], lugar.reveal?.label)
  vi.mocked(setCamera).mockClear()
  esperar()
  seguir()
  expect(setCamera).toHaveBeenCalledWith(camara)
  expect(screen.getByText('Segunda')).toBeTruthy()
})

it('en 844×390 encuadra la respuesta entre los carteles laterales', async () => {
  vi.stubGlobal('innerHeight', 390)
  vi.stubGlobal('innerWidth', 844)
  await empezar([lugar])
  esperar()
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.querySelector('h2') ? new DOMRect(12, 80, 270, 180) : new DOMRect(562, 80, 270, 260)
  })
  act(() => mapa.tocar?.())
  esperar(20)
  const area = vi.mocked(fitBounds).mock.calls[0][1]!.area!
  expect(area.left).toBeGreaterThanOrEqual(282)
  expect(area.right).toBeGreaterThanOrEqual(282)
  expect(844 - area.left - area.right).toBeGreaterThan(200)
  expect(390 - area.top - area.bottom).toBeGreaterThan(180)
})
