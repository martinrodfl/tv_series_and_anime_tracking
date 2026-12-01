import { describe, expect, it, vi } from 'vitest'
import { AniListError, createAniListService } from './anilist.service'

const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init })

const pageBody = (media: unknown[], pageInfo: unknown = { currentPage: 1, hasNextPage: true }) => ({
  data: { Page: { pageInfo, media } },
})

const serviceWith = (fetchImpl: () => Promise<Response>) => {
  const fetchMock = vi.fn(fetchImpl)
  return { fetchMock, service: createAniListService(fetchMock) }
}

describe('searchAnime', () => {
  it('envía la consulta paginada y transforma la respuesta a tipos internos', async () => {
    const { service, fetchMock } = serviceWith(async () =>
      jsonResponse(
        pageBody([
          {
            id: 21,
            title: { romaji: 'One Piece', english: null },
            coverImage: { large: 'https://img/large.jpg', medium: 'https://img/medium.jpg' },
            episodes: null,
            nextAiringEpisode: { episode: 1100 },
            status: 'RELEASING',
            format: 'TV',
            startDate: { year: 1999, month: 10, day: 20 },
            endDate: { year: null, month: null, day: null },
          },
        ]),
      ),
    )

    const result = await service.searchAnime('  one piece ', { page: 2, perPage: 5 })

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://graphql.anilist.co')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string).variables).toEqual({ search: 'one piece', page: 2, perPage: 5 })
    expect(result).toEqual({
      page: 1,
      hasNextPage: true,
      items: [
        {
          anilistId: 21,
          title: { romaji: 'One Piece', english: null },
          coverUrl: 'https://img/large.jpg',
          format: 'TV',
          airingStatus: 'RELEASING',
          episodes: null,
          nextEpisode: 1100,
          startDate: { year: 1999, month: 10, day: 20 },
          endDate: null,
        },
      ],
    })
  })

  it('usa valores nulos para campos ausentes o inválidos y descarta items sin id válido', async () => {
    const { service } = serviceWith(async () =>
      jsonResponse(pageBody([{ id: 5, episodes: 0, coverImage: { medium: 'https://img/m.jpg' } }, { id: 'x' }, null])),
    )

    const { items } = await service.searchAnime('x')

    expect(items).toEqual([
      {
        anilistId: 5,
        title: { romaji: null, english: null },
        coverUrl: 'https://img/m.jpg',
        format: null,
        airingStatus: null,
        episodes: null,
        nextEpisode: null,
        startDate: null,
        endDate: null,
      },
    ])
  })

  it.each([
    ['año, mes y día', { year: 2023, month: 9, day: 29 }, { year: 2023, month: 9, day: 29 }],
    ['solo año y mes', { year: 2023, month: 9, day: null }, { year: 2023, month: 9, day: null }],
    ['solo año', { year: 2023, month: null, day: null }, { year: 2023, month: null, day: null }],
    ['día sin mes (se descarta el día)', { year: 2023, month: null, day: 5 }, { year: 2023, month: null, day: null }],
    ['mes fuera de rango', { year: 2023, month: 13, day: 5 }, { year: 2023, month: null, day: null }],
    ['sin año', { year: null, month: 9, day: 29 }, null],
    ['campo ausente', undefined, null],
    ['valor que no es objeto', '2023-09-29', null],
  ])('valida las fechas de emisión: %s', async (_name, raw, expected) => {
    const { service } = serviceWith(async () => jsonResponse(pageBody([{ id: 1, startDate: raw }])))
    expect((await service.searchAnime('x')).items[0].startDate).toEqual(expected)
  })

  it('no consulta la API con un texto vacío', async () => {
    const { service, fetchMock } = serviceWith(async () => jsonResponse({}))
    expect(await service.searchAnime('   ')).toEqual({ items: [], page: 1, hasNextPage: false })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reporta los errors de GraphQL aunque el HTTP sea 200', async () => {
    const { service } = serviceWith(async () => jsonResponse({ errors: [{ message: 'Boom' }], data: null }))
    await expect(service.searchAnime('x')).rejects.toMatchObject({ kind: 'graphql', message: expect.stringContaining('Boom') })
  })

  it('reporta los errors de GraphQL en respuestas HTTP 400', async () => {
    const { service } = serviceWith(async () => jsonResponse({ errors: [{ message: 'Bad query' }] }, { status: 400 }))
    await expect(service.searchAnime('x')).rejects.toMatchObject({ kind: 'graphql' })
  })

  it('reporta el límite de peticiones con el tiempo de espera', async () => {
    const { service } = serviceWith(async () => new Response('{}', { status: 429, headers: { 'Retry-After': '42' } }))
    await expect(service.searchAnime('x')).rejects.toMatchObject({ kind: 'rate-limit', retryAfterSeconds: 42 })
  })

  it('reporta el límite de peticiones aunque falte Retry-After', async () => {
    const { service } = serviceWith(async () => new Response('', { status: 429 }))
    const error = await service.searchAnime('x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AniListError)
    expect(error).toMatchObject({ kind: 'rate-limit', retryAfterSeconds: undefined })
  })

  it('reporta otros errores HTTP', async () => {
    const { service } = serviceWith(async () => new Response('oops', { status: 500 }))
    await expect(service.searchAnime('x')).rejects.toMatchObject({ kind: 'http' })
  })

  it('reporta los fallos de red', async () => {
    const { service } = serviceWith(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(service.searchAnime('x')).rejects.toMatchObject({ kind: 'network' })
  })

  it('propaga las cancelaciones sin convertirlas en errores de red', async () => {
    const { service } = serviceWith(async () => {
      throw new DOMException('Aborted', 'AbortError')
    })
    await expect(service.searchAnime('x')).rejects.toMatchObject({ name: 'AbortError' })
  })

  it.each([
    ['sin data', {}],
    ['sin media', { data: { Page: { pageInfo: {} } } }],
    ['no es JSON', 'texto'],
  ])('rechaza respuestas con forma inesperada (%s)', async (_name, body) => {
    const { service } = serviceWith(async () =>
      typeof body === 'string' ? new Response(body, { status: 200 }) : jsonResponse(body),
    )
    await expect(service.searchAnime('x')).rejects.toMatchObject({ kind: 'invalid-response' })
  })
})

describe('getAnimeById', () => {
  const media = {
    id: 154587,
    title: { romaji: 'Sousou no Frieren', english: 'Frieren' },
    coverImage: { large: 'https://img/l.jpg' },
    description: 'Primera línea.<br><br>\n(Fuente: <i>Alguien</i>)',
    genres: ['Adventure', 'Drama', 42, ''],
    episodes: 28,
    nextAiringEpisode: null,
    status: 'FINISHED',
    format: 'TV',
    startDate: { year: 2023, month: 9, day: 29 },
    endDate: { year: 2024, month: 3, day: 22 },
  }

  it('pide el anime por id y devuelve metadatos, géneros y descripción en texto plano', async () => {
    const { service, fetchMock } = serviceWith(async () => jsonResponse({ data: { Media: media } }))

    const detail = await service.getAnimeById(154587)

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).variables).toEqual({ id: 154587 })
    expect(detail).toEqual({
      anilistId: 154587,
      title: { romaji: 'Sousou no Frieren', english: 'Frieren' },
      coverUrl: 'https://img/l.jpg',
      format: 'TV',
      airingStatus: 'FINISHED',
      episodes: 28,
      nextEpisode: null,
      startDate: { year: 2023, month: 9, day: 29 },
      endDate: { year: 2024, month: 3, day: 22 },
      genres: ['Adventure', 'Drama'],
      description: 'Primera línea.\n\n(Fuente: Alguien)',
    })
  })

  it('usa descripción nula y géneros vacíos cuando faltan', async () => {
    const { service } = serviceWith(async () => jsonResponse({ data: { Media: { id: 3, description: '<br>' } } }))
    expect(await service.getAnimeById(3)).toMatchObject({ description: null, genres: [] })
  })

  it('reporta not-found cuando AniList responde 404', async () => {
    const { service } = serviceWith(async () =>
      jsonResponse({ errors: [{ message: 'Not Found.', status: 404 }], data: { Media: null } }, { status: 404 }),
    )
    await expect(service.getAnimeById(999999999)).rejects.toMatchObject({ kind: 'not-found' })
  })

  it('rechaza una respuesta sin Media', async () => {
    const { service } = serviceWith(async () => jsonResponse({ data: { Media: null } }))
    await expect(service.getAnimeById(1)).rejects.toMatchObject({ kind: 'invalid-response' })
  })
})

