export const USER_STATUSES = ['planned', 'watching', 'completed', 'paused', 'dropped'] as const

export type UserStatus = (typeof USER_STATUSES)[number]

/** Metadatos mínimos del anime, ya traducidos a un formato interno (no el de AniList). */
export interface AnimeMetadata {
  anilistId: number
  title: { romaji: string | null; english: string | null }
  coverUrl: string | null
  format: string | null
  airingStatus: string | null
  /** Total de episodios, si se conoce. */
  episodes: number | null
  /** Número del próximo episodio por emitir, si lo hay. */
  nextEpisode: number | null
}

export interface LibraryEntry extends AnimeMetadata {
  userStatus: UserStatus
  favorite: boolean
  /** Puntuación personal entera de 1 a 10, o null si no hay. */
  rating: number | null
  addedAt: number
  updatedAt: number
  /** Serie a la que pertenece (id de AniList de su primera temporada); null si va suelto. */
  seriesId: number | null
  /** Posición de la temporada dentro de la serie (1 = primera); null si va suelto. */
  seriesOrder: number | null
}

export interface WatchedEpisode {
  anilistId: number
  episodeNumber: number
  watchedAt: number
}

/** Campos personales que el usuario puede modificar. */
/** Asignación de un anime a una serie, o null para dejarlo suelto. */
export interface SeriesAssignment {
  anilistId: number
  seriesId: number | null
  seriesOrder: number | null
}

export type LibraryEntryChanges = Partial<Pick<LibraryEntry, 'userStatus' | 'favorite' | 'rating'>>

/** Una página de resultados de búsqueda, ya en tipos internos. */
export interface SearchPage {
  items: AnimeSearchResult[]
  page: number
  hasNextPage: boolean
}

/** Fecha que AniList puede dar incompleta: siempre hay año; mes y día solo a veces. */
export interface PartialDate {
  year: number
  month: number | null
  day: number | null
}

/** Fechas de emisión; solo para mostrar, no se guardan en la biblioteca. */
export interface AnimeDates {
  startDate: PartialDate | null
  endDate: PartialDate | null
}

export type AnimeSearchResult = AnimeMetadata & AnimeDates

/** Datos para la pantalla de detalle; no se guardan en la biblioteca. */
export interface AnimeDetail extends AnimeMetadata, AnimeDates {
  /** Texto plano, sin HTML. */
  description: string | null
  genres: string[]
}

/** Contenido del archivo de respaldo JSON. */
export interface BackupData {
  app: 'anime-tracker'
  version: 2
  exportedAt: string
  library: LibraryEntry[]
  watchedEpisodes: WatchedEpisode[]
}

/** Anime relacionado con otro como parte de la misma serie (precuela, secuela, historia paralela o principal). */
export interface SeriesLinks {
  anilistId: number
  format: string | null
  startDate: PartialDate | null
  /** Ids de los anime vecinos que pueden ser parte de la misma serie (sin música). */
  related: number[]
}

/** Una secuela (temporada nueva) tal como la informa AniList, con lo mínimo para avisar y poder agregarla. */
export interface SequelInfo extends AnimeMetadata {
  startDate: PartialDate | null
  /** Momento (segundos Unix) en que se emite el próximo episodio, si AniList lo informa. */
  nextAiringAt: number | null
}

/** Datos frescos de AniList sobre un anime de la biblioteca, para detectar novedades. */
export interface NoveltySource {
  anilistId: number
  status: string | null
  startDate: PartialDate | null
  episodes: number | null
  nextEpisode: number | null
  nextAiringAt: number | null
  /** Solo secuelas de formato TV, TV corto u ONA. */
  sequels: SequelInfo[]
}
