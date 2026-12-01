import type { LibraryEntry, SeasonLinks, SeriesAssignment } from '../types/anime'
import { calculateProgress, getAvailableEpisodes } from './progress'

/** Formatos que se consideran «temporadas»; películas, OVAs y especiales no se agrupan. */
export const SEASON_FORMATS: readonly string[] = ['TV', 'ONA', 'TV_SHORT']

const isSeasonFormat = (format: string | null): boolean => format !== null && SEASON_FORMATS.includes(format)

export interface SeriesSuggestion {
  /** Id de AniList de la primera temporada: identifica la serie. */
  seriesId: number
  /** Temporadas en orden de la cadena precuela → secuela (order empieza en 1). */
  members: { anilistId: number; order: number }[]
}

/** Ordena los ids de un grupo siguiendo precuela → secuela; los empates (ramas) y los ciclos se resuelven por id. */
function orderMembers(ids: number[], edges: [number, number][]): number[] {
  const depth = new Map<number, number>(ids.map((id) => [id, 0]))
  const incoming = new Map<number, number>(ids.map((id) => [id, 0]))
  for (const [, to] of edges) incoming.set(to, (incoming.get(to) ?? 0) + 1)

  const queue = ids.filter((id) => incoming.get(id) === 0)
  const visited = new Set<number>()
  while (queue.length > 0) {
    const current = queue.shift()!
    visited.add(current)
    for (const [from, to] of edges) {
      if (from !== current) continue
      depth.set(to, Math.max(depth.get(to) ?? 0, (depth.get(current) ?? 0) + 1))
      incoming.set(to, (incoming.get(to) ?? 0) - 1)
      if (incoming.get(to) === 0) queue.push(to)
    }
  }
  // Los que quedan sin visitar forman un ciclo (datos raros de AniList): van al final.
  const rank = (id: number) => (visited.has(id) ? (depth.get(id) ?? 0) : Number.MAX_SAFE_INTEGER)
  return [...ids].sort((a, b) => rank(a) - rank(b) || a - b)
}

/**
 * Propone series a partir de las relaciones de AniList. Solo une anime de la biblioteca con formato de temporada
 * y vecinos directos (precuela/secuela). Se omiten los grupos que ya están agrupados tal cual.
 */
export function suggestSeries(entries: LibraryEntry[], links: SeasonLinks[]): SeriesSuggestion[] {
  const eligible = new Map(entries.filter((entry) => isSeasonFormat(entry.format)).map((entry) => [entry.anilistId, entry]))

  // Aristas precuela → secuela entre anime elegibles, sin repetir.
  const edgeKeys = new Set<string>()
  const edges: [number, number][] = []
  const addEdge = (from: number, to: number) => {
    const key = `${from}>${to}`
    if (from === to || edgeKeys.has(key) || !eligible.has(from) || !eligible.has(to)) return
    edgeKeys.add(key)
    edges.push([from, to])
  }
  for (const link of links) {
    if (!eligible.has(link.anilistId) || !isSeasonFormat(link.format)) continue
    for (const prequel of link.prequels) addEdge(prequel, link.anilistId)
    for (const sequel of link.sequels) addEdge(link.anilistId, sequel)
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
  for (const [from, to] of edges) parent.set(find(from), find(to))

  const components = new Map<number, number[]>()
  for (const id of new Set(edges.flat())) {
    const root = find(id)
    components.set(root, [...(components.get(root) ?? []), id])
  }

  const suggestions: SeriesSuggestion[] = []
  for (const ids of components.values()) {
    const ordered = orderMembers(ids, edges.filter(([from]) => ids.includes(from)))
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
  | { kind: 'series'; seriesId: number; /** Temporadas por orden; la primera da nombre a la serie. */ members: LibraryEntry[] }

/**
 * Junta las temporadas de una misma serie en un solo elemento. Respeta el orden de entrada: la serie aparece
 * donde aparece su primera temporada. Una serie con una sola temporada visible se muestra como un anime suelto.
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
      items.push({ kind: 'series', seriesId: entry.seriesId!, members: sorted })
    }
  }
  return items
}

/** Progreso conjunto de una serie: suma lo visto de cada temporada; si alguna no tiene total conocido, no hay total. */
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
