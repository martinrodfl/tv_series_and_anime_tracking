import { describe, expect, it } from 'vitest'
import type { LibraryEntry, SeasonLinks } from '../types/anime'
import { groupLibrary, summarizeSeriesProgress, suggestSeries, toAssignments } from './series'

const entry = (anilistId: number, overrides: Partial<LibraryEntry> = {}): LibraryEntry => ({
  anilistId,
  title: { romaji: `Anime ${anilistId}`, english: null },
  coverUrl: null,
  format: 'TV',
  airingStatus: 'FINISHED',
  episodes: 12,
  nextEpisode: null,
  userStatus: 'planned',
  favorite: false,
  rating: null,
  addedAt: anilistId,
  updatedAt: anilistId,
  seriesId: null,
  seriesOrder: null,
  ...overrides,
})

const link = (anilistId: number, prequels: number[] = [], sequels: number[] = [], format = 'TV'): SeasonLinks => ({
  anilistId,
  format,
  prequels,
  sequels,
})

describe('suggestSeries', () => {
  it('une temporadas vecinas y las ordena de la primera a la última, vengan las relaciones del lado que vengan', () => {
    // 3 es secuela de 2, que es secuela de 1; 1 solo conoce su secuela y 3 solo su precuela.
    const suggestions = suggestSeries(
      [entry(30), entry(10), entry(20)],
      [link(10, [], [20]), link(20, [10], [30]), link(30, [20], [])],
    )

    expect(suggestions).toEqual([
      {
        seriesId: 10,
        members: [
          { anilistId: 10, order: 1 },
          { anilistId: 20, order: 2 },
          { anilistId: 30, order: 3 },
        ],
      },
    ])
  })

  it('el orden sigue la cadena y no los ids', () => {
    const [suggestion] = suggestSeries([entry(1), entry(2)], [link(1, [2], []), link(2, [], [1])])
    expect(suggestion.members.map((m) => m.anilistId)).toEqual([2, 1])
    expect(suggestion.seriesId).toBe(2)
  })

  it('no agrupa películas, OVAs ni anime que no están en la biblioteca', () => {
    const suggestions = suggestSeries(
      [entry(1), entry(2, { format: 'MOVIE' }), entry(4, { format: null })],
      [link(1, [], [2, 3]), link(2, [1], [], 'MOVIE'), link(4, [], [1])],
    )
    expect(suggestions).toEqual([])
  })

  it('forma grupos separados e ignora los anime sin relaciones', () => {
    const suggestions = suggestSeries(
      [entry(1), entry(2), entry(5), entry(6), entry(9)],
      [link(1, [], [2]), link(5, [], [6]), link(9)],
    )
    expect(suggestions.map((s) => s.seriesId)).toEqual([1, 5])
  })

  it('ante una rama (dos secuelas) ordena por profundidad y luego por id', () => {
    const [suggestion] = suggestSeries([entry(1), entry(3), entry(2)], [link(1, [], [3, 2])])
    expect(suggestion.members.map((m) => m.anilistId)).toEqual([1, 2, 3])
  })

  it('un ciclo raro de AniList no cuelga la detección', () => {
    const [suggestion] = suggestSeries([entry(1), entry(2)], [link(1, [], [2]), link(2, [], [1])])
    expect(suggestion.members.map((m) => m.anilistId)).toEqual([1, 2])
  })

  it('no repropone un grupo que ya está agrupado igual, pero sí uno incompleto', () => {
    const grouped = [entry(1, { seriesId: 1, seriesOrder: 1 }), entry(2, { seriesId: 1, seriesOrder: 2 })]
    const links = [link(1, [], [2]), link(2, [1], [])]
    expect(suggestSeries(grouped, links)).toEqual([])

    const withNewSeason = [...grouped, entry(3)]
    expect(suggestSeries(withNewSeason, [...links, link(3, [2], [])])[0].members).toHaveLength(3)
  })

  it('ignora relaciones hacia sí mismo y repetidas', () => {
    const [suggestion] = suggestSeries([entry(1), entry(2)], [link(1, [1], [2, 2]), link(2, [1], [])])
    expect(suggestion.members).toHaveLength(2)
  })
})

describe('toAssignments', () => {
  it('convierte las sugerencias en asignaciones para guardar', () => {
    expect(toAssignments([{ seriesId: 4, members: [{ anilistId: 4, order: 1 }, { anilistId: 9, order: 2 }] }])).toEqual([
      { anilistId: 4, seriesId: 4, seriesOrder: 1 },
      { anilistId: 9, seriesId: 4, seriesOrder: 2 },
    ])
  })
})

describe('groupLibrary', () => {
  const s = (id: number, order: number) => entry(id, { seriesId: 1, seriesOrder: order })

  it('junta las temporadas donde aparece la primera de la lista y las ordena por temporada', () => {
    const items = groupLibrary([entry(50), s(2, 2), entry(60), s(1, 1), s(3, 3)])

    expect(items.map((i) => (i.kind === 'single' ? i.entry.anilistId : `serie ${i.seriesId}`))).toEqual([50, 'serie 1', 60])
    const series = items[1]
    expect(series.kind === 'series' && series.members.map((m) => m.anilistId)).toEqual([1, 2, 3])
  })

  it('una serie con una sola temporada visible se muestra como un anime suelto', () => {
    const items = groupLibrary([s(2, 2), entry(5)])
    expect(items.every((i) => i.kind === 'single')).toBe(true)
  })

  it('trata como sueltos los datos antiguos sin series', () => {
    const legacy = { ...entry(1) } as Partial<LibraryEntry>
    delete legacy.seriesId
    expect(groupLibrary([legacy as LibraryEntry])).toEqual([{ kind: 'single', entry: legacy }])
  })
})

describe('summarizeSeriesProgress', () => {
  it('suma lo visto y lo disponible de cada temporada', () => {
    const members = [entry(1, { episodes: 12 }), entry(2, { episodes: 24, nextEpisode: 4 })]
    expect(summarizeSeriesProgress(members, new Map([[1, 6], [2, 1]]))).toEqual({ watched: 7, available: 15, percent: (7 / 15) * 100 })
  })

  it('no cuenta más vistos que emitidos en una temporada', () => {
    expect(summarizeSeriesProgress([entry(1, { episodes: 10 })], new Map([[1, 15]])).watched).toBe(10)
  })

  it('si una temporada no tiene total conocido, el progreso no está disponible', () => {
    const members = [entry(1, { episodes: 12 }), entry(2, { episodes: null })]
    expect(summarizeSeriesProgress(members, new Map([[1, 3]]))).toEqual({ watched: 3, available: null, percent: null })
  })
})
