import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { darkTheme } from '../app/theme'
import { animeRepository } from '../db/anime.repository'
import { db } from '../db/database'
import { getNoveltyState, resetNoveltyStore } from '../hooks/noveltiesStore'
import * as anilist from '../services/anilist.service'
import type { AnimeMetadata, NoveltySource, SequelInfo } from '../types/anime'
import { createBackup } from '../utils/backup'
import { downloadTextFile } from '../utils/download'
import Home from './Home'

vi.mock('../utils/download', () => ({ downloadTextFile: vi.fn() }))
vi.mock('../services/anilist.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/anilist.service')>()),
  getNoveltySources: vi.fn(),
}))

const getNoveltySources = vi.mocked(anilist.getNoveltySources)

const anime = (anilistId: number, romaji: string): AnimeMetadata => ({
  anilistId,
  title: { romaji, english: null },
  coverUrl: null,
  format: 'TV',
  airingStatus: 'FINISHED',
  episodes: 12,
  nextEpisode: null,
})

function renderHome() {
  const router = createMemoryRouter([{ path: '/', element: <Home /> }], { initialEntries: ['/'] })
  render(
    <ThemeProvider theme={darkTheme}>
      <RouterProvider router={router} />
    </ThemeProvider>,
  )
}

const backupFile = (content: unknown) =>
  new File([typeof content === 'string' ? content : JSON.stringify(content)], 'respaldo.json', {
    type: 'application/json',
  })

beforeEach(async () => {
  vi.useRealTimers()
  localStorage.clear()
  resetNoveltyStore()
  getNoveltySources.mockReset()
  getNoveltySources.mockResolvedValue([])
  vi.mocked(downloadTextFile).mockReset()
  await db.library.clear()
  await db.watchedEpisodes.clear()
})

describe('Inicio: resumen', () => {
  it('muestra el estado vacío y mantiene visible la copia de seguridad', async () => {
    renderHome()

    expect(await screen.findByText('Aún no hay anime en tu biblioteca.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Importar' })).toBeInTheDocument()
  })

  it('cuenta lo que hay y lo que se está viendo, y lista los últimos modificados', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    for (let id = 1; id <= 6; id++) {
      vi.setSystemTime(id * 1000)
      await animeRepository.addToLibrary(anime(id, `Anime ${id}`))
    }
    vi.setSystemTime(7000)
    await animeRepository.updateLibraryEntry(2, { userStatus: 'watching' })
    vi.setSystemTime(8000)
    await animeRepository.updateLibraryEntry(3, { userStatus: 'watching' })
    vi.setSystemTime(9000)
    await animeRepository.markEpisodeWatched(1, 1)
    renderHome()

    const total = (await screen.findByText('En tu biblioteca', { selector: 'p' })).previousElementSibling
    expect(total).toHaveTextContent('6')
    expect(screen.getByText('Viendo', { selector: 'p' }).previousElementSibling).toHaveTextContent('2')
    const recent = screen
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent)
      .filter((text) => text?.startsWith('Anime '))
    expect(recent).toEqual(['Anime 1', 'Anime 3', 'Anime 2', 'Anime 6', 'Anime 5'])
    expect(screen.queryByText('Anime 4')).not.toBeInTheDocument()
  })
})

