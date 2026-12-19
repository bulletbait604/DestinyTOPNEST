import { activityHistoryPath, getActivityHistory } from '@/lib/destiny/bungieClient'
import { splitBungieNameQuery } from '@/lib/destiny/guardianDirectory'
import {
  durationFromActivityHistory,
  isActivityHistoryCompleted,
  pgcrStatValue,
  type ActivityHistoryRowLike,
} from '@/lib/destiny/pgcrStats'
import { isRunInActiveSeasonPacific } from '@/lib/destiny/runDates'
import type { RunRecord } from '@/lib/destiny/types'

export function parseLookupQuery(
  q: string
):
  | { kind: 'name'; displayName: string; code: number }
  | { kind: 'pgcr'; pgcrId: string }
  | { kind: 'empty' }
  | { kind: 'invalid' } {
  const trimmed = q.trim()
  if (!trimmed) return { kind: 'empty' }
  const name = splitBungieNameQuery(trimmed)
  if (name) return { kind: 'name', displayName: name.displayName, code: name.code }
  if (/^\d{5,22}$/.test(trimmed)) return { kind: 'pgcr', pgcrId: trimmed }
  return { kind: 'invalid' }
}

/** Last five Bungie history pages (0–4) at 25 activities each. */
export const RECENT_HISTORY_PAGES = 5
/** Deeper walk when the player asks for previous clears. */
export const PREVIOUS_HISTORY_PAGES = 8
export const HISTORY_PAGE_SIZE = 25

export type SyncDepthOptions = {
  pages?: number
  countPerPage?: number
  includePrevious?: boolean
  /** Request pages until a short page comes back, capped by `pages` (max 40). */
  walkUntilEmpty?: boolean
}

export function syncHistoryDepth(options: SyncDepthOptions = {}): {
  pages: number
  countPerPage: number
  includePrevious: boolean
} {
  const includePrevious = Boolean(options.includePrevious)
  const requestedPages = options.pages ?? (includePrevious ? PREVIOUS_HISTORY_PAGES : RECENT_HISTORY_PAGES)
  const requestedCount = options.countPerPage ?? HISTORY_PAGE_SIZE
  const pageCap = options.walkUntilEmpty ? 80 : 8
  return {
    pages: Math.min(pageCap, Math.max(1, requestedPages)),
    countPerPage: Math.min(250, Math.max(1, requestedCount)),
    includePrevious,
  }
}

/**
 * Raid and dungeon pages are the window: every clear on those pages is imported,
 * including dates before launch or the season start. Pantheon still stays in-season
 * unless the player asked for a previous walk.
 */
export function shouldImportActivity(
  period: string | undefined,
  includePrevious: boolean,
  activity: 'raid' | 'dungeon' | 'pantheon' = 'raid'
): boolean {
  if (activity === 'raid' || activity === 'dungeon') return true
  if (includePrevious) return true
  if (!period) return true
  return isRunInActiveSeasonPacific(period)
}

export type LookupScoreStatus = 'scored' | 'flagged' | 'unscored'

export function classifyStoredRun(
  existing: Pick<RunRecord, 'verificationStatus' | 'pointsAwarded' | 'checkpointLikely'> | null,
  completed: boolean
): LookupScoreStatus {
  if (existing?.verificationStatus === 'flagged' || existing?.checkpointLikely) return 'flagged'
  if (existing && existing.verificationStatus === 'verified' && (existing.pointsAwarded ?? 0) > 0) return 'scored'
  if (!completed) return 'flagged'
  return 'unscored'
}

export function lookupStatusText(status: LookupScoreStatus, points: number): string {
  if (status === 'scored') return `Already Scored (+${points} pts)`
  if (status === 'flagged') return 'Flagged/Checkpoint'
  return 'Not Scored Yet'
}

export type HistoryActivity = {
  instanceId: string
  type: 'raid' | 'dungeon'
  period?: string
  durationSeconds: number
  completed: boolean
  referenceId?: number
  playerCount: number
}

export function activityFromHistoryRow(
  row: ActivityHistoryRowLike & { activityDetails?: { instanceId?: string; referenceId?: number } },
  type: 'raid' | 'dungeon'
): HistoryActivity | null {
  const instanceId = row.activityDetails?.instanceId
  if (!instanceId) return null
  const completedFlag = isActivityHistoryCompleted(row)
  return {
    instanceId: String(instanceId),
    type,
    period: row.period,
    durationSeconds: durationFromActivityHistory(row),
    completed: completedFlag !== false,
    referenceId: row.activityDetails?.referenceId,
    playerCount: pgcrStatValue(row.values, 'playerCount'),
  }
}

export type LookupRunRow = {
  instanceId: string
  activityName: string
  type: 'raid' | 'dungeon'
  completedAt: string
  durationSeconds: number
  completed: boolean
  checkpointLikely: boolean
  teammateCount: number
  status: LookupScoreStatus
  statusLabel: string
  pointsAwarded: number
  bondPoints: number
  membershipId: string
  membershipType: number
  displayName: string
}

