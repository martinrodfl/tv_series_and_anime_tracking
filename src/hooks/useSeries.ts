import { animeRepository } from '../db/anime.repository'
import { getSeasonLinks } from '../services/anilist.service'
import type { LibraryEntry } from '../types/anime'
import { suggestSeries, toAssignments, type SeriesSuggestion } from '../utils/series'

/** Acciones para agrupar temporadas en series. */
export function useSeries() {
  return {
    /** Consulta las relaciones en AniList y propone series; no modifica nada. */
    async detect(entries: LibraryEntry[]): Promise<SeriesSuggestion[]> {
      const links = await getSeasonLinks(entries.map((entry) => entry.anilistId))
      return suggestSeries(entries, links)
    },
    /** Guarda las series confirmadas por el usuario. */
    apply: (suggestions: SeriesSuggestion[]) => animeRepository.setSeries(toAssignments(suggestions)),
    /** Saca una temporada de su serie; el anime y su progreso se conservan. */
    release: (anilistId: number) =>
      animeRepository.setSeries([{ anilistId, seriesId: null, seriesOrder: null }]),
    /** Deshace la serie completa: todas sus temporadas quedan sueltas. */
    dissolve: (seriesId: number) => animeRepository.clearSeries(seriesId),
  }
}
