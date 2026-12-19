import { LOOKUP_CLIENT_TIMEOUT_MS } from '@/lib/destiny/syncBatch'
import type { HistoryWalkCursor, LookupRunRow } from '@/lib/destiny/runLookup'

export type RunLookupResponse = {
  displayName?: string
  membershipId?: string
  membershipType?: number
  runs?: LookupRunRow[]
  hasMore?: boolean
  cursor?: HistoryWalkCursor | null
  message?: string
  error?: string
}

export type ScoreLookupResponse = {
  ok?: boolean
  synced?: number
  imported?: number
  flagged?: number
  skipped?: number
  hasMore?: boolean
  remaining?: { instanceId: string; type: 'raid' | 'dungeon' }[]
  message?: string
  error?: string
}

async function fetchJson<T>(url: string, init: RequestInit, timeoutMs = LOOKUP_CLIENT_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, credentials: 'include', signal: controller.signal })
    const json = (await response.json().catch(() => ({}))) as T & { error?: string }
    if (!response.ok) {
      throw new Error(json.error || 'Lookup did not finish.')
    }
    return json
  } finally {
    clearTimeout(timer)
  }
}

/** Walk lookup pages until Bungie history is caught up or the caller stops. */
export async function fetchRunLookupPages(
  params: URLSearchParams,
  options: { maxBatches?: number; signal?: AbortSignal } = {}
): Promise<RunLookupResponse> {
  const maxBatches = options.maxBatches ?? 6
  const runs: LookupRunRow[] = []
  const seen = new Set<string>()
  let displayName = ''
  let membershipId = ''
  let membershipType = 3
  let cursor: HistoryWalkCursor | null = null
  let hasMore = false
  let message: string | undefined

  for (let batch = 0; batch < maxBatches; batch += 1) {
    if (options.signal?.aborted) break
    const query = new URLSearchParams(params)
    if (cursor) {
      query.set('character', String(cursor.character))
      query.set('mode', String(cursor.mode))
      query.set('page', String(cursor.page))
    }
    const json = await fetchJson<RunLookupResponse>(`/api/destiny/runs/lookup?${query.toString()}`, {
      method: 'GET',
      signal: options.signal,
    })
    displayName = json.displayName || displayName
    membershipId = json.membershipId || membershipId
    membershipType = json.membershipType || membershipType
    for (const row of json.runs ?? []) {
      if (seen.has(row.instanceId)) continue
      seen.add(row.instanceId)
      runs.push(row)
    }
    hasMore = Boolean(json.hasMore && json.cursor)
    cursor = json.cursor ?? null
    message = json.message
    if (!hasMore) break
  }

  return {
    displayName,
    membershipId,
    membershipType,
    runs,
    hasMore,
    cursor,
    message: hasMore ? message || 'More runs are still loading.' : message,
  }
}

export async function scoreLookupRuns(input: {
  membershipId?: string
  membershipType?: number
  displayName?: string
  runs: { instanceId: string; type: 'raid' | 'dungeon' }[]
}): Promise<ScoreLookupResponse> {
  let pending = input.runs
  let synced = 0
  let imported = 0
  let message = ''
  for (let batch = 0; batch < 6 && pending.length; batch += 1) {
    const json = await fetchJson<ScoreLookupResponse>('/api/destiny/runs/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        membershipId: input.membershipId,
        membershipType: input.membershipType,
        displayName: input.displayName,
        runs: pending,
      }),
    })
    synced += json.synced ?? 0
    imported += json.imported ?? 0
    message = json.message || message
    pending = json.remaining ?? []
    if (!json.hasMore || !pending.length) {
      return { ...json, synced, imported, message: message || `Added ${synced} run(s) to scoring.` }
    }
  }
  return {
    ok: true,
    synced,
    imported,
    hasMore: pending.length > 0,
    remaining: pending,
    message: pending.length ? 'More runs are still loading. Add them again to finish.' : message,
  }
}