describe('getSeriesLinks', () => {
  const edge = (relationType: string, id: number, format: string | null, type = 'ANIME') => ({
    relationType,
    node: { id, type, format },
  })
  const media = (id: number, edges: unknown[], format = 'TV', startDate: unknown = { year: 2020, month: 4, day: 5 }) => ({
    id,
    format,
    startDate,
    relations: { edges },
  })

  it('pide los ids de una vez y se queda con las relaciones de la misma serie, incluidas películas', async () => {
    const { service, fetchMock } = serviceWith(async () =>
      jsonResponse({
        data: {
          Page: {
            media: [
              media(1, [
                edge('SEQUEL', 2, 'TV'),
                edge('SIDE_STORY', 3, 'MOVIE'),
                edge('PARENT', 4, 'OVA'),
                edge('PREQUEL', 5, 'SPECIAL'),
                edge('SEQUEL', 9, 'ONA'),
                edge('SIDE_STORY', 10, 'MUSIC'),
                edge('SPIN_OFF', 11, 'TV'),
                edge('SUMMARY', 12, 'MOVIE'),
                edge('ALTERNATIVE', 13, 'TV'),
                edge('CHARACTER', 14, 'TV'),
                edge('OTHER', 15, 'TV'),
                edge('SEQUEL', 6, 'TV', 'MANGA'),
                edge('SEQUEL', 7, null),
                edge('SEQUEL', 1, 'TV'),
                edge('SEQUEL', 2, 'TV'),
              ]),
              media(2, [edge('PREQUEL', 1, 'TV')], 'MOVIE', { year: 2021, month: null, day: null }),
              { id: 'x' },
            ],
          },
        },
      }),
    )

    const links = await service.getSeriesLinks([1, 2, 2])

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).variables).toEqual({ ids: [1, 2], perPage: 2 })
    expect(links).toEqual([
      { anilistId: 1, format: 'TV', startDate: { year: 2020, month: 4, day: 5 }, related: [2, 3, 4, 5, 9] },
      { anilistId: 2, format: 'MOVIE', startDate: { year: 2021, month: null, day: null }, related: [1] },
    ])
  })

  it('usa fecha nula cuando AniList no la informa', async () => {
    const { service } = serviceWith(async () =>
      jsonResponse({ data: { Page: { media: [media(1, [], 'TV', { year: null, month: null, day: null })] } } }),
    )
    expect((await service.getSeriesLinks([1]))[0].startDate).toBeNull()
  })

  it('divide en tandas de 50 y no consulta sin ids', async () => {
    const { service, fetchMock } = serviceWith(async () => jsonResponse({ data: { Page: { media: [] } } }))
    expect(await service.getSeriesLinks([])).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()

    await service.getSeriesLinks(Array.from({ length: 120 }, (_, i) => i + 1))

    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][]
    const sizes = calls.map(([, init]) => JSON.parse(init.body as string).variables.ids.length)
    expect(sizes).toEqual([50, 50, 20])
  })

  it('rechaza una respuesta con forma inesperada y propaga los errores de la API', async () => {
    const bad = serviceWith(async () => jsonResponse({ data: {} }))
    await expect(bad.service.getSeriesLinks([1])).rejects.toMatchObject({ kind: 'invalid-response' })
    const limited = serviceWith(async () => new Response('{}', { status: 429 }))
    await expect(limited.service.getSeriesLinks([1])).rejects.toMatchObject({ kind: 'rate-limit' })
  })
})

