import { ThemeProvider } from '@mui/material/styles'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { animeRepository } from '../db/anime.repository'
import { db } from '../db/database'
import { resetNoveltyStore, updateNoveltyState } from '../hooks/noveltiesStore'
import { createTestRouter } from './router'
import { darkTheme } from './theme'

// El detalle consulta AniList: aquí la petición queda pendiente para no salir a la red.
vi.mock('../services/anilist.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/anilist.service')>()),
  getAnimeById: vi.fn(() => new Promise(() => {})),
  getNoveltySources: vi.fn(async () => []),
}))

function mockViewport(isDesktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: isDesktop,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  )
}

function renderAt(path: string) {
  return render(
    <ThemeProvider theme={darkTheme}>
      <RouterProvider router={createTestRouter([path])} />
    </ThemeProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('rutas', () => {
  it.each([
    ['/', 'Inicio'],
    ['/library', 'Biblioteca'],
    ['/search', 'Buscar'],
    ['/anime/21', 'Detalle del anime'],
    ['/no-existe', 'Página no encontrada'],
  ])('%s muestra el título "%s"', (path, title) => {
    mockViewport(true)
    renderAt(path)
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  })

  it('/anime/:id consulta el anime y rechaza ids inválidos', () => {
    mockViewport(true)
    const { unmount } = renderAt('/anime/21')
    expect(screen.getByRole('progressbar', { name: 'Cargando anime' })).toBeInTheDocument()
    unmount()

    renderAt('/anime/abc')
    expect(screen.getByRole('alert')).toHaveTextContent('no es válido')
  })
})

describe.each([
  ['escritorio', true],
  ['móvil', false],
])('navegación en %s', (_name, isDesktop) => {
  it('permite navegar entre las secciones y marca la activa', async () => {
    mockViewport(isDesktop)
    const user = userEvent.setup()
    renderAt('/')

    const nav = screen.getByRole('navigation', { name: 'Navegación principal' })
    expect(nav).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Biblioteca' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Biblioteca' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Buscar' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Buscar' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Inicio' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Inicio' })).toBeInTheDocument()
  })
})

describe('punto de novedades en el menú', () => {
  beforeEach(async () => {
    localStorage.clear()
    resetNoveltyStore()
    await db.library.clear()
    await db.watchedEpisodes.clear()
  })

  const seedWithSequel = async () => {
    await animeRepository.addToLibrary({
      anilistId: 1,
      title: { romaji: 'Frieren', english: null },
      coverUrl: null,
      format: 'TV',
      airingStatus: 'FINISHED',
      episodes: 12,
      nextEpisode: null,
    })
    await animeRepository.updateLibraryEntry(1, { userStatus: 'completed' })
    // Consulta reciente y de la misma biblioteca: no hace falta volver a consultar.
    updateNoveltyState(() => ({
      checkedAt: Date.now(),
      signature: '1',
      sources: [
        {
          anilistId: 1,
          status: 'FINISHED',
          startDate: null,
          episodes: 12,
          nextEpisode: null,
          nextAiringAt: null,
          sequels: [
            {
              anilistId: 2,
              title: { romaji: 'Frieren 2', english: null },
              coverUrl: null,
              format: 'TV',
              airingStatus: 'NOT_YET_RELEASED',
              episodes: null,
              nextEpisode: null,
              startDate: { year: 2027, month: 10, day: null },
              nextAiringAt: null,
            },
          ],
        },
      ],
    }))
  }

  it.each([
    ['escritorio', true],
    ['móvil', false],
  ])('aparece en Inicio si hay avisos sin ver y se apaga al entrar a verlos (%s)', async (_name, isDesktop) => {
    mockViewport(isDesktop)
    await seedWithSequel()
    const user = userEvent.setup()
    renderAt('/library')

    const inicio = await screen.findByRole('link', { name: 'Inicio' })
    await waitFor(() => expect(inicio).toHaveAttribute('title', 'Hay novedades'))
    expect(screen.getByRole('link', { name: 'Biblioteca' })).not.toHaveAttribute('title')

    await user.click(inicio)

    expect(await screen.findByText('Frieren 2')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('title'))
  })

  it('no aparece si no hay avisos', async () => {
    mockViewport(true)
    renderAt('/library')
    const inicio = await screen.findByRole('link', { name: 'Inicio' })
    expect(inicio).not.toHaveAttribute('title')
  })
})
