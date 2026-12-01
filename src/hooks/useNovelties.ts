import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { AniListError, getNoveltySources } from '../services/anilist.service'
import type { LibraryEntry } from '../types/anime'
import { buildNovelties, type Novelty } from '../utils/novelties'
import { getNoveltyState, subscribeNovelty, updateNoveltyState } from './noveltiesStore'
import { useLibrary } from './useLibrary'

/** No se vuelve a consultar a AniList antes de este tiempo (salvo que cambie la biblioteca o se pida a mano). */
export const NOVELTY_REFRESH_MS = 24 * 60 * 60 * 1000

/** Anime que pueden generar avisos: los que se ven o completaron (secuelas, episodios) y los aún sin estrenar. */
export function noveltyQueryIds(entries: LibraryEntry[]): number[] {
  return entries
    .filter(
      (entry) =>
        entry.userStatus !== 'dropped' &&
        (entry.userStatus === 'watching' || entry.userStatus === 'completed' || entry.airingStatus === 'NOT_YET_RELEASED'),
    )
    .map((entry) => entry.anilistId)
}

function useNoveltyStore() {
  return useSyncExternalStore(subscribeNovelty, getNoveltyState)
}

/** Avisos vigentes (sin los descartados), calculados con el seguimiento actual. */
function useNoveltyItems(entries: LibraryEntry[], watchedCounts: Map<number, number>) {
  const state = useNoveltyStore()
  const dismissed = new Set(state.dismissed)
  const items = buildNovelties(entries, state.sources, watchedCounts, new Date()).filter((novelty) => !dismissed.has(novelty.key))
  return { items, state }
}

/** Cuántos avisos hay sin ver, para el punto del menú. */
export function useNoveltyBadge(): number {
  const { entries, watchedCounts } = useLibrary()
  const { items, state } = useNoveltyItems(entries, watchedCounts)
  const seen = new Set(state.seen)
  return items.filter((novelty) => !seen.has(novelty.key)).length
}

export type NoveltyFetchStatus = 'idle' | 'loading' | 'error'

const messageOf = (caught: unknown) =>
  caught instanceof AniListError ? caught.message : 'No se pudieron buscar las novedades.'

/** Novedades para Inicio: consulta a AniList cuando toca, y permite descartar y marcar como vistas. */
export function useNoveltyFeed(entries: LibraryEntry[], watchedCounts: Map<number, number>, ready: boolean) {
  const { items, state } = useNoveltyItems(entries, watchedCounts)
  const [failure, setFailure] = useState<{ signature: string; message: string } | null>(null)
  const [manualLoading, setManualLoading] = useState(false)
  // Momento de apertura de la pantalla: la vigencia de lo consultado se mide contra él.
  const [openedAt] = useState(() => Date.now())

  const signature = noveltyQueryIds(entries).sort((a, b) => a - b).join(',')
  const ids = useMemo(() => (signature ? signature.split(',').map(Number) : []), [signature])

  const { checkedAt, signature: storedSignature } = state
  const stale = checkedAt === null || openedAt - checkedAt > NOVELTY_REFRESH_MS || storedSignature !== signature
  const failedForThis = failure?.signature === signature

  useEffect(() => {
    if (!ready) return
    if (ids.length === 0) {
      if (storedSignature !== '') updateNoveltyState(() => ({ sources: [], signature: '', checkedAt: Date.now() }))
      return
    }
    // Tras un fallo no se reintenta solo: lo hace el usuario con «Actualizar».
    if (!stale || failedForThis) return
    const controller = new AbortController()
    getNoveltySources(ids, { signal: controller.signal }).then(
      (sources) => {
        if (!controller.signal.aborted) updateNoveltyState(() => ({ sources, signature, checkedAt: Date.now() }))
      },
      (caught: unknown) => {
        if (!controller.signal.aborted) setFailure({ signature, message: messageOf(caught) })
      },
    )
    return () => controller.abort()
  }, [ready, ids, signature, stale, failedForThis, storedSignature])

  const refresh = async () => {
    // El fallo anterior se conserva mientras dura la consulta: así el efecto automático no lanza otra a la vez.
    setManualLoading(true)
    try {
      const sources = await getNoveltySources(ids)
      updateNoveltyState(() => ({ sources, signature, checkedAt: Date.now() }))
      setFailure(null)
    } catch (caught) {
      setFailure({ signature, message: messageOf(caught) })
    } finally {
      setManualLoading(false)
    }
  }

  const seen = new Set(state.seen)
  const unseenKeys = items.filter((novelty) => !seen.has(novelty.key)).map((novelty) => novelty.key)
  const unseenSignature = unseenKeys.join('|')
  // Mostrar los avisos en Inicio es verlos: el punto del menú se apaga hasta que haya uno nuevo.
  useEffect(() => {
    if (!ready || unseenSignature === '') return
    const keys = unseenSignature.split('|')
    updateNoveltyState((current) => ({ seen: [...current.seen, ...keys] }))
  }, [ready, unseenSignature])

  const loading = manualLoading || (ready && ids.length > 0 && stale && !failedForThis)
  const fetchStatus: NoveltyFetchStatus = loading ? 'loading' : failedForThis ? 'error' : 'idle'

  return {
    items: items as Novelty[],
    fetchStatus,
    error: failedForThis && !manualLoading ? failure.message : null,
    checkedAt: state.checkedAt,
    refresh: () => void refresh(),
    dismiss: (key: string) => updateNoveltyState((current) => ({ dismissed: [...current.dismissed, key] })),
  }
}