describe('getNoveltySources', () => {
  const node = (id: number, overrides: Record<string, unknown> = {}) => ({
    id,
    type: 'ANIME',
    format: 'TV',
    status: 'NOT_YET_RELEASED',
    episodes: null,
    title: { romaji: `Anime ${id}`, english: null },
    coverImage: { large: `https://img/${id}.jpg` },
    startDate: { year: 2027, month: 10, day: null },
    nextAiringEpisode: null,
    ...overrides,
  })

  it('devuelve estado, fechas, próximo episodio y solo las secuelas de tipo temporada', async () => {
    const { service, fetchMock } = serviceWith(async () =>
      jsonResponse({
        data: {
          Page: {
            media: [
              {
                id: 1,
                status: 'RELEASING',
                episodes: 24,
                startDate: { year: 2026, month: 1, day: 16 },
                nextAiringEpisode: { episode: 6, airingAt: 1_800_000_000 },
                relations: {
                  edges: [
                    { relationType: 'SEQUEL', node: node(2) },
                    { relationType: 'SEQUEL', node: node(2) },
                    { relationType: 'SEQUEL', node: node(3, { format: 'MOVIE' }) },
                    { relationType: 'SEQUEL', node: node(4, { type: 'MANGA' }) },
                    { relationType: 'PREQUEL', node: node(5) },
                    { relationType: 'SEQUEL', node: node(1) },
                    { relationType: 'SEQUEL', node: node(6, { status: 'RELEASING', nextAiringEpisode: { episode: 2, airingAt: 1_800_100_000 } }) },
                  ],
                },
              },
              { id: 'x' },
            ],
          },
        },
      }),
    )

    const [source] = await service.getNoveltySources([1, 1])

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).variables).toEqual({ ids: [1], perPage: 1 })
    expect(source).toMatchObject({
      anilistId: 1,
      status: 'RELEASING',
      episodes: 24,
      startDate: { year: 2026, month: 1, day: 16 },
      nextEpisode: 6,
      nextAiringAt: 1_800_000_000,
    })
    expect(source.sequels.map((s) => s.anilistId)).toEqual([2, 6])
    expect(source.sequels[0]).toMatchObject({
      title: { romaji: 'Anime 2', english: null },
      coverUrl: 'https://img/2.jpg',
      airingStatus: 'NOT_YET_RELEASED',
      startDate: { year: 2027, month: 10, day: null },
      nextAiringAt: null,
    })
    expect(source.sequels[1]).toMatchObject({ nextEpisode: 2, nextAiringAt: 1_800_100_000 })
  })

  it('usa valores nulos cuando faltan datos, divide en tandas y propaga errores', async () => {
    const { service, fetchMock } = serviceWith(async () => jsonResponse({ data: { Page: { media: [{ id: 7 }] } } }))
    expect((await service.getNoveltySources([7]))[0]).toEqual({
      anilistId: 7,
      status: null,
      startDate: null,
      episodes: null,
      nextEpisode: null,
      nextAiringAt: null,
      sequels: [],
    })
    expect(await service.getNoveltySources([])).toEqual([])

    fetchMock.mockClear()
    await service.getNoveltySources(Array.from({ length: 101 }, (_, i) => i + 1))
    expect(fetchMock).toHaveBeenCalledTimes(3)

    const limited = serviceWith(async () => new Response('{}', { status: 429 }))
    await expect(limited.service.getNoveltySources([1])).rejects.toMatchObject({ kind: 'rate-limit' })
  })
})
