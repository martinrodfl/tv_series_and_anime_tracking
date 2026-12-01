import type { LibraryEntry, PartialDate, SeriesAssignment, SeriesLinks } from '../types/anime'
import { calculateProgress, getAvailableEpisodes } from './progress'

/** Formatos que pueden formar parte de una serie; la música no. */
export const SERIES_FORMATS: readonly string[] = ['TV', 'TV_SHORT', 'ONA', 'MOVIE', 'OVA', 'SPECIAL']

/** Formatos que cuentan como «temporada» (el resto son películas, OVAs o especiales). */
export const SEASON_FORMATS: readonly string[] = ['TV', 'TV_SHORT', 'ONA']

/**
 * Relaciones de AniList que unen anime de una misma serie. Quedan fuera los spin-offs, los resúmenes,
 * las versiones alternativas y los cruces de personajes, que no son la misma historia.
 */
export const SERIES_RELATION_TYPES: readonly string[] = ['PREQUEL', 'SEQUEL', 'SIDE_STORY', 'PARENT']

const isSeriesFormat = (format: string | null): boolean => format !== null && SERIES_FORMATS.includes(format)

export interface SeriesSuggestion {
  /** Id de AniList del anime más antiguo de la serie: identifica la serie. */
  seriesId: number
  /** Contenido en orden cronológico por fecha de estreno (order empieza en 1). */
  members: { anilistId: number; order: number }[]
}

/** Clave comparable de una fecha parcial; sin año va al final. Un mes o día que falta cuenta como el primero. */
function dateKey(date: PartialDate | null | undefined): number {
  return date ? date.year * 10_000 + (date.month ?? 0) * 100 + (date.day ?? 0) : Number.MAX_SAFE_INTEGER
}

/**
 * Propone series a partir de las relaciones de AniList. Une anime de la biblioteca que sean vecinos directos
 * (precuela, secuela, historia paralela o principal) y los ordena por fecha de estreno.
 * Se omiten los grupos que ya están agrupados tal cual.
 */
export function suggestSeries(entries: LibraryEntry[], links: SeriesLinks[]): SeriesSuggestion[] {
  const eligible = new Map(entries.filter((entry) => isSeriesFormat(entry.format)).map((entry) => [entry.anilistId, entry]))
  const dates = new Map(links.map((link) => [link.anilistId, link.startDate]))

  // Vecinos sin dirección: basta que uno de los dos lados conozca la relación.
  const edges = new Set<string>()
  for (const link of links) {
    if (!eligible.has(link.anilistId) || !isSeriesFormat(link.format)) continue
    for (const other of link.related) {
      if (other === link.anilistId || !eligible.has(other)) continue
      edges.add(`${Math.min(link.anilistId, other)}:${Math.max(link.anilistId, other)}`)
    }
  }

  // Componentes conexos (union-find).
  const parent = new Map<number, number>()
  const find = (id: number): number => {
    const p = parent.get(id) ?? id
    if (p === id) return id
    const root = find(p)
    parent.set(id, root)
    return root
  }
  const linked = new Set<number>()
  for (const edge of edges) {
    const [a, b] = edge.split(':').map(Number)
    parent.set(find(a), find(b))
    linked.add(a)
    linked.add(b)
  }

  const components = new Map<number, number[]>()
  for (const id of linked) {
    const root = find(id)
    components.set(root, [...(components.get(root) ?? []), id])
  }

  const suggestions: SeriesSuggestion[] = []
  for (const ids of components.values()) {
    const ordered = [...ids].sort((a, b) => dateKey(dates.get(a)) - dateKey(dates.get(b)) || a - b)
    const seriesId = ordered[0]
    const unchanged = ordered.every((id, index) => {
      const entry = eligible.get(id)
      return entry?.seriesId === seriesId && entry.seriesOrder === index + 1
    })
    if (!unchanged) suggestions.push({ seriesId, members: ordered.map((anilistId, index) => ({ anilistId, order: index + 1 })) })
  }
  return suggestions.sort((a, b) => a.seriesId - b.seriesId)
}

export function toAssignments(suggestions: SeriesSuggestion[]): SeriesAssignment[] {
  return suggestions.flatMap(({ seriesId, members }) =>
    members.map(({ anilistId, order }) => ({ anilistId, seriesId, seriesOrder: order })),
  )
}

