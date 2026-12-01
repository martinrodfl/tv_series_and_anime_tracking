import { useState } from 'react'

export const LIBRARY_VIEWS = ['cards', 'compact'] as const
export type LibraryView = (typeof LIBRARY_VIEWS)[number]

const STORAGE_KEY = 'anime-tracker:library-view'

function readStoredView(): LibraryView {
  try {
    return LIBRARY_VIEWS.find((view) => view === localStorage.getItem(STORAGE_KEY)) ?? 'cards'
  } catch {
    // El almacenamiento puede estar bloqueado (modo privado, permisos): se usa la vista por defecto.
    return 'cards'
  }
}

/** Vista elegida para la biblioteca; se recuerda en este dispositivo. */
export function useLibraryView() {
  const [view, setViewState] = useState<LibraryView>(readStoredView)

  const setView = (next: LibraryView) => {
    setViewState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Si no se puede guardar, la elección vale solo para esta sesión.
    }
  }

  return { view, setView }
}
