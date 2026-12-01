import LinkIcon from '@mui/icons-material/Link'
import LinkOffIcon from '@mui/icons-material/LinkOff'
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda'
import ViewListIcon from '@mui/icons-material/ViewList'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import FormControl from '@mui/material/FormControl'
import Grid from '@mui/material/Grid'
import IconButton from '@mui/material/IconButton'
import InputLabel from '@mui/material/InputLabel'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { useState } from 'react'
import { Link as RouterLink, useSearchParams } from 'react-router'
import AnimeCard from '../components/AnimeCard'
import CompactAnimeRow from '../components/CompactAnimeRow'
import FavoriteButton from '../components/FavoriteButton'
import NoticeSnackbar from '../components/NoticeSnackbar'
import RemoveAnimeButton from '../components/RemoveAnimeButton'
import SeriesGroupRow from '../components/SeriesGroupRow'
import SeriesSuggestionsDialog from '../components/SeriesSuggestionsDialog'
import { useLibrary } from '../hooks/useLibrary'
import { LIBRARY_VIEWS, useLibraryView } from '../hooks/useLibraryView'
import { useNotice } from '../hooks/useNotice'
import { useSeries } from '../hooks/useSeries'
import { AniListError } from '../services/anilist.service'
import { USER_STATUSES, type LibraryEntry } from '../types/anime'
import { getDisplayTitle, USER_STATUS_LABELS } from '../utils/anime'
import {
  DEFAULT_LIBRARY_FILTERS,
  filterAndSortLibrary,
  LIBRARY_SORT_LABELS,
  LIBRARY_SORTS,
  type LibraryFilters,
} from '../utils/library'
import { describeProgress, getAvailableEpisodes } from '../utils/progress'
import {
  describeSeriesPart,
  groupLibrary,
  seriesPartKind,
  summarizeSeriesProgress,
  type SeriesSuggestion,
} from '../utils/series'

function readFilters(params: URLSearchParams): LibraryFilters {
  return {
    search: params.get('q') ?? '',
    status: USER_STATUSES.find((status) => status === params.get('status')) ?? 'all',
    favoritesOnly: params.get('fav') === '1',
    sort: LIBRARY_SORTS.find((sort) => sort === params.get('sort')) ?? DEFAULT_LIBRARY_FILTERS.sort,
  }
}

// Solo se escriben en la URL los filtros que difieren de los valores por defecto.
function writeFilters(filters: LibraryFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.search) params.set('q', filters.search)
  if (filters.status !== 'all') params.set('status', filters.status)
  if (filters.favoritesOnly) params.set('fav', '1')
  if (filters.sort !== DEFAULT_LIBRARY_FILTERS.sort) params.set('sort', filters.sort)
  return params
}

const PART_LABELS = { season: null, movie: 'Película', ova: 'OVA', special: 'Especial' } as const

/** Título para la lista de series propuestas; añade el tipo cuando no es una temporada. */
function describeForSuggestion(entry: LibraryEntry): string {
  const label = PART_LABELS[seriesPartKind(entry)]
  return label ? `${getDisplayTitle(entry)} (${label})` : getDisplayTitle(entry)
}