export type LibraryItem =
  | { kind: 'single'; entry: LibraryEntry }
  | {
      kind: 'series'
      seriesId: number
      /** Contenido en orden cronológico. */
      members: LibraryEntry[]
      /** Da nombre y portada a la serie: la primera temporada, o la primera parte si no hay ninguna. */
      lead: LibraryEntry
    }

/**
 * Junta las partes de una misma serie en un solo elemento. Respeta el orden de entrada: la serie aparece
 * donde aparece su primera temporada. Una serie con una sola parte visible se muestra como un anime suelto.
 */
export function groupLibrary(entries: LibraryEntry[]): LibraryItem[] {
  const bySeries = new Map<number, LibraryEntry[]>()
  for (const entry of entries) {
    if (entry.seriesId == null) continue
    bySeries.set(entry.seriesId, [...(bySeries.get(entry.seriesId) ?? []), entry])
  }

  const items: LibraryItem[] = []
  const placed = new Set<number>()
  for (const entry of entries) {
    const members = entry.seriesId == null ? undefined : bySeries.get(entry.seriesId)
    if (!members || members.length < 2) {
      items.push({ kind: 'single', entry })
    } else if (!placed.has(entry.seriesId!)) {
      placed.add(entry.seriesId!)
      const sorted = [...members].sort(
        (a, b) => (a.seriesOrder ?? Number.MAX_SAFE_INTEGER) - (b.seriesOrder ?? Number.MAX_SAFE_INTEGER) || a.anilistId - b.anilistId,
      )
      const lead = sorted.find((member) => seriesPartKind(member) === 'season') ?? sorted[0]
      items.push({ kind: 'series', seriesId: entry.seriesId!, members: sorted, lead })
    }
  }
  return items
}

export type SeriesPartKind = 'season' | 'movie' | 'ova' | 'special'

export function seriesPartKind(entry: Pick<LibraryEntry, 'format'>): SeriesPartKind {
  if (entry.format === 'MOVIE') return 'movie'
  if (entry.format === 'OVA') return 'ova'
  if (entry.format === 'SPECIAL') return 'special'
  return 'season'
}

/** «Temporada 2», «Película», «OVA» o «Especial»; las temporadas se cuentan solo entre sí. */
export function describeSeriesPart(member: LibraryEntry, members: LibraryEntry[]): string {
  const kind = seriesPartKind(member)
  if (kind === 'movie') return 'Película'
  if (kind === 'ova') return 'OVA'
  if (kind === 'special') return 'Especial'
  const seasonNumber = members.filter((m) => seriesPartKind(m) === 'season').findIndex((m) => m.anilistId === member.anilistId) + 1
  return `Temporada ${seasonNumber}`
}

/** Resumen del contenido de una serie: «2 temporadas, 1 película». */
export function describeSeriesContents(members: LibraryEntry[]): string {
  const count = (kind: SeriesPartKind) => members.filter((member) => seriesPartKind(member) === kind).length
  const labels: [SeriesPartKind, string, string][] = [
    ['season', 'temporada', 'temporadas'],
    ['movie', 'película', 'películas'],
    ['ova', 'OVA', 'OVAs'],
    ['special', 'especial', 'especiales'],
  ]
  return labels
    .map(([kind, one, many]) => ({ n: count(kind), text: count(kind) === 1 ? one : many }))
    .filter(({ n }) => n > 0)
    .map(({ n, text }) => `${n} ${text}`)
    .join(', ')
}

/** Progreso conjunto de una serie: suma lo visto de cada parte; si alguna no tiene total conocido, no hay total. */
export function summarizeSeriesProgress(
  members: LibraryEntry[],
  watchedCounts: Map<number, number>,
): { watched: number; available: number | null; percent: number | null } {
  let watched = 0
  let available: number | null = 0
  for (const member of members) {
    const memberWatched = watchedCounts.get(member.anilistId) ?? 0
    const memberAvailable = getAvailableEpisodes(member)
    if (memberAvailable === null || available === null) {
      available = null
      watched += memberWatched
    } else {
      available += memberAvailable
      watched += Math.min(memberWatched, memberAvailable)
    }
  }
  return { watched, available, percent: calculateProgress(watched, available) }
}
