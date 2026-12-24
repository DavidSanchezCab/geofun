// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { loadCountries, type CountryIndex } from '../../lib/geo'
import { useStore } from '../../store'
import { Welcome } from '../Welcome'

vi.mock('../../lib/geo', () => ({ loadCountries: vi.fn() }))
vi.mock('../../lib/sound', () => ({ play: () => {} }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each([
  ['la primera visita', true],
  ['quien ya pasó la bienvenida', false],
])('%s: si no bajan los países avisa, y reintentar los vuelve a pedir', async (_name, welcome) => {
  const load = vi.mocked(loadCountries).mockReset().mockRejectedValue(new TypeError('Failed to fetch'))
  const reload = vi.fn()
  vi.stubGlobal('location', { reload })
  useStore.setState({ view: 'explorar', mapReady: true, welcome, panel: null })
  render(<Welcome />)
  await screen.findByText('No pude descargar los países')
  expect(screen.queryByRole('dialog')).toBeNull()

  // sigue sin red: vuelve el aviso, sin recargar
  fireEvent.click(screen.getByText('Reintentar'))
  expect(screen.getByText(/Cargando el mundo/)).toBeTruthy()
  fireEvent.click(await screen.findByText('Reintentar'))
  expect(reload).not.toHaveBeenCalled()

  // vuelve la red
  await screen.findByText('Reintentar')
  load.mockResolvedValue({} as CountryIndex)
  fireEvent.click(screen.getByText('Reintentar'))
  await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce())
  expect(load).toHaveBeenCalledTimes(4)
})
