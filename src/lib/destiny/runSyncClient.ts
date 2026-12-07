import type { SyncCursor } from '@/lib/destiny/syncBatch'
import type { SyncedRunSummary } from '@/lib/destiny/syncEvents'

export type RunSyncResponse = {
  ok: boolean
  synced?: number
  imported?: number
  flagged?: number
  builds?: number
  newRuns?: SyncedRunSummary[]
  hasMore?: boolean
  cursor?: SyncCursor | null
  message?: string
  error?: string
}

const CLIENT_TIMEOUT_MS = 25_000

let savedCursor: SyncCursor | null = null
let tail: Promise<void> = Promise.resolve()

export function resetRunSyncClientForTests(): void {
  savedCursor = null
  tail = Promise.resolve()
}

async function postRunSyncOnce(
  body: { includePrevious?: boolean; pages?: number; restart?: boolean },
  signal?: AbortSignal
): Promise<RunSyncResponse> {
  if (body.restart) savedCursor = null
  if (signal?.aborted) return { ok: false, error: 'Sync paused.' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const response = await fetch('/api/destiny/runs/sync', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        includePrevious: Boolean(body.includePrevious),
        pages: body.pages,
        cursor: savedCursor,
      }),
      signal: controller.signal,
    })
    const json = (await response.json().catch(() => ({}))) as RunSyncResponse
    if (!response.ok) {
      return { ok: false, error: json.error || json.message || 'Sync did not finish.' }
    }
    if (json.hasMore && json.cursor) savedCursor = json.cursor
    else savedCursor = null
    return {
      ok: true,
      synced: json.synced,
      imported: json.imported,
      flagged: json.flagged,
      builds: json.builds,
      newRuns: json.newRuns,
      hasMore: Boolean(json.hasMore),
      cursor: json.cursor ?? null,
      message: json.message,
    }
  } catch {
    return { ok: false, error: 'Sync did not finish. You can keep using this page.' }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/** One bounded sync. Calls wait in line so two pages cannot stampede Bungie. */
export function postRunSync(
  body: { includePrevious?: boolean; pages?: number; restart?: boolean },
  signal?: AbortSignal
): Promise<RunSyncResponse> {
  const run = tail.then(() => postRunSyncOnce(body, signal))
  tail = run.then(
    () => undefined,
    () => undefined
  )
  return run
}
