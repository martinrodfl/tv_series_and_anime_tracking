import { describe, expect, it } from 'vitest'
import type { LibraryEntry, NoveltySource, PartialDate, SequelInfo } from '../types/anime'
import { buildNovelties, describeAiringIn, describeStart } from './novelties'

// 15 de junio de 2026, mediodía (hora local).
const NOW = new Date(2026, 5, 15, 12, 0, 0)

const date = (year: number, month: number | null = null, day: number | null = null): PartialDate => ({ year, month, day })

const entry = (anilistId: number, overrides: Partial<LibraryEntry> = {}): LibraryEntry => ({
  anilistId,
  title: { romaji: `Anime ${anilistId}`, english: null },
  coverUrl: null,
  format: 'TV',
  airingStatus: 'FINISHED',
  episodes: 12,
  nextEpisode: null,
  userStatus: 'completed',
  favorite: false,
  rating: null,
  addedAt: 1,
  updatedAt: 1,
  seriesId: null,
  seriesOrder: null,
  ...overrides,
})

const sequel = (anilistId: number, overrides: Partial<SequelInfo> = {}): SequelInfo => ({
  anilistId,
  title: { romaji: `Secuela ${anilistId}`, english: null },
  coverUrl: null,
  format: 'TV',
  airingStatus: 'NOT_YET_RELEASED',
  episodes: null,
  nextEpisode: null,
  startDate: null,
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

const build = (entries: LibraryEntry[], sources: NoveltySource[], watched: [number, number][] = []) =>
  buildNovelties(entries, sources, new Map(watched), NOW)

describe('describeStart', () => {
  it('con día exacto cuenta los días', () => {
    expect(describeStart(date(2026, 8, 14), NOW)).toBe('en 60 días · 14 ago 2026')
    expect(describeStart(date(2026, 6, 16), NOW)).toBe('mañana · 16 jun 2026')
    expect(describeStart(date(2026, 6, 15), NOW)).toBe('se estrena hoy')
  })

  it('con solo mes o año lo dice así, sin inventar el día', () => {
    expect(describeStart(date(2027, 10), NOW)).toBe('octubre de 2027')
    expect(describeStart(date(2027), NOW)).toBe('2027')
  })

  it('sin fecha lo indica, y una fecha ya pasada sin estreno se señala como sin confirmar', () => {
    expect(describeStart(null, NOW)).toBe('fecha por confirmar')
    expect(describeStart(date(2026, 6, 1), NOW)).toBe('fecha prevista ya pasada (1 jun 2026); aún sin confirmar')
  })

  it('cuenta días de calendario aunque se consulte a otra hora del día', () => {
    expect(describeStart(date(2026, 6, 16), new Date(2026, 5, 15, 23, 59))).toBe('mañana · 16 jun 2026')
    expect(describeStart(date(2026, 6, 16), new Date(2026, 5, 15, 0, 1))).toBe('mañana · 16 jun 2026')
  })
})

describe('describeAiringIn', () => {
  const at = (ms: number) => Math.floor((NOW.getTime() + ms) / 1000)

  it('da horas o días según falte', () => {
    expect(describeAiringIn(at(20 * 60_000), NOW)).toBe('en menos de 1 h')
    expect(describeAiringIn(at(5 * 3_600_000), NOW)).toBe('en 5 h')
    expect(describeAiringIn(at(3 * 86_400_000), NOW)).toBe('en 3 días')
  })

  it('devuelve null si no hay dato o ya pasó', () => {
    expect(describeAiringIn(null, NOW)).toBeNull()
    expect(describeAiringIn(at(-1000), NOW)).toBeNull()
  })
})

describe('buildNovelties: secuelas', () => {
  it('avisa de una secuela próxima de algo completado, con la cuenta atrás', () => {
    const [novelty] = build(
      [entry(1)],
      [source(1, { sequels: [sequel(2, { startDate: date(2026, 8, 14) })] })],
    )

    expect(novelty).toMatchObject({
      key: 'seq:2:upcoming',
      group: 'upcoming',
      addable: true,
      context: 'Secuela de «Anime 1»',
      detail: 'en 60 días · 14 ago 2026',
    })
    expect(novelty.anime.anilistId).toBe(2)
  })

  it('avisa de una secuela que ya salió y de cuántos episodios', () => {
    const [novelty] = build(
      [entry(1, { userStatus: 'watching' })],
      [source(1, { sequels: [sequel(2, { airingStatus: 'RELEASING', nextEpisode: 2, nextAiringAt: Math.floor(NOW.getTime() / 1000) + 3 * 86_400 })] })],
    )

    expect(novelty).toMatchObject({ key: 'seq:2:released', group: 'released' })
    expect(novelty.detail).toBe('ya salió el episodio 1 · próximo episodio en 3 días')
  })

  it('no avisa de secuelas terminadas, ya agregadas, repetidas ni de series abandonadas o solo planeadas', () => {
    const finished = sequel(2, { airingStatus: 'FINISHED' })
    const novelties = build(
      [entry(1), entry(3, { userStatus: 'dropped' }), entry(4, { userStatus: 'planned' }), entry(5), entry(6)],
      [
        source(1, { sequels: [finished, sequel(9)] }),
        source(3, { sequels: [sequel(10)] }),
        source(4, { sequels: [sequel(11)] }),
        source(5, { sequels: [sequel(6)] }),
        source(6, { sequels: [sequel(9)] }),
      ],
    )

    expect(novelties.map((n) => n.key)).toEqual(['seq:9:upcoming'])
  })

  it('la misma secuela de dos anime se avisa una sola vez', () => {
    const novelties = build([entry(1), entry(2)], [source(1, { sequels: [sequel(9)] }), source(2, { sequels: [sequel(9)] })])
    expect(novelties).toHaveLength(1)
  })

  it('al pasar de próxima a emitiéndose cambia la clave, para que un descarte anterior no la oculte', () => {
    const upcoming = build([entry(1)], [source(1, { sequels: [sequel(2)] })])[0]
    const released = build([entry(1)], [source(1, { sequels: [sequel(2, { airingStatus: 'RELEASING', nextEpisode: 2 })] })])[0]
    expect(upcoming.key).not.toBe(released.key)
  })
})

describe('buildNovelties: anime de la biblioteca', () => {
  it('avisa de los que aún no se estrenan, también planeados', () => {
    const [novelty] = build(
      [entry(1, { userStatus: 'planned', airingStatus: 'NOT_YET_RELEASED' })],
      [source(1, { status: 'NOT_YET_RELEASED', startDate: date(2026, 6, 20) })],
    )
    expect(novelty).toMatchObject({ key: 'own:1:upcoming', group: 'upcoming', addable: false, context: 'En tu biblioteca', detail: 'en 5 días · 20 jun 2026' })
  })

  it('avisa cuando ya se estrenó algo que estaba guardado como sin estrenar', () => {
    const [novelty] = build(
      [entry(1, { userStatus: 'planned', airingStatus: 'NOT_YET_RELEASED' })],
      [source(1, { status: 'RELEASING', nextEpisode: 2 })],
    )
    expect(novelty).toMatchObject({ key: 'own:1:released', group: 'released', detail: 'ya salió el episodio 1' })
  })

  it('un anime abandonado nunca avisa', () => {
    expect(build([entry(1, { userStatus: 'dropped' })], [source(1, { status: 'NOT_YET_RELEASED' })])).toEqual([])
  })
})

describe('buildNovelties: episodios nuevos', () => {
  const airing = (overrides: Partial<NoveltySource> = {}) => source(1, { status: 'RELEASING', nextEpisode: 6, ...overrides })

  it('avisa de los episodios que faltan por ver de lo que se está viendo', () => {
    const [novelty] = build([entry(1, { userStatus: 'watching', airingStatus: 'RELEASING' })], [airing()], [[1, 3]])
    expect(novelty).toMatchObject({ key: 'ep:1:5', group: 'episodes', detail: 'salió el episodio 5 · te faltan 2 episodios' })
  })

  it('usa el singular y suma el próximo episodio si se conoce', () => {
    const nextAt = Math.floor(NOW.getTime() / 1000) + 2 * 86_400
    const [novelty] = build([entry(1, { userStatus: 'watching' })], [airing({ nextAiringAt: nextAt })], [[1, 4]])
    expect(novelty.detail).toBe('salió el episodio 5 · te falta 1 episodio · próximo en 2 días')
  })

  it('no avisa si ya se vio todo lo emitido, no se está viendo o ya no se emite', () => {
    expect(build([entry(1, { userStatus: 'watching' })], [airing()], [[1, 5]])).toEqual([])
    expect(build([entry(1, { userStatus: 'completed' })], [airing()], [[1, 0]])).toEqual([])
    expect(build([entry(1, { userStatus: 'watching' })], [source(1, { status: 'FINISHED', nextEpisode: null })], [[1, 0]])).toEqual([])
  })

  it('al llegar un episodio nuevo cambia la clave y se vuelve a avisar', () => {
    const a = build([entry(1, { userStatus: 'watching' })], [airing({ nextEpisode: 6 })])[0]
    const b = build([entry(1, { userStatus: 'watching' })], [airing({ nextEpisode: 7 })])[0]
    expect(a.key).not.toBe(b.key)
  })

  it('no duplica el aviso de «ya salió» con el de episodios en el estreno', () => {
    const novelties = build(
      [entry(1, { userStatus: 'watching', airingStatus: 'NOT_YET_RELEASED' })],
      [airing({ nextEpisode: 2 })],
    )
    expect(novelties.map((n) => n.group)).toEqual(['released'])
  })
})

describe('buildNovelties: orden', () => {
  it('ordena los próximos por fecha, con los de fecha desconocida al final', () => {
    const novelties = build(
      [entry(1)],
      [
        source(1, {
          sequels: [
            sequel(2, { startDate: null }),
            sequel(3, { startDate: date(2027) }),
            sequel(4, { startDate: date(2026, 9, 1) }),
            sequel(5, { startDate: date(2026, 8, 14) }),
          ],
        }),
      ],
    )
    expect(novelties.map((n) => n.anime.anilistId)).toEqual([5, 4, 3, 2])
  })

  it('ignora anime sin datos frescos', () => {
    expect(build([entry(1)], [])).toEqual([])
  })
})
