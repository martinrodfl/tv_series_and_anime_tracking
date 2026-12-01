import { alpha, createTheme, type Theme } from '@mui/material/styles'

export type ThemeMode = 'dark' | 'light'

const ACCENT_BLUE = '#4d7cff'
const ELECTRIC_BLUE = '#22d3ee'

// Para activar el tema claro basta con pasar 'light'; hoy se usa siempre 'dark'.
export function createAppTheme(mode: ThemeMode): Theme {
  const dark = mode === 'dark'
  const primary = dark ? ACCENT_BLUE : '#2753d6'
  const secondary = dark ? ELECTRIC_BLUE : '#0a7ea4'
  // El resplandor solo existe en el tema oscuro y es sutil.
  const glow = (color: string, strength: number) => (dark ? `0 0 14px ${alpha(color, strength)}` : 'none')

  return createTheme({
    palette: {
      mode,
      primary: { main: primary },
      secondary: { main: secondary },
      error: { main: dark ? '#ff4d6d' : '#c62828' },
      ...(dark && {
        background: { default: '#07070b', paper: '#0e0e15' },
        text: { primary: '#f2f2f7', secondary: 'rgba(242,242,247,0.62)' },
        divider: 'rgba(255,255,255,0.08)',
      }),
    },
    shape: { borderRadius: 14 },
    typography: {
      h4: { fontWeight: 700, letterSpacing: '-0.02em' },
      h6: { fontWeight: 600 },
      subtitle2: { fontWeight: 600 },
      button: { textTransform: 'none', fontWeight: 600 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: dark
            ? {
                // Dos luces muy tenues en las esquinas; el resto es negro liso.
                background: `radial-gradient(52rem 28rem at 90% -8%, ${alpha(ACCENT_BLUE, 0.09)}, transparent 60%), radial-gradient(46rem 28rem at -8% 108%, ${alpha(ELECTRIC_BLUE, 0.07)}, transparent 60%), #07070b`,
                backgroundAttachment: 'fixed',
              }
            : {},
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: 'none' },
          outlined: {
            borderColor: dark ? 'rgba(255,255,255,0.08)' : undefined,
            transition: 'border-color .2s, box-shadow .2s',
            '&:hover': dark
              ? { borderColor: alpha(ACCENT_BLUE, 0.45), boxShadow: `0 0 18px ${alpha(ACCENT_BLUE, 0.1)}` }
              : {},
          },
        },
      },
      MuiAppBar: {
        styleOverrides: {
          root: dark
            ? {
                backgroundColor: 'rgba(7,7,11,0.72)',
                backdropFilter: 'blur(14px)',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                boxShadow: 'none',
              }
            : {},
        },
      },
      MuiButton: {
        styleOverrides: {
          containedPrimary: { boxShadow: glow(ACCENT_BLUE, 0.32), '&:hover': { boxShadow: glow(ACCENT_BLUE, 0.5) } },
        },
      },
      MuiChip: {
        styleOverrides: { root: { fontWeight: 500 } },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: { backgroundColor: dark ? 'rgba(255,255,255,0.08)' : undefined },
          bar: {
            background: `linear-gradient(90deg, ${primary}, ${secondary})`,
            boxShadow: glow(ELECTRIC_BLUE, 0.45),
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: { '&.Mui-focused': { boxShadow: dark ? `0 0 0 3px ${alpha(ACCENT_BLUE, 0.16)}` : 'none' } },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            '&.Mui-selected': {
              color: primary,
              backgroundColor: alpha(primary, 0.14),
              borderColor: alpha(primary, 0.4),
            },
          },
        },
      },
      MuiBottomNavigationAction: {
        styleOverrides: {
          root: {
            '&.Mui-selected .MuiSvgIcon-root': {
              filter: dark ? `drop-shadow(0 0 6px ${alpha(ACCENT_BLUE, 0.65)})` : 'none',
            },
          },
        },
      },
      MuiBadge: {
        styleOverrides: { dot: { boxShadow: dark ? `0 0 8px ${alpha(ACCENT_BLUE, 0.9)}` : 'none' } },
      },
    },
  })
}

export const darkTheme = createAppTheme('dark')
