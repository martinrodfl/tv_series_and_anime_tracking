import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { darkTheme } from '../app/theme'
import { animeRepository } from '../db/anime.repository'
import { db } from '../db/database'
import * as anilist from '../services/anilist.service'
import type { AnimeMetadata, LibraryEntryChanges } from '../types/anime'
import Library from './Library'

vi.mock('../services/anilist.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/anilist.service')>()),
  getSeasonLinks: vi.fn(),
}))

const getSeasonLinks = vi.mocked(anilist.getSeasonLinks)

const anime = (anilistId: number, romaji: string, overrides: Partial<AnimeMetadata> = {}): AnimeMetadata => ({
  anilistId,
  title: { romaji, english: null },
  coverUrl: null,
  format: 'TV',
  airingStatus: 'FINISHED',
  episodes: 10,
  nextEpisode: null,
  ...overrides,
})

async function seed(metadata: AnimeMetadata, changes: LibraryEntryChanges = {}, watchedUpTo = 0) {
  await animeRepository.addToLibrary(metadata)
  if (Object.keys(changes).length > 0) await animeRepository.updateLibraryEntry(metadata.anilistId, changes)
  if (watchedUpTo > 0) await animeRepository.markEpisodesUpTo(metadata.anilistId, watchedUpTo)
}

function renderLibrary(path = '/library') {
  const router = createMemoryRouter([{ path: '/library', element: <Library /> }], { initialEntries: [path] })
  render(
    <ThemeProvider theme={darkTheme}>
      <RouterProvider router={router} />
    </ThemeProvider>,
  )
  return router
}

const titles = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)

beforeEach(async () => {
  getSeasonLinks.mockReset()
  localStorage.clear()
  await db.library.clear()
  await db.watchedEpisodes.clear()
})

