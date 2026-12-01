import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import { useState } from 'react'
import type { SeriesSuggestion } from '../utils/series'

interface SeriesSuggestionsDialogProps {
  suggestions: SeriesSuggestion[]
  /** Título para mostrar de cada anime de la biblioteca. */
  titles: Map<number, string>
  onCancel: () => void
  onConfirm: (selected: SeriesSuggestion[]) => void
}

/** Series propuestas: nada se agrupa hasta que el usuario confirma las que quiere. */
export default function SeriesSuggestionsDialog({ suggestions, titles, onCancel, onConfirm }: SeriesSuggestionsDialogProps) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set(suggestions.map((s) => s.seriesId)))

  const toggle = (seriesId: number) =>
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(seriesId)) next.add(seriesId)
      return next
    })

  return (
    <Dialog open onClose={onCancel} fullWidth maxWidth="sm" aria-labelledby="series-dialog-title">
      <DialogTitle id="series-dialog-title">Temporadas encontradas</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>
          Estos anime parecen temporadas de una misma serie según AniList. Marca los que quieras agrupar; cada
          temporada conserva su propio seguimiento y puedes separarlas cuando quieras.
        </DialogContentText>
        {suggestions.map((suggestion) => {
          const first = titles.get(suggestion.seriesId) ?? `Anime #${suggestion.seriesId}`
          return (
            <Box key={suggestion.seriesId} sx={{ mb: 1.5 }}>
              <FormControlLabel
                control={<Checkbox checked={selected.has(suggestion.seriesId)} onChange={() => toggle(suggestion.seriesId)} />}
                label={`${first} (${suggestion.members.length} temporadas)`}
                slotProps={{ typography: { sx: { fontWeight: 600 } } }}
              />
              <Box component="ol" sx={{ m: 0, pl: 7, color: 'text.secondary' }}>
                {suggestion.members.map((member) => (
                  <Typography key={member.anilistId} component="li" variant="body2">
                    {titles.get(member.anilistId) ?? `Anime #${member.anilistId}`}
                  </Typography>
                ))}
              </Box>
            </Box>
          )
        })}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={selected.size === 0}
          onClick={() => onConfirm(suggestions.filter((s) => selected.has(s.seriesId)))}
        >
          Agrupar seleccionadas
        </Button>
      </DialogActions>
    </Dialog>
  )
}
