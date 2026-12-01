import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import LinkOffIcon from '@mui/icons-material/LinkOff'
import Box from '@mui/material/Box'
import Collapse from '@mui/material/Collapse'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { useId, useState, type ReactNode } from 'react'
import type { LibraryEntry } from '../types/anime'
import { coverImageUrl, getDisplayTitle } from '../utils/anime'
import { describeProgress } from '../utils/progress'
import { describeSeriesContents } from '../utils/series'

interface SeriesGroupRowProps {
  /** Partes de la serie en orden cronológico. */
  members: LibraryEntry[]
  /** Da nombre y portada a la serie. */
  lead: LibraryEntry
  progress: { watched: number; available: number | null }
  /** Cómo se dibuja cada temporada al abrir la serie. */
  renderMember: (member: LibraryEntry) => ReactNode
  onDissolve: () => void
}

/** Una fila por serie; al abrirla se ven sus temporadas, cada una con su propio seguimiento. */
export default function SeriesGroupRow({ members, lead, progress, renderMember, onDissolve }: SeriesGroupRowProps) {
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()
  const title = getDisplayTitle(lead)
  const summary = `${describeSeriesContents(members)} · ${describeProgress(progress.watched, progress.available)}`

  return (
    <Box>
      <Paper variant="outlined" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 0.75, pr: 0.5 }}>
        {lead.coverUrl ? (
          <Box
            component="img"
            src={coverImageUrl(lead.coverUrl)}
            alt=""
            loading="lazy"
            crossOrigin="anonymous"
            sx={{ width: 40, height: 56, flexShrink: 0, objectFit: 'cover', borderRadius: 0.5 }}
          />
        ) : (
          <Box sx={{ width: 40, height: 56, flexShrink: 0, bgcolor: 'action.hover', borderRadius: 0.5 }} />
        )}
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" component="h2" noWrap sx={{ fontWeight: 600 }}>
            {title}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="p" noWrap>
            {summary}
          </Typography>
        </Box>
        <IconButton size="small" aria-label={`Separar la serie «${title}»`} onClick={onDissolve}>
          <LinkOffIcon />
        </IconButton>
        <IconButton
          size="small"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={`Contenido de «${title}»`}
          onClick={() => setExpanded((value) => !value)}
        >
          <ExpandMoreIcon sx={{ transform: expanded ? 'rotate(180deg)' : 'none' }} />
        </IconButton>
      </Paper>
      <Collapse in={expanded} unmountOnExit id={panelId}>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, pl: 2, pt: 1 }}>
          {members.map((member) => (
            <Box key={member.anilistId}>{renderMember(member)}</Box>
          ))}
        </Box>
      </Collapse>
    </Box>
  )
}
