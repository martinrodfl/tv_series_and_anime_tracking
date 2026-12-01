import type { AnimeMetadata, LibraryEntry, NoveltySource, PartialDate } from '../types/anime'
import { formatPartialDate, getDisplayTitle } from './anime'

export type NoveltyGroup = 'released' | 'upcoming' | 'episodes'

export interface Novelty {
  /** Identifica el aviso para descartarlo o marcarlo como visto; cambia cuando el aviso cambia de fase. */
  key: string
  group: NoveltyGroup
  /** Anime del aviso: el que se abre y, si `addable`, el que se puede agregar a la biblioteca. */
  anime: AnimeMetadata
  /** Verdadero para secuelas que aún no están en la biblioteca. */
  addable: boolean
  /** Contexto: «Secuela de «X»» o «En tu biblioteca». */
  context: string
  detail: string
  sortKey: number
}

const MONTHS_LONG = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]
const DAY_MS = 86_400_000

const dateKey = (date: PartialDate | null): number =>
  date ? date.year * 10_000 + (date.month ?? 0) * 100 + (date.day ?? 0) : Number.MAX_SAFE_INTEGER

/**
 * Cuándo se estrena, según lo que AniList informe: con día exacto cuenta los días; con solo mes o año lo dice así.
 * Nunca completa un día o un mes que no se conoce.
 */
export function describeStart(startDate: PartialDate | null, now: Date): string {
  if (!startDate) return 'fecha por confirmar'
  const { year, month, day } = startDate
  if (month === null) return String(year)
  if (day === null) return `${MONTHS_LONG[month - 1]} de ${year}`

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((new Date(year, month - 1, day).getTime() - today.getTime()) / DAY_MS)
  const date = formatPartialDate(startDate)
  if (days > 1) return `en ${days} días · ${date}`
  if (days === 1) return `mañana · ${date}`
  if (days === 0) return 'se estrena hoy'
  return `fecha prevista ya pasada (${date}); aún sin confirmar`
}

/** «en 3 días», «en 5 h»; null si ya pasó (el dato guardado se quedó viejo). */
export function describeAiringIn(airingAt: number | null, now: Date): string | null {
  if (airingAt === null) return null
  const diff = airingAt * 1000 - now.getTime()
  if (diff <= 0) return null
  if (diff < 3_600_000) return 'en menos de 1 h'
  if (diff < DAY_MS) return `en ${Math.round(diff / 3_600_000)} h`
  return `en ${Math.round(diff / DAY_MS)} días`
}

function describeReleased(nextEpisode: number | null, nextAiringAt: number | null, now: Date): string {
  const aired = nextEpisode !== null ? nextEpisode - 1 : null
  const base = aired !== null && aired >= 1 ? `ya salió el episodio ${aired}` : 'ya está disponible'
  const next = describeAiringIn(nextAiringAt, now)
  return next ? `${base} · próximo episodio ${next}` : base
}

/**
 * Avisos a partir de datos frescos de AniList y del seguimiento local. Es una función pura y barata: se recalcula
 * al marcar episodios sin volver a consultar.
 */
export function buildNovelties(
  entries: LibraryEntry[],
  sources: NoveltySource[],
  watchedCounts: Map<number, number>,
  now: Date,
): Novelty[] {
  const inLibrary = new Set(entries.map((entry) => entry.anilistId))
  const sourceById = new Map(sources.map((source) => [source.anilistId, source]))
  const seenSequels = new Set<number>()
  const result: Novelty[] = []

  for (const entry of entries) {
    const source = sourceById.get(entry.anilistId)
    if (!source || entry.userStatus === 'dropped') continue
    const title = getDisplayTitle(entry)

    // 1. El propio anime de la biblioteca: a punto de estrenarse o recién estrenado.
    let startedNow = false
    if (source.status === 'NOT_YET_RELEASED') {
      result.push({
        key: `own:${entry.anilistId}:upcoming`,
        group: 'upcoming',
        anime: entry,
        addable: false,
        context: 'En tu biblioteca',
        detail: describeStart(source.startDate, now),
        sortKey: dateKey(source.startDate),
      })
    } else if (entry.airingStatus === 'NOT_YET_RELEASED' && (source.status === 'RELEASING' || source.status === 'FINISHED')) {
      startedNow = true
      result.push({
        key: `own:${entry.anilistId}:released`,
        group: 'released',
        anime: entry,
        addable: false,
        context: 'En tu biblioteca',
        detail: describeReleased(source.nextEpisode, source.nextAiringAt, now),
        sortKey: -dateKey(source.startDate),
      })
    }

    // 2. Episodios nuevos de lo que se está viendo.
    if (!startedNow && entry.userStatus === 'watching' && source.status === 'RELEASING' && source.nextEpisode !== null) {
      const available = source.nextEpisode - 1
      const watched = watchedCounts.get(entry.anilistId) ?? 0
      if (available >= 1 && watched < available) {
        const next = describeAiringIn(source.nextAiringAt, now)
        result.push({
          key: `ep:${entry.anilistId}:${available}`,
          group: 'episodes',
          anime: entry,
          addable: false,
          context: 'Estás viéndolo',
          detail: `salió el episodio ${available} · te ${available - watched === 1 ? 'falta 1 episodio' : `faltan ${available - watched} episodios`}${next ? ` · próximo ${next}` : ''}`,
          sortKey: 0,
        })
      }
    }

    // 3. Secuelas (temporadas nuevas) de lo que se ve o ya se completó.
    if (entry.userStatus !== 'watching' && entry.userStatus !== 'completed') continue
    for (const sequel of source.sequels) {
      if (inLibrary.has(sequel.anilistId) || seenSequels.has(sequel.anilistId)) continue
      const upcoming = sequel.airingStatus === 'NOT_YET_RELEASED'
      if (!upcoming && sequel.airingStatus !== 'RELEASING') continue
      seenSequels.add(sequel.anilistId)
      result.push({
        key: `seq:${sequel.anilistId}:${upcoming ? 'upcoming' : 'released'}`,
        group: upcoming ? 'upcoming' : 'released',
        anime: sequel,
        addable: true,
        context: `Secuela de «${title}»`,
        detail: upcoming ? describeStart(sequel.startDate, now) : describeReleased(sequel.nextEpisode, sequel.nextAiringAt, now),
        sortKey: upcoming ? dateKey(sequel.startDate) : -dateKey(sequel.startDate),
      })
    }
  }

  return result.sort(
    (a, b) => a.sortKey - b.sortKey || getDisplayTitle(a.anime).localeCompare(getDisplayTitle(b.anime), 'es'),
  )
}
