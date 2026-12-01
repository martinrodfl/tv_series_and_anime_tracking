import { describe, expect, it } from 'vitest'
import type { LibraryEntry, PartialDate, SeriesLinks } from '../types/anime'
import {
  describeSeriesContents,
  describeSeriesPart,
  groupLibrary,
  summarizeSeriesProgress,
  suggestSeries,
  toAssignments,
} from './series'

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

const day = (year: number, month: number | null = null, dayOfMonth: number | null = null): PartialDate => ({
  year,
  month,
  day: dayOfMonth,
})

const link = (
  anilistId: number,
  related: number[] = [],
  startDate: PartialDate | null = null,
  format = 'TV',
): SeriesLinks => ({ anilistId, format, startDate, related })

describe('suggestSeries', () => {
  it('ordena por fecha de estreno aunque los ids vayan en otro orden', () => {
    const [suggestion] = suggestSeries(
      [entry(30), entry(10), entry(20)],
      [link(30, [20], day(2024)), link(10, [20], day(2022)), link(20, [10, 30], day(2023))],
    )

    expect(suggestion.seriesId).toBe(10)
    expect(suggestion.members).toEqual([
      { anilistId: 10, order: 1 },
      { anilistId: 20, order: 2 },
      { anilistId: 30, order: 3 },
    ])
  })

  it('coloca una película estrenada entre la temporada 1 y la 2 justo entre ellas', () => {
    // Como Demon Slayer: T1 → película → T2; la película es lo único que enlaza T1 con T2.
    const [suggestion] = suggestSeries(
      [entry(1), entry(2, { format: 'TV' }), entry(3, { format: 'MOVIE' })],
      [link(1, [3], day(2019, 4, 6)), link(3, [1, 2], day(2020, 10, 16), 'MOVIE'), link(2, [3], day(2021, 12, 5))],
    )

    expect(suggestion.members.map((m) => m.anilistId)).toEqual([1, 3, 2])
  })

  it('incluye películas, OVAs y especiales, pero no la música ni los anime que no están en la biblioteca', () => {
    const suggestions = suggestSeries(
      [entry(1), entry(2, { format: 'OVA' }), entry(3, { format: 'SPECIAL' }), entry(4, { format: 'MUSIC' })],
      [link(1, [2, 3, 4, 99], day(2020)), link(2, [1], day(2021), 'OVA'), link(3, [1], day(2022), 'SPECIAL'), link(4, [1], null, 'MUSIC')],
    )
    expect(suggestions).toHaveLength(1)
    expect(suggestions[0].members.map((m) => m.anilistId)).toEqual([1, 2, 3])
  })

  it('basta con que un lado conozca la relación', () => {
    const [suggestion] = suggestSeries([entry(1), entry(2)], [link(1, [], day(2020)), link(2, [1], day(2021))])
    expect(suggestion.members.map((m) => m.anilistId)).toEqual([1, 2])
  })

  it('forma grupos separados e ignora los anime sin relaciones', () => {
    const suggestions = suggestSeries(
      [entry(1), entry(2), entry(5), entry(6), entry(9)],
      [link(1, [2]), link(5, [6]), link(9)],
    )
    expect(suggestions.map((s) => s.seriesId)).toEqual([1, 5])
  })

  it('los que no tienen fecha van al final y las fechas parciales se comparan por año y mes', () => {
    const [suggestion] = suggestSeries(
      [entry(1), entry(2), entry(3), entry(4)],
      [link(1, [2, 3, 4], null), link(2, [], day(2023, 5)), link(3, [], day(2023)), link(4, [], day(2022, 12, 31))],
    )
    expect(suggestion.members.map((m) => m.anilistId)).toEqual([4, 3, 2, 1])
  })

  it('con fechas iguales o ausentes desempata por id y no se cuelga con relaciones circulares', () => {
    const [suggestion] = suggestSeries([entry(2), entry(1)], [link(1, [2]), link(2, [1])])
    expect(suggestion.members.map((m) => m.anilistId)).toEqual([1, 2])
  })

  it('no repropone un grupo que ya está agrupado igual, pero sí uno incompleto', () => {
    const grouped = [entry(1, { seriesId: 1, seriesOrder: 1 }), entry(2, { seriesId: 1, seriesOrder: 2 })]
    const links = [link(1, [2], day(2020)), link(2, [1], day(2021))]
    expect(suggestSeries(grouped, links)).toEqual([])

    const withNewPart = [...grouped, entry(3, { format: 'MOVIE' })]
    expect(suggestSeries(withNewPart, [...links, link(3, [2], day(2022), 'MOVIE')])[0].members).toHaveLength(3)
  })

  it('un grupo ya guardado se repropone si ahora debería ordenarse distinto', () => {
    const grouped = [entry(1, { seriesId: 1, seriesOrder: 1 }), entry(2, { seriesId: 1, seriesOrder: 2 })]
    const links = [link(1, [2], day(2021)), link(2, [1], day(2020))]
    expect(suggestSeries(grouped, links)[0].members.map((m) => m.anilistId)).toEqual([2, 1])
  })

  it('ignora relaciones hacia sí mismo', () => {
    const [suggestion] = suggestSeries([entry(1), entry(2)], [link(1, [1, 2]), link(2, [1])])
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

  it('la serie se nombra por su primera temporada aunque una película sea más antigua', () => {
    const movie = entry(1, { seriesId: 1, seriesOrder: 1, format: 'MOVIE' })
    const items = groupLibrary([movie, s(2, 2), s(3, 3)])
    const series = items[0]
    expect(series.kind === 'series' && series.lead.anilistId).toBe(2)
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

describe('describeSeriesPart y describeSeriesContents', () => {
  const members = [
    entry(1, { format: 'TV' }),
    entry(2, { format: 'MOVIE' }),
    entry(3, { format: 'TV' }),
    entry(4, { format: 'OVA' }),
    entry(5, { format: 'SPECIAL' }),
    entry(6, { format: 'ONA' }),
  ]

  it('numera las temporadas solo entre sí y nombra el resto por su tipo', () => {
    expect(members.map((m) => describeSeriesPart(m, members))).toEqual([
      'Temporada 1',
      'Película',
      'Temporada 2',
      'OVA',
      'Especial',
      'Temporada 3',
    ])
  })

  it('resume el contenido con singular y plural', () => {
    expect(describeSeriesContents(members)).toBe('3 temporadas, 1 película, 1 OVA, 1 especial')
    expect(describeSeriesContents([entry(1), entry(2, { format: 'MOVIE' }), entry(3, { format: 'MOVIE' })])).toBe(
      '1 temporada, 2 películas',
    )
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
