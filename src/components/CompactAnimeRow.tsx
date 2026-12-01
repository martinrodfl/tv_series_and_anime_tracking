import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import type { ReactNode } from 'react'
import { Link as RouterLink } from 'react-router'
import type { AnimeMetadata } from '../types/anime'
import { coverImageUrl, getDisplayTitle } from '../utils/anime'

interface CompactAnimeRowProps {
  anime: AnimeMetadata
  /** Texto breve bajo el título (estado, progreso…). */
  details: string
  actions?: ReactNode
}

/** Fila densa para ver muchos anime a la vez: miniatura, título en una línea, detalle y acciones. */
export default function CompactAnimeRow({ anime, details, actions }: CompactAnimeRowProps) {
  const title = getDisplayTitle(anime)

  return (
    <Paper variant="outlined" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 0.75, pr: 0.5 }}>
      {anime.coverUrl ? (
        <Box
          component="img"
          src={coverImageUrl(anime.coverUrl)}
          alt={`Portada de ${title}`}
          loading="lazy"
          crossOrigin="anonymous"
          sx={{ width: 40, height: 56, flexShrink: 0, objectFit: 'cover', borderRadius: 0.5 }}
        />
      ) : (
        <Box role="img" aria-label="Sin portada" sx={{ width: 40, height: 56, flexShrink: 0, bgcolor: 'action.hover', borderRadius: 0.5 }} />
      )}
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography variant="subtitle2" component="h2" noWrap sx={{ fontWeight: 600 }}>
          <Link component={RouterLink} to={`/anime/${anime.anilistId}`} color="inherit" underline="hover">
            {title}
          </Link>
        </Typography>
        <Typography variant="caption" color="text.secondary" component="p" noWrap>
          {details}
        </Typography>
      </Box>
      {actions && <Box sx={{ display: 'flex', flexShrink: 0 }}>{actions}</Box>}
    </Paper>
  )
}