export function buildLookupRows(input: {
  activities: HistoryActivity[]
  existing: Array<
    Pick<
      RunRecord,
      'pgcrId' | 'verificationStatus' | 'pointsAwarded' | 'checkpointLikely' | 'activityName' | 'bondPoints'
    >
  >
  names: Record<string, string>
  membershipId: string
  membershipType: number
  displayName: string
}): LookupRunRow[] {
  const byPgcr = new Map(input.existing.map((run) => [run.pgcrId, run]))
  const seen = new Set<string>()
  const rows: LookupRunRow[] = []
  for (const activity of input.activities) {
    if (seen.has(activity.instanceId)) continue
    seen.add(activity.instanceId)
    const existing = byPgcr.get(activity.instanceId) ?? null
    const status = classifyStoredRun(existing, activity.completed)
    const points = existing?.pointsAwarded ?? 0
    rows.push({
      instanceId: activity.instanceId,
      activityName: existing?.activityName || input.names[String(activity.referenceId ?? '')] || (activity.type === 'raid' ? 'Raid' : 'Dungeon'),
      type: activity.type,
      completedAt: activity.period ?? '',
      durationSeconds: activity.durationSeconds,
      completed: activity.completed,
      checkpointLikely: Boolean(existing?.checkpointLikely) || !activity.completed,
      teammateCount: activity.playerCount,
      status,
      statusLabel: lookupStatusText(status, points),
      pointsAwarded: points,
      bondPoints: existing?.bondPoints ?? 0,
      membershipId: input.membershipId,
      membershipType: input.membershipType,
      displayName: input.displayName,
    })
  }
  return rows
}

export function runsToScore(
  rows: LookupRunRow[],
  instanceIds?: string[]
): { instanceId: string; type: 'raid' | 'dungeon' }[] {
  const wanted = instanceIds?.length ? new Set(instanceIds) : null
  return rows
    .filter((row) => row.status !== 'scored')
    .filter((row) => (wanted ? wanted.has(row.instanceId) : true))
    .map((row) => ({ instanceId: row.instanceId, type: row.type }))
}

type HistoryGetter = (
  membershipType: number,
  membershipId: string,
  characterId: string,
  mode: number,
  count: number,
  accessToken?: string,
  page?: number
) => Promise<{ activities?: ActivityHistoryRowLike[] }>

export type HistoryWalkCursor = {
  character: number
  mode: number
  page: number
}

export type HistoryWalkResult = {
  activities: HistoryActivity[]
  hasMore: boolean
  cursor: HistoryWalkCursor | null
}

export function parseHistoryWalkCursor(value: unknown): HistoryWalkCursor | undefined {
  if (!value || typeof value !== 'object') return undefined
  const cursor = value as Record<string, unknown>
  const character = Number(cursor.character)
  const mode = Number(cursor.mode)
  const page = Number(cursor.page)
  if (!Number.isInteger(character) || character < 0 || character > 12) return undefined
  if (!Number.isInteger(mode) || mode < 0 || mode > 1) return undefined
  if (!Number.isInteger(page) || page < 0 || page > 80) return undefined
  return { character, mode, page }
}

const LOOKUP_MODES = [
  [4, 'raid'],
  [82, 'dungeon'],
] as const

/** Walk raid and dungeon history pages. Stops a mode early when a page is short. */
export async function collectRaidDungeonHistory(
  input: {
    membershipType: number
    membershipId: string
    characterIds: string[]
    pages: number
    countPerPage: number
    accessToken?: string
    timeBudgetMs?: number
    cursor?: HistoryWalkCursor
  },
  getHistory: HistoryGetter = getActivityHistory as HistoryGetter
): Promise<HistoryWalkResult> {
  const found: HistoryActivity[] = []
  const budgetMs = input.timeBudgetMs ?? Number.POSITIVE_INFINITY
  const started = Date.now()
  const overBudget = () => Number.isFinite(budgetMs) && Date.now() - started >= budgetMs
  let character = input.cursor?.character ?? 0
  let modeIndex = input.cursor?.mode ?? 0
  let page = input.cursor?.page ?? 0

  while (character < input.characterIds.length) {
    if (overBudget()) {
      return { activities: found, hasMore: true, cursor: { character, mode: modeIndex, page } }
    }
    const characterId = input.characterIds[character]
    const spec = LOOKUP_MODES[modeIndex]
    if (!characterId || !spec) {
      character += 1
      modeIndex = 0
      page = 0
      continue
    }
    const [mode, type] = spec
    let batch: ActivityHistoryRowLike[] = []
    try {
      const response = await getHistory(
        input.membershipType,
        input.membershipId,
        characterId,
        mode,
        input.countPerPage,
        input.accessToken,
        page
      )
      batch = response?.activities ?? []
    } catch (error) {
      if (found.length) {
        return { activities: found, hasMore: true, cursor: { character, mode: modeIndex, page } }
      }
      throw error
    }
    for (const row of batch) {
      const activity = activityFromHistoryRow(row, type)
      if (activity) found.push(activity)
    }
    const shortPage = batch.length < input.countPerPage || page + 1 >= input.pages
    if (!shortPage) {
      page += 1
      continue
    }
    page = 0
    modeIndex += 1
    if (modeIndex >= LOOKUP_MODES.length) {
      modeIndex = 0
      character += 1
    }
  }
  return { activities: found, hasMore: false, cursor: null }
}

export { activityHistoryPath }