describe('Inicio: copia de seguridad', () => {
  it('exporta un JSON con la biblioteca y el progreso', async () => {
    await animeRepository.addToLibrary(anime(1, 'Naruto'))
    await animeRepository.markEpisodesUpTo(1, 2)
    renderHome()

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Exportar' }))

    await waitFor(() => expect(downloadTextFile).toHaveBeenCalledTimes(1))
    const [filename, content] = vi.mocked(downloadTextFile).mock.calls[0]
    expect(filename).toMatch(/^anime-tracker-respaldo-\d{2}-\d{2}-\d{4}\.json$/)
    const parsed = JSON.parse(content)
    expect(parsed).toMatchObject({ app: 'anime-tracker', version: 2 })
    expect(parsed.library).toHaveLength(1)
    expect(parsed.watchedEpisodes).toHaveLength(2)
  })

  it('importa un respaldo válido tras confirmar, reemplazando los datos actuales', async () => {
    // Respaldo con 2 anime y 4 episodios vistos.
    await animeRepository.addToLibrary(anime(1, 'Actual'))
    await animeRepository.markEpisodeWatched(1, 1)
    await animeRepository.addToLibrary(anime(7, 'Importado'))
    await animeRepository.markEpisodesUpTo(7, 3)
    const { library, watchedEpisodes } = await animeRepository.exportData()
    const backup = createBackup(library, watchedEpisodes)

    // Estado actual distinto: 1 anime y 1 episodio visto.
    await db.library.clear()
    await db.watchedEpisodes.clear()
    await animeRepository.addToLibrary(anime(1, 'Actual'))
    await animeRepository.markEpisodeWatched(1, 1)
    const user = userEvent.setup()
    renderHome()

    await user.upload(await screen.findByLabelText('Archivo de copia de seguridad'), backupFile(backup))

    const dialog = await screen.findByRole('dialog', { name: '¿Reemplazar tus datos?' })
    expect(dialog).toHaveTextContent('El archivo contiene 2 anime y 4 episodios vistos')
    expect(dialog).toHaveTextContent('(1 anime y 1 episodio visto)')
    expect(await animeRepository.getLibraryEntry(7)).toBeUndefined()

    await user.click(within(dialog).getByRole('button', { name: 'Reemplazar' }))

    await waitFor(async () => expect(await animeRepository.getLibraryEntry(7)).toBeDefined())
    expect(await animeRepository.getWatchedEpisodes(7)).toHaveLength(3)
    expect(await screen.findByText('Copia de seguridad importada.')).toBeInTheDocument()
  })

  it('cancelar la confirmación no modifica nada', async () => {
    await animeRepository.addToLibrary(anime(1, 'Actual'))
    const backup = createBackup([], [])
    const user = userEvent.setup()
    renderHome()

    await user.upload(await screen.findByLabelText('Archivo de copia de seguridad'), backupFile(backup))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await animeRepository.getLibraryEntry(1)).toBeDefined()
  })

  it.each([
    ['no es JSON', 'esto no es json', /no es un JSON válido/],
    ['no es un respaldo de la app', { hola: 'mundo' }, /app:/],
    ['tiene datos inválidos', { ...createBackup([], []), library: [{ anilistId: 'x' }] }, /library\[0\]/],
  ])('rechaza un archivo que %s sin tocar los datos', async (_name, content, message) => {
    await animeRepository.addToLibrary(anime(1, 'Actual'))
    const user = userEvent.setup()
    renderHome()

    await user.upload(await screen.findByLabelText('Archivo de copia de seguridad'), backupFile(content))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await animeRepository.getLibraryEntry(1)).toBeDefined()
  })
})

