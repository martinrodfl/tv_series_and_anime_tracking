import { beforeEach, describe, expect, it } from 'vitest'
import { getNoveltyState, resetNoveltyStore, subscribeNovelty, updateNoveltyState } from './noveltiesStore'

const KEY = 'anime-tracker:novelties'

beforeEach(() => {
  localStorage.clear()
  resetNoveltyStore()
})

describe('noveltiesStore', () => {
  it('empieza vacío y guarda y recupera los cambios', () => {
    expect(getNoveltyState()).toMatchObject({ checkedAt: null, sources: [], dismissed: [], seen: [] })

    updateNoveltyState(() => ({ checkedAt: 5, dismissed: ['a'] }))
    resetNoveltyStore()

    expect(getNoveltyState()).toMatchObject({ checkedAt: 5, dismissed: ['a'] })
  })

  it('devuelve la misma referencia mientras no cambie nada y avisa a los suscriptores al cambiar', () => {
    let calls = 0
    const unsubscribe = subscribeNovelty(() => calls++)
    expect(getNoveltyState()).toBe(getNoveltyState())

    updateNoveltyState(() => ({ seen: ['x'] }))
    unsubscribe()
    updateNoveltyState(() => ({ seen: ['y'] }))

    expect(calls).toBe(1)
  })

  it.each([
    ['no es JSON', 'esto no es json'],
    ['no es un objeto', '[1,2]'],
    ['es null', 'null'],
  ])('ignora lo guardado si %s', (_name, raw) => {
    localStorage.setItem(KEY, raw)
    resetNoveltyStore()
    expect(getNoveltyState()).toMatchObject({ checkedAt: null, sources: [], dismissed: [], seen: [] })
  })

  it('descarta los datos con forma inválida y conserva los válidos', () => {
    const valid = { anilistId: 1, sequels: [{ anilistId: 2, title: { romaji: 'x', english: null } }] }
    localStorage.setItem(
      KEY,
      JSON.stringify({
        checkedAt: 'ayer',
        signature: 5,
        sources: [valid, { anilistId: 'x', sequels: [] }, { anilistId: 3, sequels: [{ anilistId: 'z' }] }, null],
        dismissed: ['a', 7],
        seen: ['b'],
      }),
    )
    resetNoveltyStore()

    const state = getNoveltyState()
    expect(state.checkedAt).toBeNull()
    expect(state.signature).toBe('')
    expect(state.sources).toEqual([valid])
    expect(state.dismissed).toEqual([])
    expect(state.seen).toEqual(['b'])
  })

  it('limita la cantidad de descartados y vistos guardados a los 500 más recientes', () => {
    updateNoveltyState(() => ({ dismissed: Array.from({ length: 600 }, (_, i) => `k${i}`) }))
    const { dismissed } = getNoveltyState()
    expect(dismissed).toHaveLength(500)
    expect(dismissed[0]).toBe('k100')
    expect(dismissed.at(-1)).toBe('k599')
  })
})
