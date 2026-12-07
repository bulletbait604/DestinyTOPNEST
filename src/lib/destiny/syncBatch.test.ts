import { describe, expect, it } from 'vitest'
import {
  SYNC_MODE_SPECS,
  advanceSyncCursor,
  emptySyncCursor,
  pagesForSyncMode,
  parseSyncCursor,
  planSyncImports,
} from '@/lib/destiny/syncBatch'

describe('run sync batching', () => {
  it('imports only new activities and stops at the batch limit', () => {
    const plan = planSyncImports({
      limit: 2,
      candidates: [
        { instanceId: 'known-1', known: true },
        { instanceId: 'new-1', known: false },
        { instanceId: 'known-2', known: true },
        { instanceId: 'new-2', known: false },
        { instanceId: 'new-3', known: false },
      ],
    })
    expect(plan.importIds).toEqual(['new-1', 'new-2'])
    expect(plan.skippedKnown).toBe(2)
    expect(plan.deferred).toBe(1)
  })

  it('keeps a zero limit from starting post-game fetches', () => {
    const plan = planSyncImports({
      limit: 0,
      candidates: [
        { instanceId: 'new-1', known: false },
        { instanceId: 'known-1', known: true },
      ],
    })
    expect(plan.importIds).toEqual([])
    expect(plan.skippedKnown).toBe(1)
    expect(plan.deferred).toBe(1)
  })

  it('walks pages, then modes, then characters, and stops on a short page', () => {
    const start = emptySyncCursor()
    const nextPage = advanceSyncCursor(start, { characterCount: 2, shortPage: false, depthPages: 3 })
    expect(nextPage.done).toBe(false)
    expect(nextPage.cursor).toEqual({ character: 0, mode: 0, page: 1 })

    const endOfRaid = advanceSyncCursor(
      { character: 0, mode: 0, page: 2 },
      { characterCount: 2, shortPage: false, depthPages: 3 }
    )
    expect(endOfRaid.cursor).toEqual({ character: 0, mode: 1, page: 0 })

    const shortDungeon = advanceSyncCursor(
      { character: 0, mode: 1, page: 0 },
      { characterCount: 2, shortPage: true, depthPages: 3 }
    )
    expect(shortDungeon.cursor).toEqual({ character: 0, mode: 2, page: 0 })
    expect(pagesForSyncMode(2, 5)).toBe(1)
    expect(SYNC_MODE_SPECS[2]?.hint).toBe('pantheon')

    const finished = advanceSyncCursor(
      { character: 1, mode: 2, page: 0 },
      { characterCount: 2, shortPage: true, depthPages: 5 }
    )
    expect(finished.done).toBe(true)
    expect(finished.cursor.character).toBe(2)
  })

  it('rejects a cursor that would walk off the history window', () => {
    expect(parseSyncCursor({ character: 1, mode: 2, page: 4 })).toEqual({ character: 1, mode: 2, page: 4 })
    expect(parseSyncCursor({ character: -1, mode: 0, page: 0 })).toBeUndefined()
    expect(parseSyncCursor({ character: 0, mode: 3, page: 0 })).toBeUndefined()
    expect(parseSyncCursor({ character: 0, mode: 0, page: 81 })).toBeUndefined()
    expect(parseSyncCursor(null)).toBeUndefined()
  })
})