describe('Inicio: novedades', () => {
  const NOW = new Date(2026, 5, 15, 12, 0, 0)

  const sequel = (anilistId: number, overrides: Partial<SequelInfo> = {}): SequelInfo => ({
    ...anime(anilistId, `Secuela ${anilistId}`),
    airingStatus: 'NOT_YET_RELEASED',
    episodes: null,
    startDate: { year: 2026, month: 8, day: 14 },
    nextAiringAt: null,
    ...overrides,
  })

  const source = (anilistId: number, overrides: Partial<NoveltySource> = {}): NoveltySource => ({
    anilistId,
    status: 'FINISHED',
    startDate: null,
    episodes: 12,
    nextEpisode: null,
    nextAiringAt: null,
    sequels: [],
    ...overrides,
  })

  const seedCompleted = async (id: number, title: string) => {
    await animeRepository.addToLibrary(anime(id, title))
    await animeRepository.updateLibraryEntry(id, { userStatus: 'completed' })
  }

  const withFixedDate = () => vi.useFakeTimers({ toFake: ['Date'], now: NOW })

  it('avisa de una secuela próxima con la cuenta atrás y permite agregarla', async () => {
    withFixedDate()
    await seedCompleted(1, 'Frieren')
    getNoveltySources.mockResolvedValue([source(1, { sequels: [sequel(2)] })])
    const user = userEvent.setup()
    renderHome()

    expect(await screen.findByRole('heading', { level: 2, name: 'Novedades' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Próximamente' })).toBeInTheDocument()
    expect(screen.getByText('Secuela de «Frieren»')).toBeInTheDocument()
    expect(screen.getByText('en 60 días · 14 ago 2026')).toBeInTheDocument()
    expect(getNoveltySources).toHaveBeenCalledWith([1], expect.anything())

    await user.click(screen.getByRole('button', { name: 'Agregar «Secuela 2» a la biblioteca' }))

    await waitFor(async () => expect(await animeRepository.getLibraryEntry(2)).toMatchObject({ userStatus: 'planned' }))
    await waitFor(() => expect(screen.queryByText('Secuela de «Frieren»')).not.toBeInTheDocument())
  })

  it('no ocupa lugar cuando no hay nada que avisar ni consulta con la biblioteca vacía', async () => {
    renderHome()
    expect(await screen.findByText('Aún no hay anime en tu biblioteca.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Novedades' })).not.toBeInTheDocument()
    expect(getNoveltySources).not.toHaveBeenCalled()

    cleanup()
    await seedCompleted(1, 'Frieren')
    renderHome()
    await screen.findByText('Frieren')
    await waitFor(() => expect(getNoveltySources).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('heading', { name: 'Novedades' })).not.toBeInTheDocument()
  })

  it('un aviso descartado no vuelve, y no se vuelve a consultar antes de 24 horas', async () => {
    withFixedDate()
    await seedCompleted(1, 'Frieren')
    getNoveltySources.mockResolvedValue([source(1, { sequels: [sequel(2), sequel(3, { startDate: null })] })])
    const user = userEvent.setup()
    renderHome()

    await user.click(await screen.findByRole('button', { name: 'Descartar aviso de «Secuela 2»' }))
    expect(screen.queryByText('Secuela 2')).not.toBeInTheDocument()
    expect(screen.getByText('fecha por confirmar')).toBeInTheDocument()
    expect(getNoveltyState().dismissed).toEqual(['seq:2:upcoming'])

    cleanup()
    resetNoveltyStore() // como al reabrir la app: se vuelve a leer lo guardado
    renderHome()

    expect(await screen.findByText('Secuela 3')).toBeInTheDocument()
    expect(screen.queryByText('Secuela 2')).not.toBeInTheDocument()
    expect(getNoveltySources).toHaveBeenCalledTimes(1)
  })

  it('vuelve a consultar pasadas 24 horas o si cambia la biblioteca, y «Actualizar» consulta a mano', async () => {
    withFixedDate()
    await seedCompleted(1, 'Frieren')
    getNoveltySources.mockResolvedValue([source(1, { sequels: [sequel(2)] })])
    const user = userEvent.setup()
    renderHome()
    await screen.findByText('Secuela 2')

    await user.click(screen.getByRole('button', { name: 'Actualizar' }))
    await waitFor(() => expect(getNoveltySources).toHaveBeenCalledTimes(2))

    cleanup()
    await seedCompleted(5, 'Naruto')
    renderHome()
    await waitFor(() => expect(getNoveltySources).toHaveBeenCalledTimes(3))
    expect(getNoveltySources).toHaveBeenLastCalledWith([1, 5], expect.anything())

    cleanup()
    vi.setSystemTime(new Date(NOW.getTime() + 25 * 3_600_000))
    renderHome()
    await waitFor(() => expect(getNoveltySources).toHaveBeenCalledTimes(4))
  })

  it('si AniList falla muestra el aviso, no reintenta solo y deja reintentar con «Actualizar»', async () => {
    await seedCompleted(1, 'Frieren')
    getNoveltySources.mockRejectedValueOnce(new anilist.AniListError('rate-limit', 'Demasiadas peticiones a AniList.'))
    getNoveltySources.mockResolvedValueOnce([source(1, { sequels: [sequel(2)] })])
    const user = userEvent.setup()
    renderHome()

    expect(await screen.findByText('Demasiadas peticiones a AniList.')).toBeInTheDocument()
    expect(getNoveltySources).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Actualizar' }))

    expect(await screen.findByText('Secuela 2')).toBeInTheDocument()
    expect(screen.queryByText('Demasiadas peticiones a AniList.')).not.toBeInTheDocument()
  })

  it('con datos guardados sigue mostrando los avisos aunque la consulta falle (sin conexión)', async () => {
    withFixedDate()
    await seedCompleted(1, 'Frieren')
    getNoveltySources.mockResolvedValueOnce([source(1, { sequels: [sequel(2)] })])
    renderHome()
    await screen.findByText('Secuela 2')

    cleanup()
    getNoveltySources.mockRejectedValue(new anilist.AniListError('network', 'No se pudo conectar con AniList.'))
    vi.setSystemTime(new Date(NOW.getTime() + 30 * 3_600_000))
    renderHome()

    expect(await screen.findByText('No se pudo conectar con AniList.')).toBeInTheDocument()
    expect(screen.getByText('Secuela 2')).toBeInTheDocument()
  })

  it('avisa de episodios nuevos y se actualiza al marcarlos, sin volver a consultar', async () => {
    withFixedDate()
    await animeRepository.addToLibrary({ ...anime(1, 'Frieren'), airingStatus: 'RELEASING', episodes: null, nextEpisode: 6 })
    await animeRepository.updateLibraryEntry(1, { userStatus: 'watching' })
    await animeRepository.markEpisodesUpTo(1, 3)
    getNoveltySources.mockResolvedValue([source(1, { status: 'RELEASING', nextEpisode: 6 })])
    renderHome()

    expect(await screen.findByRole('heading', { level: 3, name: 'Episodios nuevos' })).toBeInTheDocument()
    expect(screen.getByText('salió el episodio 5 · te faltan 2 episodios')).toBeInTheDocument()

    await animeRepository.markEpisodesUpTo(1, 5)

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Novedades' })).not.toBeInTheDocument())
    expect(getNoveltySources).toHaveBeenCalledTimes(1)
  })

  it('avisa de lo que ya salió y de lo de la biblioteca que aún no se estrena', async () => {
    withFixedDate()
    await seedCompleted(1, 'Frieren')
    await animeRepository.addToLibrary({ ...anime(7, 'Pendiente'), airingStatus: 'NOT_YET_RELEASED' })
    getNoveltySources.mockResolvedValue([
      source(1, { sequels: [sequel(2, { airingStatus: 'RELEASING', nextEpisode: 2 })] }),
      source(7, { status: 'NOT_YET_RELEASED', startDate: { year: 2027, month: 10, day: null } }),
    ])
    renderHome()

    expect(await screen.findByRole('heading', { level: 3, name: 'Ya salió' })).toBeInTheDocument()
    const section = screen.getByRole('region', { name: 'Novedades' })
    expect(within(section).getByText('ya salió el episodio 1')).toBeInTheDocument()
    expect(within(section).getByText('En tu biblioteca')).toBeInTheDocument()
    expect(within(section).getByText('octubre de 2027')).toBeInTheDocument()
  })

  it('marca los avisos como vistos al mostrarlos', async () => {
    withFixedDate()
    await seedCompleted(1, 'Frieren')
    getNoveltySources.mockResolvedValue([source(1, { sequels: [sequel(2)] })])
    renderHome()

    await screen.findByText('Secuela 2')

    await waitFor(() => expect(getNoveltyState().seen).toEqual(['seq:2:upcoming']))
  })
})
