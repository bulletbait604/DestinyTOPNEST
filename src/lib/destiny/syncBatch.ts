/**
 * Bounds one run-sync request so it returns well under the serverless time limit.
 * Already-stored activities are skipped. New post-game reports are imported in
 * small batches, and the cursor lets the next request continue.
 */

export const SYNC_NEW_PGCR_LIMIT = 8
/** Stay under the browser client's ~25s abort and Vercel's 60s function limit. */
export const SYNC_TIME_BUDGET_MS = 16_000
export const LOOKUP_TIME_BUDGET_MS = 16_000
export const SCORE_TIME_BUDGET_MS = 16_000
export const LOOKUP_CLIENT_TIMEOUT_MS = 22_000

export const SYNC_MODE_SPECS = [
  { mode: 4, hint: 'raid' as const, pantheonOnly: false, deep: true },
  { mode: 82, hint: 'dungeon' as const, pantheonOnly: false, deep: true },
  { mode: 7, hint: 'pantheon' as const, pantheonOnly: true, deep: false },
] as const

export type SyncCursor = {
  character: number
  mode: number
  page: number
}

export function emptySyncCursor(): SyncCursor {
  return { character: 0, mode: 0, page: 0 }
}

export function parseSyncCursor(value: unknown): SyncCursor | undefined {
  if (!value || typeof value !== 'object') return undefined
  const cursor = value as Record<string, unknown>
  const character = Number(cursor.character)
  const mode = Number(cursor.mode)
  const page = Number(cursor.page)
  if (!Number.isInteger(character) || character < 0 || character > 12) return undefined
  if (!Number.isInteger(mode) || mode < 0 || mode >= SYNC_MODE_SPECS.length) return undefined
  if (!Number.isInteger(page) || page < 0 || page > 80) return undefined
  return { character, mode, page }
}

export function pagesForSyncMode(modeIndex: number, depthPages: number): number {
  const spec = SYNC_MODE_SPECS[modeIndex]
  if (!spec) return 0
  return spec.deep ? Math.max(1, depthPages) : 1
}

/**
 * Move to the next history page, then the next mode, then the next character.
 * A short page ends that mode early.
 */
export function advanceSyncCursor(
  cursor: SyncCursor,
  input: { characterCount: number; shortPage: boolean; depthPages: number }
): { cursor: SyncCursor; done: boolean } {
  const maxPages = pagesForSyncMode(cursor.mode, input.depthPages)
  let { character, mode, page } = cursor
  if (!input.shortPage && page + 1 < maxPages) {
    page += 1
  } else {
    page = 0
    mode += 1
    if (mode >= SYNC_MODE_SPECS.length) {
      mode = 0
      character += 1
    }
  }
  const done = character >= input.characterCount
  return { cursor: { character, mode, page }, done }
}

export function planSyncImports(input: {
  candidates: { instanceId: string; known: boolean }[]
  limit: number
}): { importIds: string[]; skippedKnown: number; deferred: number } {
  const importIds: string[] = []
  let skippedKnown = 0
  let deferred = 0
  const limit = Number.isFinite(input.limit) ? Math.max(0, input.limit) : Number.POSITIVE_INFINITY
  for (const candidate of input.candidates) {
    if (!candidate.instanceId) continue
    if (candidate.known) {
      skippedKnown += 1
      continue
    }
    if (importIds.length < limit) importIds.push(candidate.instanceId)
    else deferred += 1
  }
  return { importIds, skippedKnown, deferred }
}
