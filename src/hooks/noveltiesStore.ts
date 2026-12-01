import type { NoveltySource } from '../types/anime'

const STORAGE_KEY = 'anime-tracker:novelties'
const MAX_KEYS = 500

/**
 * Lo consultado a AniList para las novedades y lo que el usuario ya descartó o vio. Vive en este dispositivo
 * (localStorage) y no forma parte de la biblioteca ni del respaldo: es estado derivado y de interfaz.
 */
export interface NoveltyState {
  checkedAt: number | null
  /** Anime consultados la última vez; si cambian, se vuelve a consultar. */
  signature: string
  sources: NoveltySource[]
  dismissed: string[]
  seen: string[]
}

const EMPTY: NoveltyState = { checkedAt: null, signature: '', sources: [], dismissed: [], seen: [] }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

// Lo guardado puede estar viejo o alterado: se descarta lo que no tenga la forma mínima esperada.
function isNoveltySource(value: unknown): value is NoveltySource {
  return (
    isRecord(value) &&
    typeof value.anilistId === 'number' &&
    Array.isArray(value.sequels) &&
    value.sequels.every((sequel) => isRecord(sequel) && typeof sequel.anilistId === 'number' && isRecord(sequel.title))
  )
}

function load(): NoveltyState {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (!isRecord(raw)) return EMPTY
    return {
      checkedAt: typeof raw.checkedAt === 'number' ? raw.checkedAt : null,
      signature: typeof raw.signature === 'string' ? raw.signature : '',
      sources: Array.isArray(raw.sources) ? raw.sources.filter(isNoveltySource) : [],
      dismissed: isStringArray(raw.dismissed) ? raw.dismissed : [],
      seen: isStringArray(raw.seen) ? raw.seen : [],
    }
  } catch {
    return EMPTY
  }
}

let current: NoveltyState | null = null
const listeners = new Set<() => void>()

/** Referencia estable mientras no cambie nada, como exige `useSyncExternalStore`. */
export function getNoveltyState(): NoveltyState {
  current ??= load()
  return current
}

export function updateNoveltyState(update: (state: NoveltyState) => Partial<NoveltyState>) {
  const next = { ...getNoveltyState(), ...update(getNoveltyState()) }
  next.dismissed = next.dismissed.slice(-MAX_KEYS)
  next.seen = next.seen.slice(-MAX_KEYS)
  current = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Sin almacenamiento (modo privado o cuota llena): el estado vale solo para esta sesión.
  }
  listeners.forEach((listener) => listener())
}

export function subscribeNovelty(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Vuelve a leer del almacenamiento; solo para pruebas. */
export function resetNoveltyStore() {
  current = null
  listeners.forEach((listener) => listener())
}