describe('/library', () => {
  beforeEach(async () => {
    await seed(anime(1, 'Naruto'), { userStatus: 'watching', rating: 7 }, 4)
    await seed(anime(2, 'Bleach', { episodes: null }), { userStatus: 'completed', favorite: true, rating: 9 })
    await seed(anime(3, 'Akira'), { userStatus: 'planned' })
  })

  it('muestra estado, puntuación y progreso (o "no disponible" sin total) de cada anime', async () => {
    renderLibrary()

    expect(await screen.findByText('4 / 10 (40 %)')).toBeInTheDocument()
    expect(screen.getByText('Progreso no disponible')).toBeInTheDocument()
    expect(screen.getByText('★ 9/10')).toBeInTheDocument()
    expect(screen.getByText('Mostrando 3 de 3')).toBeInTheDocument()
  })

  it('busca por título sin distinguir mayúsculas y lo guarda en la URL', async () => {
    const user = userEvent.setup()
    const router = renderLibrary()

    await user.type(await screen.findByRole('textbox', { name: 'Buscar en la biblioteca' }), 'BLEA')

    expect(titles()).toEqual(['Bleach'])
    expect(screen.getByText('Mostrando 1 de 3')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?q=BLEA')
  })

  it('filtra por estado y por favoritos', async () => {
    const user = userEvent.setup()
    renderLibrary()

    await user.click(await screen.findByRole('combobox', { name: 'Estado' }))
    await user.click(await screen.findByRole('option', { name: 'Viendo' }))
    expect(titles()).toEqual(['Naruto'])

    await user.click(screen.getByRole('combobox', { name: 'Estado' }))
    await user.click(await screen.findByRole('option', { name: 'Todos' }))
    await user.click(screen.getByRole('button', { name: 'Solo favoritos' }))
    expect(titles()).toEqual(['Bleach'])
  })

  it('ordena por título y por puntuación', async () => {
    const user = userEvent.setup()
    renderLibrary('/library?sort=title')
    expect(await screen.findByText('Mostrando 3 de 3')).toBeInTheDocument()
    expect(titles()).toEqual(['Akira', 'Bleach', 'Naruto'])

    await user.click(screen.getByRole('combobox', { name: 'Ordenar por' }))
    await user.click(await screen.findByRole('option', { name: 'Mejor puntuados' }))
    expect(titles()).toEqual(['Bleach', 'Naruto', 'Akira'])
  })

  it('ignora valores inválidos de la URL y permite limpiar los filtros', async () => {
    const user = userEvent.setup()
    renderLibrary('/library?status=nada&sort=raro&q=zzz')

    expect(await screen.findByText('Ningún anime coincide con los filtros.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(titles()).toHaveLength(3)
  })

  it('permite cambiar a la vista compacta, que muestra estado, progreso y puntuación en una línea', async () => {
    const user = userEvent.setup()
    renderLibrary()

    expect(await screen.findByRole('button', { name: 'Vista de tarjetas' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Vista compacta' }))

    expect(screen.getByRole('button', { name: 'Vista compacta' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Viendo · 4 / 10 (40 %) · ★ 7/10')).toBeInTheDocument()
    expect(screen.getByText('Completado · Progreso no disponible · ★ 9/10')).toBeInTheDocument()
    expect(screen.queryByText('TV · 10 episodios')).not.toBeInTheDocument()
    expect(titles()).toHaveLength(3)
  })

  it('recuerda la vista elegida y pulsar la vista activa no la deshace', async () => {
    const user = userEvent.setup()
    renderLibrary()
    await user.click(await screen.findByRole('button', { name: 'Vista compacta' }))
    await user.click(screen.getByRole('button', { name: 'Vista compacta' }))
    expect(screen.getByRole('button', { name: 'Vista compacta' })).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('anime-tracker:library-view')).toBe('compact')
    cleanup()

    renderLibrary()
    expect(await screen.findByRole('button', { name: 'Vista compacta' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('ignora un valor guardado inválido y usa las tarjetas', async () => {
    localStorage.setItem('anime-tracker:library-view', 'otra')
    renderLibrary()
    expect(await screen.findByRole('button', { name: 'Vista de tarjetas' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('en la vista compacta se puede marcar favorito y quitar con confirmación', async () => {
    localStorage.setItem('anime-tracker:library-view', 'compact')
    const user = userEvent.setup()
    renderLibrary()

    await user.click(await screen.findByRole('button', { name: 'Favorito: «Akira»' }))
    await waitFor(async () => expect((await animeRepository.getLibraryEntry(3))?.favorite).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Quitar «Akira» de la biblioteca' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Quitar' }))
    await waitFor(async () => expect(await animeRepository.getLibraryEntry(3)).toBeUndefined())
  })

  it('cambia el favorito desde la tarjeta y se guarda', async () => {
    const user = userEvent.setup()
    renderLibrary()

    await user.click(await screen.findByRole('button', { name: 'Favorito: «Akira»' }))

    await waitFor(async () => expect((await animeRepository.getLibraryEntry(3))?.favorite).toBe(true))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Favorito: «Akira»' })).toHaveAttribute('aria-pressed', 'true'))
  })

  it('quita un anime sin progreso solo tras confirmar', async () => {
    const user = userEvent.setup()
    renderLibrary()

    await user.click(await screen.findByRole('button', { name: 'Quitar «Akira» de la biblioteca' }))
    const dialog = await screen.findByRole('dialog', { name: '¿Quitar de la biblioteca?' })
    expect(dialog).toHaveTextContent('se quitará de tu biblioteca junto con su estado, puntuación y favorito')
    expect(await animeRepository.getLibraryEntry(3)).toBeDefined()

    await user.click(within(dialog).getByRole('button', { name: 'Quitar' }))

    await waitFor(async () => expect(await animeRepository.getLibraryEntry(3)).toBeUndefined())
    await waitFor(() => expect(titles()).not.toContain('Akira'))
  })

  it('con progreso la confirmación lo indica: cancelar no borra y confirmar borra también los episodios', async () => {
    const user = userEvent.setup()
    renderLibrary()

    await user.click(await screen.findByRole('button', { name: 'Quitar «Naruto» de la biblioteca' }))
    const dialog = await screen.findByRole('dialog', { name: '¿Quitar de la biblioteca?' })
    expect(within(dialog).getByText(/4 episodios vistos registrados/)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await animeRepository.getLibraryEntry(1)).toBeDefined()
    expect(await animeRepository.getWatchedEpisodes(1)).toHaveLength(4)

    await user.click(screen.getByRole('button', { name: 'Quitar «Naruto» de la biblioteca' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Quitar' }))

    await waitFor(async () => expect(await animeRepository.getLibraryEntry(1)).toBeUndefined())
    expect(await animeRepository.getWatchedEpisodes(1)).toEqual([])
  })
})

describe('/library: temporadas', () => {
  const links = [
    { anilistId: 10, format: 'TV', prequels: [], sequels: [11] },
    { anilistId: 11, format: 'TV', prequels: [10], sequels: [] },
  ]

  beforeEach(async () => {
    await seed(anime(10, 'Frieren', { episodes: 28 }), { userStatus: 'watching' }, 10)
    await seed(anime(11, 'Frieren Season 2', { episodes: 10 }), {}, 2)
    await seed(anime(20, 'Naruto'))
  })

  async function detectAndConfirm(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Detectar temporadas' }))
    const dialog = await screen.findByRole('dialog', { name: 'Temporadas encontradas' })
    await user.click(within(dialog).getByRole('button', { name: 'Agrupar seleccionadas' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  }

  it('propone la serie con sus temporadas en orden y no agrupa nada hasta confirmar', async () => {
    getSeasonLinks.mockResolvedValue(links)
    const user = userEvent.setup()
    renderLibrary()

    await user.click(await screen.findByRole('button', { name: 'Detectar temporadas' }))

    const dialog = await screen.findByRole('dialog', { name: 'Temporadas encontradas' })
    expect(within(dialog).getByRole('checkbox', { name: 'Frieren (2 temporadas)' })).toBeChecked()
    expect(within(dialog).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Frieren', 'Frieren Season 2'])
    expect(getSeasonLinks).toHaveBeenCalledWith(expect.arrayContaining([10, 11, 20]))
    expect((await animeRepository.getLibraryEntry(10))?.seriesId).toBeNull()

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect((await animeRepository.getLibraryEntry(10))?.seriesId).toBeNull()
    expect(titles()).toContain('Frieren Season 2')
  })

  it('al confirmar muestra una fila por serie con el progreso conjunto y las temporadas al abrirla', async () => {
    getSeasonLinks.mockResolvedValue(links)
    const user = userEvent.setup()
    renderLibrary()

    await detectAndConfirm(user)

    await waitFor(() => expect(titles()).toEqual(['Naruto', 'Frieren']))
    expect(screen.getByText('2 temporadas · 12 / 38 (32 %)')).toBeInTheDocument()
    expect(await animeRepository.getLibraryEntry(11)).toMatchObject({ seriesId: 10, seriesOrder: 2 })
    expect(screen.queryByText('Frieren Season 2')).not.toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: 'Temporadas de «Frieren»' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByText('Frieren Season 2')).toBeInTheDocument()
    expect(screen.getByText('2 / 10 (20 %)')).toBeInTheDocument()
  })

  it('en la vista compacta indica el número de temporada dentro de la serie', async () => {
    localStorage.setItem('anime-tracker:library-view', 'compact')
    await animeRepository.setSeries([
      { anilistId: 10, seriesId: 10, seriesOrder: 1 },
      { anilistId: 11, seriesId: 10, seriesOrder: 2 },
    ])
    const user = userEvent.setup()
    renderLibrary()

    await user.click(await screen.findByRole('button', { name: 'Temporadas de «Frieren»' }))

    expect(await screen.findByText('Temporada 1 · Viendo · 10 / 28 (36 %)')).toBeInTheDocument()
    expect(screen.getByText('Temporada 2 · Planeado · 2 / 10 (20 %)')).toBeInTheDocument()
  })

  it('agrupar no altera el seguimiento ni la fecha de modificación', async () => {
    const before = await animeRepository.getLibraryEntry(11)
    getSeasonLinks.mockResolvedValue(links)
    const user = userEvent.setup()
    renderLibrary()

    await detectAndConfirm(user)

    await waitFor(async () => expect((await animeRepository.getLibraryEntry(11))?.seriesId).toBe(10))
    expect(await animeRepository.getLibraryEntry(11)).toMatchObject({ updatedAt: before?.updatedAt, userStatus: before?.userStatus })
    expect(await animeRepository.getWatchedEpisodes(11)).toHaveLength(2)
  })

  it('avisa cuando no hay nada por agrupar', async () => {
    getSeasonLinks.mockResolvedValue([])
    renderLibrary()

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Detectar temporadas' }))

    expect(await screen.findByText('No hay temporadas nuevas por agrupar.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('muestra el error de AniList sin modificar nada', async () => {
    getSeasonLinks.mockRejectedValue(new anilist.AniListError('rate-limit', 'Demasiadas peticiones a AniList.'))
    renderLibrary()

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Detectar temporadas' }))

    expect(await screen.findByText('Demasiadas peticiones a AniList.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Detectar temporadas' })).toBeEnabled()
  })

  it('permite sacar una temporada de la serie y separar la serie completa', async () => {
    await animeRepository.setSeries([
      { anilistId: 10, seriesId: 10, seriesOrder: 1 },
      { anilistId: 11, seriesId: 10, seriesOrder: 2 },
    ])
    const user = userEvent.setup()
    renderLibrary()

    await user.click(await screen.findByRole('button', { name: 'Temporadas de «Frieren»' }))
    await user.click(await screen.findByRole('button', { name: 'Sacar «Frieren Season 2» de la serie' }))

    await waitFor(async () => expect(await animeRepository.getLibraryEntry(11)).toMatchObject({ seriesId: null }))
    // Con una sola temporada la serie deja de mostrarse como grupo.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Temporadas de «Frieren»' })).not.toBeInTheDocument())
    expect(titles()).toEqual(expect.arrayContaining(['Frieren', 'Frieren Season 2', 'Naruto']))
    expect(await animeRepository.getWatchedEpisodes(11)).toHaveLength(2)
  })

  it('separar la serie deja todas sus temporadas sueltas', async () => {
    await animeRepository.setSeries([
      { anilistId: 10, seriesId: 10, seriesOrder: 1 },
      { anilistId: 11, seriesId: 10, seriesOrder: 2 },
    ])
    renderLibrary()

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Separar la serie «Frieren»' }))

    await waitFor(async () => expect(await animeRepository.getLibraryEntry(10)).toMatchObject({ seriesId: null }))
    expect(await animeRepository.getLibraryEntry(11)).toMatchObject({ seriesId: null })
    await waitFor(() => expect(titles()).toHaveLength(3))
  })

  it('los filtros se aplican a las temporadas y una serie con una sola visible se muestra suelta', async () => {
    await animeRepository.setSeries([
      { anilistId: 10, seriesId: 10, seriesOrder: 1 },
      { anilistId: 11, seriesId: 10, seriesOrder: 2 },
    ])
    renderLibrary('/library?status=watching')

    expect(await screen.findByText('Mostrando 1 de 3')).toBeInTheDocument()
    expect(titles()).toEqual(['Frieren'])
    expect(screen.queryByRole('button', { name: /Temporadas de/ })).not.toBeInTheDocument()
  })
})