export default function Library() {
  const { status, entries, watchedCounts, setFavorite, removeAnime } = useLibrary()
  const [params, setParams] = useSearchParams()
  const { notice, setNotice, clearNotice, run } = useNotice()
  const { view, setView } = useLibraryView()
  const series = useSeries()
  const [detecting, setDetecting] = useState(false)
  const [suggestions, setSuggestions] = useState<SeriesSuggestion[] | null>(null)

  const filters = readFilters(params)
  const visible = filterAndSortLibrary(entries, filters)
  const hasActiveFilters = filters.search.trim() !== '' || filters.status !== 'all' || filters.favoritesOnly

  const updateFilters = (changes: Partial<LibraryFilters>) =>
    setParams(writeFilters({ ...filters, ...changes }), { replace: true })

  const handleDetect = async () => {
    setDetecting(true)
    try {
      const found = await series.detect(entries)
      if (found.length === 0) setNotice({ severity: 'success', text: 'No hay series nuevas por agrupar.' })
      else setSuggestions(found)
    } catch (error) {
      setNotice({
        severity: 'error',
        text: error instanceof AniListError ? error.message : 'No se pudieron buscar las series.',
      })
    } finally {
      setDetecting(false)
    }
  }

  const handleConfirmSeries = (selected: SeriesSuggestion[]) => {
    setSuggestions(null)
    return run(
      () => series.apply(selected),
      selected.length === 1 ? 'Serie agrupada.' : `${selected.length} series agrupadas.`,
      'No se pudo agrupar la serie.',
    )
  }

  const renderActions = (entry: LibraryEntry, inSeries: boolean) => {
    const title = getDisplayTitle(entry)
    return (
      <>
        {inSeries && (
          <IconButton
            size="small"
            aria-label={`Sacar «${title}» de la serie`}
            onClick={() => void run(() => series.release(entry.anilistId), null, 'No se pudo sacar el anime de la serie.')}
          >
            <LinkOffIcon />
          </IconButton>
        )}
        <FavoriteButton
          favorite={entry.favorite}
          title={title}
          onToggle={(favorite) =>
            void run(() => setFavorite(entry.anilistId, favorite), null, 'No se pudo cambiar el favorito.')
          }
        />
        <RemoveAnimeButton
          title={title}
          watchedCount={watchedCounts.get(entry.anilistId) ?? 0}
          onRemove={() =>
            void run(
              () => removeAnime(entry.anilistId),
              `«${title}» se quitó de la biblioteca.`,
              `No se pudo quitar «${title}» de la biblioteca.`,
            )
          }
        />
      </>
    )
  }

  // `seriesMembers` solo se informa al dibujar una parte dentro de su serie.
  const renderEntry = (entry: LibraryEntry, seriesMembers?: LibraryEntry[]) => {
    const inSeries = seriesMembers !== undefined
    const progress = describeProgress(watchedCounts.get(entry.anilistId) ?? 0, getAvailableEpisodes(entry))

    if (view === 'compact') {
      const details = [
        seriesMembers ? describeSeriesPart(entry, seriesMembers) : null,
        USER_STATUS_LABELS[entry.userStatus],
        progress,
        entry.rating !== null ? `★ ${entry.rating}/10` : null,
      ]
        .filter(Boolean)
        .join(' · ')
      return (
        <CompactAnimeRow
          anime={entry}
          details={details}
          actions={renderActions(entry, inSeries)}
          titleLines={inSeries ? 3 : 1}
        />
      )
    }

    return (
      <AnimeCard
        anime={entry}
        action={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap', width: '100%' }}>
            <Chip label={USER_STATUS_LABELS[entry.userStatus]} size="small" />
            {entry.rating !== null && <Chip label={`★ ${entry.rating}/10`} size="small" variant="outlined" />}
            <Box sx={{ flexGrow: 1 }} />
            {renderActions(entry, inSeries)}
          </Box>
        }
      >
        <Typography variant="body2" color="text.secondary">
          {progress}
        </Typography>
      </AnimeCard>
    )
  }

  return (
    <>
      <Typography variant="h4" component="h1" gutterBottom>
        Biblioteca
      </Typography>

      {status === 'loading' && (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress aria-label="Cargando biblioteca" />
        </Box>
      )}

      {status === 'error' && <Alert severity="error">No se pudo leer tu biblioteca.</Alert>}

      {status === 'ready' && entries.length === 0 && (
        <Alert
          severity="info"
          action={
            <Button color="inherit" size="small" component={RouterLink} to="/search">
              Buscar anime
            </Button>
          }
        >
          Tu biblioteca está vacía.
        </Alert>
      )}

      {status === 'ready' && entries.length > 0 && (
        <>
          <Box role="search" aria-label="Filtros de la biblioteca" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
            <TextField
              label="Buscar en la biblioteca"
              size="small"
              value={filters.search}
              onChange={(event) => updateFilters({ search: event.target.value })}
              sx={{ flexGrow: 1, flexBasis: '100%', '@media (min-width:900px)': { flexBasis: 200 } }}
            />
            <FormControl size="small" sx={{ flex: '1 1 140px', minWidth: 140 }}>
              <InputLabel id="filter-status-label">Estado</InputLabel>
              <Select
                labelId="filter-status-label"
                label="Estado"
                value={filters.status}
                onChange={(event) =>
                  updateFilters({ status: USER_STATUSES.find((s) => s === event.target.value) ?? 'all' })
                }
              >
                <MenuItem value="all">Todos</MenuItem>
                {USER_STATUSES.map((userStatus) => (
                  <MenuItem key={userStatus} value={userStatus}>
                    {USER_STATUS_LABELS[userStatus]}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ flex: '1 1 140px', minWidth: 140 }}>
              <InputLabel id="sort-label">Ordenar por</InputLabel>
              <Select
                labelId="sort-label"
                label="Ordenar por"
                value={filters.sort}
                onChange={(event) =>
                  updateFilters({
                    sort: LIBRARY_SORTS.find((s) => s === event.target.value) ?? DEFAULT_LIBRARY_FILTERS.sort,
                  })
                }
              >
                {LIBRARY_SORTS.map((sort) => (
                  <MenuItem key={sort} value={sort}>
                    {LIBRARY_SORT_LABELS[sort]}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <ToggleButton
              value="favorites"
              size="small"
              selected={filters.favoritesOnly}
              onChange={() => updateFilters({ favoritesOnly: !filters.favoritesOnly })}
            >
              Solo favoritos
            </ToggleButton>
          </Box>

          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: 2 }}>
            <Typography variant="body2" color="text.secondary" aria-live="polite" sx={{ flexGrow: 1 }}>
              Mostrando {visible.length} de {entries.length}
            </Typography>
            <Button
              size="small"
              startIcon={detecting ? <CircularProgress size={16} /> : <LinkIcon />}
              disabled={detecting}
              onClick={() => void handleDetect()}
            >
              Detectar series
            </Button>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={view}
              aria-label="Tipo de vista"
              onChange={(_event, next: string | null) => {
                // Pulsar la vista ya activa deja el grupo sin valor: se ignora.
                const chosen = LIBRARY_VIEWS.find((candidate) => candidate === next)
                if (chosen) setView(chosen)
              }}
            >
              <ToggleButton value="cards" aria-label="Vista de tarjetas">
                <ViewAgendaIcon fontSize="small" />
              </ToggleButton>
              <ToggleButton value="compact" aria-label="Vista compacta">
                <ViewListIcon fontSize="small" />
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>

          {visible.length === 0 ? (
            <Alert
              severity="info"
              action={
                hasActiveFilters ? (
                  <Button color="inherit" size="small" onClick={() => setParams({}, { replace: true })}>
                    Limpiar filtros
                  </Button>
                ) : undefined
              }
            >
              Ningún anime coincide con los filtros.
            </Alert>
          ) : (
            <Grid container spacing={view === 'compact' ? 1 : 2}>
              {groupLibrary(visible).map((item) =>
                item.kind === 'single' ? (
                  <Grid key={item.entry.anilistId} size={{ xs: 12, md: 6 }}>
                    {renderEntry(item.entry)}
                  </Grid>
                ) : (
                  <Grid key={`serie-${item.seriesId}`} size={{ xs: 12, md: 6 }}>
                    <SeriesGroupRow
                      members={item.members}
                      lead={item.lead}
                      progress={summarizeSeriesProgress(item.members, watchedCounts)}
                      renderMember={(member) => renderEntry(member, item.members)}
                      onDissolve={() =>
                        void run(() => series.dissolve(item.seriesId), 'Serie separada.', 'No se pudo separar la serie.')
                      }
                    />
                  </Grid>
                ),
              )}
            </Grid>
          )}
        </>
      )}

      {suggestions && (
        <SeriesSuggestionsDialog
          suggestions={suggestions}
          titles={new Map(entries.map((entry) => [entry.anilistId, describeForSuggestion(entry)]))}
          onCancel={() => setSuggestions(null)}
          onConfirm={(selected) => void handleConfirmSeries(selected)}
        />
      )}

      <NoticeSnackbar notice={notice} onClose={clearNotice} />
    </>
  )
}
