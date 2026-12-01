import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import RefreshIcon from '@mui/icons-material/Refresh'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from 'react-router'
import type { AnimeMetadata } from '../types/anime'
import { coverImageUrl, getDisplayTitle } from '../utils/anime'
import type { Novelty, NoveltyGroup } from '../utils/novelties'
import type { NoveltyFetchStatus } from '../hooks/useNovelties'

const GROUPS: { group: NoveltyGroup; title: string }[] = [
  { group: 'released', title: 'Ya salió' },
  { group: 'episodes', title: 'Episodios nuevos' },
  { group: 'upcoming', title: 'Próximamente' },
]

interface NoveltiesSectionProps {
  items: Novelty[]
  fetchStatus: NoveltyFetchStatus
  error: string | null
  checkedAt: number | null
  onRefresh: () => void
  onDismiss: (key: string) => void
  onAdd: (anime: AnimeMetadata) => void
}

function NoveltyRow({ novelty, onDismiss, onAdd }: { novelty: Novelty; onDismiss: () => void; onAdd: () => void }) {
  const title = getDisplayTitle(novelty.anime)
  return (
    <Paper variant="outlined" sx={{ p: 0.75, pr: 0.5 }}>
      <Box sx={{ display: 'flex', gap: 1.5 }}>
        {novelty.anime.coverUrl ? (
          <Box
            component="img"
            src={coverImageUrl(novelty.anime.coverUrl)}
            alt=""
            loading="lazy"
            crossOrigin="anonymous"
            sx={{ width: 40, height: 56, flexShrink: 0, objectFit: 'cover', borderRadius: 0.5 }}
          />
        ) : (
          <Box sx={{ width: 40, height: 56, flexShrink: 0, bgcolor: 'action.hover', borderRadius: 0.5 }} />
        )}
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" component="h4" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
            <Link component={RouterLink} to={`/anime/${novelty.anime.anilistId}`} color="inherit" underline="hover">
              {title}
            </Link>
          </Typography>
          <Typography variant="caption" color="text.secondary" component="p">
            {novelty.context}
          </Typography>
          <Typography variant="body2">{novelty.detail}</Typography>
        </Box>
        <IconButton size="small" aria-label={`Descartar aviso de «${title}»`} onClick={onDismiss} sx={{ alignSelf: 'flex-start' }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>
      {novelty.addable && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 0.5 }}>
          <Button size="small" startIcon={<AddIcon />} onClick={onAdd} aria-label={`Agregar «${title}» a la biblioteca`}>
            Agregar a la biblioteca
          </Button>
        </Box>
      )}
    </Paper>
  )
}

/** Avisos de estrenos y episodios nuevos; no ocupa lugar si no hay nada que avisar. */
export default function NoveltiesSection({ items, fetchStatus, error, checkedAt, onRefresh, onDismiss, onAdd }: NoveltiesSectionProps) {
  const loading = fetchStatus === 'loading'
  if (items.length === 0 && !loading && !error) return null

  return (
    <Box component="section" aria-labelledby="novelties-heading" sx={{ mb: 4 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <Typography variant="h6" component="h2" id="novelties-heading" sx={{ flexGrow: 1 }}>
          Novedades
        </Typography>
        {loading && <CircularProgress size={18} aria-label="Buscando novedades" />}
        <Button size="small" startIcon={<RefreshIcon />} disabled={loading} onClick={onRefresh}>
          Actualizar
        </Button>
      </Box>

      {error && (
        <Alert severity="warning" sx={{ mb: 1 }}>
          {error}
        </Alert>
      )}

      {GROUPS.map(({ group, title }) => {
        const inGroup = items.filter((novelty) => novelty.group === group)
        if (inGroup.length === 0) return null
        return (
          <Box key={group} sx={{ mb: 2 }}>
            <Typography variant="subtitle2" component="h3" color="text.secondary" sx={{ mb: 1 }}>
              {title}
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {inGroup.map((novelty) => (
                <NoveltyRow
                  key={novelty.key}
                  novelty={novelty}
                  onDismiss={() => onDismiss(novelty.key)}
                  onAdd={() => onAdd(novelty.anime)}
                />
              ))}
            </Box>
          </Box>
        )
      })}

      {checkedAt !== null && (
        <Typography variant="caption" color="text.secondary">
          Consultado el {new Date(checkedAt).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}
        </Typography>
      )}
    </Box>
  )
}
