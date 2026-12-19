import { getActivityHistory, getAllClanMembersWithPresence, getPlayerProfile } from '@/lib/destiny/bungieClient'
import { getCachedPostGameCarnageReport } from '@/lib/destiny/pgcrCache'
import {
  evaluateRunLegitimacy,
  verificationStatusFromReview,
} from '@/lib/destiny/legitimacyChecker'
import { resolveActivityByHash } from '@/lib/destiny/manifest'
import {
  extractAllBuildsFromPgcr,
  type PgcrPayload,
} from '@/lib/destiny/pgcrBuildExtractor'
import {
  pgcrStatValue,
  resolvePgcrCompleted,
  resolvePgcrDurationSeconds,
  type ActivityHistoryRowLike,
  type BungieValueMap,
} from '@/lib/destiny/pgcrStats'
import { formatBungieGlobalName } from '@/lib/destiny/guardianIdentity'
import { calculateRunPoints } from '@/lib/destiny/scoring'
import { computeRunBondScore, recordRunBonds } from '@/lib/destiny/bondStore'
import {
  HISTORY_PAGE_SIZE,
  RECENT_HISTORY_PAGES,
  shouldImportActivity,
  syncHistoryDepth,
  type SyncDepthOptions,
} from '@/lib/destiny/runLookup'
import { isPantheonActivityName, squadKeyFromMembers } from '@/lib/destiny/pantheonActivities'
import {
  advanceSyncCursor,
  emptySyncCursor,
  pagesForSyncMode,
  planSyncImports,
  SYNC_MODE_SPECS,
  type SyncCursor,
} from '@/lib/destiny/syncBatch'
import {
  ensureDestinyIndexes,
  findExistingPgcrIds,
  getAdminReviewByRunId,
  getRunRecordById,
  queueAdminReview,
  runRecordExists,
  saveBuildSnapshot,
  saveRunRecord,
} from '@/lib/destiny/store'
import type { StoredDestinyUser } from '@/lib/destiny/destinyUserStore'
import { getValidAccessToken } from '@/lib/destiny/destinyUserStore'
import type {
  ActivityType,
  AdminReviewRecord,
  DestinyCharacterClass,
  DestinyPlatform,
  RunRecord,
  RunTeamMember,
} from '@/lib/destiny/types'

const SYNC_COUNT = 15

interface ActivityHistoryRow extends ActivityHistoryRowLike {
  activityDetails?: {
    instanceId?: string
    mode?: number
    referenceId?: number
    completionReason?: number
  }
  period?: string
  values?: BungieValueMap
}

interface PgcrEntry {
  player?: {
    destinyUserInfo?: {
      membershipId?: number | string
      displayName?: string
      membershipType?: number
      bungieGlobalDisplayName?: string
      bungieGlobalDisplayNameCode?: number | string
    }
    characterClass?: string
    lightLevel?: number
  }
  extended?: { values?: BungieValueMap }
  values?: BungieValueMap
}

interface PgcrResponse extends PgcrPayload {
  activityDetails?: {
    instanceId?: string
    mode?: number
    referenceId?: number
    directorActivityHash?: number
    completionReason?: number
  }
  period?: string
  activityWasStartedFromBeginning?: boolean
  entries?: PgcrEntry[]
}

function parseTeamMembers(entries: PgcrEntry[] = []): RunTeamMember[] {
  return entries
    .filter((e) => e.player?.destinyUserInfo?.membershipId != null)
    .map((e) => {
      const info = e.player!.destinyUserInfo!
      const membershipType = Number(info.membershipType ?? 3)
      const classKey = e.player?.characterClass?.toLowerCase() ?? 'hunter'
      const characterClass: DestinyCharacterClass =
        classKey === 'titan' || classKey === 'warlock' || classKey === 'hunter'
          ? classKey
          : 'hunter'
      const statValues = e.values ?? e.extended?.values

      return {
        membershipId: String(info.membershipId),
        displayName: formatBungieGlobalName(
          info.bungieGlobalDisplayName,
          info.bungieGlobalDisplayNameCode,
          info.displayName ?? 'Guardian'
        ),
        platform:
          (membershipType === 1
            ? 'xbox'
            : membershipType === 2
              ? 'playstation'
              : membershipType === 6
                ? 'epic'
                : 'steam') as DestinyPlatform,
        characterClass,
        kills: pgcrStatValue(statValues, 'kills'),
        deaths: pgcrStatValue(statValues, 'deaths'),
        assists: pgcrStatValue(statValues, 'assists'),
        score: pgcrStatValue(statValues, 'score'),
        powerLevel: e.player?.lightLevel ?? pgcrStatValue(statValues, 'characterLevel'),
        completed: statValues && 'completed' in statValues ? pgcrStatValue(statValues, 'completed') === 1 : undefined,
        timePlayedSeconds:
          statValues && 'timePlayedSeconds' in statValues ? pgcrStatValue(statValues, 'timePlayedSeconds') : undefined,
        fireteamId:
          statValues && 'fireteamId' in statValues ? String(pgcrStatValue(statValues, 'fireteamId')) : undefined,
      }
    })
}

function tagClanMembers(
  members: RunTeamMember[],
  clanId?: string,
  clanName?: string,
  clanMembershipIds?: Set<string>
): RunTeamMember[] {
  if (!clanId || !clanMembershipIds?.size) return members
  return members.map((member) =>
    clanMembershipIds.has(member.membershipId)
      ? { ...member, clanId, clanName }
      : member
  )
}

function analyzeClanMix(
  members: RunTeamMember[],
  userClanId?: string
): { clanMemberCount: number; randoCount: number; isFullClanTeam: boolean } {
  if (!userClanId) {
    return { clanMemberCount: 0, randoCount: Math.max(0, members.length - 1), isFullClanTeam: false }
  }
  const clanMemberCount = members.filter((m) => m.clanId === userClanId).length
  const randoCount = Math.max(0, members.length - clanMemberCount)
  const isFullClanTeam = members.length >= 3 && randoCount === 0
  return { clanMemberCount, randoCount, isFullClanTeam }
}

async function mergeRunRecordOnResync(
  existing: RunRecord,
  incoming: RunRecord,
  review: AdminReviewRecord | null
): Promise<RunRecord> {
  const adminResolved =
    review?.status === 'approved' ||
    review?.status === 'rejected' ||
    Boolean(existing.adminNotes)

  if (!adminResolved) return incoming

  if (review?.status === 'approved') {
    const staffApprovedFullClear =
      review.decision === 'approve'
        ? true
        : review.decision === 'checkpoint_non_scoring'
          ? false
          : existing.staffApprovedFullClear
    return {
      ...incoming,
      verificationStatus: 'verified',
      pointsAwarded: existing.pointsAwarded,
      adminNotes: existing.adminNotes,
      staffApprovedFullClear,
    }
  }

  if (review?.status === 'rejected') {
    return {
      ...incoming,
      verificationStatus: 'rejected',
      pointsAwarded: 0,
      adminNotes: existing.adminNotes,
    }
  }

  return {
    ...incoming,
    verificationStatus: existing.verificationStatus,
    pointsAwarded: existing.pointsAwarded,
    bondPoints: existing.bondPoints ?? incoming.bondPoints,
    newBondMembershipIds: existing.newBondMembershipIds ?? incoming.newBondMembershipIds,
    adminNotes: existing.adminNotes,
    staffApprovedFullClear: existing.staffApprovedFullClear,
  }
}

async function pgcrToRunRecord(
  instanceId: string,
  activityTypeHint: ActivityType,
  userId: string,
  displayName: string,
  userClanId: string | undefined,
  options: {
    pantheonOnly?: boolean
    historyRow?: ActivityHistoryRow
    accessToken?: string
    clanMembershipIds?: Set<string>
    clanName?: string
    ownerMembershipId?: string
  }
): Promise<{ record: RunRecord; pgcr: PgcrResponse } | null> {
  const pgcr = (await getCachedPostGameCarnageReport(instanceId, options.accessToken)) as PgcrResponse
  const details = pgcr.activityDetails
  if (!details) return null

  const completed = resolvePgcrCompleted(pgcr, options.historyRow)
  const checkpointLikely = pgcr.activityWasStartedFromBeginning === false
  const durationSeconds = resolvePgcrDurationSeconds(pgcr, options.historyRow)
  const teamMembers = tagClanMembers(
    parseTeamMembers(pgcr.entries),
    userClanId,
    options.clanName,
    options.clanMembershipIds
  )

  const activityHash = Number(details.referenceId ?? details.directorActivityHash ?? 0)
  let activityName = `Activity ${activityHash || instanceId}`

  if (activityHash > 0) {
    try {
      const activityDef = await resolveActivityByHash(activityHash)
      activityName = activityDef.name
    } catch {
      /* keep fallback name */
    }
  }

  let activityType: ActivityType = activityTypeHint
  if (isPantheonActivityName(activityName)) {
    activityType = 'pantheon'
  } else if (options.pantheonOnly || activityTypeHint === 'pantheon') {
    return null
  }

  const kills = teamMembers.map((m) => m.kills)
  const deaths = teamMembers.map((m) => m.deaths)
  const teamAvgKills = kills.length ? kills.reduce((a, b) => a + b, 0) / kills.length : 0
  const teamAvgDeaths = deaths.length ? deaths.reduce((a, b) => a + b, 0) / deaths.length : 0

  const aiReview = evaluateRunLegitimacy({
    activityType,
    durationSeconds,
    completed,
    checkpointLikely,
    playerCount: teamMembers.length,
    teamAvgDeaths,
    teamAvgKills,
  })

  const verificationStatus = verificationStatusFromReview(aiReview)
  const { clanMemberCount, randoCount, isFullClanTeam } = analyzeClanMix(teamMembers, userClanId)

  // New Bonds: score first-time / growing teammates from PGCR fireteam data.
  let bond: Awaited<ReturnType<typeof computeRunBondScore>> | null = null
  if (options.ownerMembershipId && completed && !checkpointLikely) {
    try {
      bond = await computeRunBondScore(
        {
          pgcrId: instanceId,
          type: activityType,
          completedAt: pgcr.period ? new Date(pgcr.period).toISOString() : new Date().toISOString(),
          durationSeconds,
          teamMembers,
        } as RunRecord,
        options.ownerMembershipId
      )
    } catch (err) {
      console.warn('[runIngestion] bond scoring failed', { instanceId, err })
    }
  }

  const scoring = calculateRunPoints({
    bondPoints: bond?.bondPoints ?? 0,
    activityType,
    clanMemberCount,
    randoCount,
    isFullClanTeam,
    completed,
    checkpointLikely,
    verificationStatus,
    suspiciousScore: aiReview.suspiciousScore,
  })

  const record: RunRecord = {
    id: `run-${instanceId}`,
    pgcrId: instanceId,
    activityId: activityHash,
    activityName,
    type: activityType,
    difficulty: 'normal',
    completedAt: pgcr.period ? new Date(pgcr.period).toISOString() : new Date().toISOString(),
    durationSeconds,
    completed,
    checkpointLikely,
    teamMembers,
    clanMemberCount,
    randoCount,
    isFullClanTeam,
    suspiciousScore: aiReview.suspiciousScore,
    verificationStatus,
    aiReview,
    pointsAwarded: scoring.points,
    bondPoints: scoring.eligible ? (bond?.bondPoints ?? 0) : 0,
    newBondMembershipIds: bond?.newBondIds ?? [],
    ownerMembershipId: options.ownerMembershipId,
    ownerUserId: userId,
    ownerDisplayName: displayName,
    squadKey:
      activityType === 'pantheon'
        ? squadKeyFromMembers(teamMembers.map((member) => member.membershipId))
        : undefined,
  }

  return { record, pgcr }
}

async function loadClanMembershipIds(clanId?: string): Promise<Set<string>> {
  if (!clanId) return new Set()
  try {
    const members = await getAllClanMembersWithPresence(clanId)
    const ids = new Set<string>()
    for (const member of members) {
      const info = member.destinyUserInfo ?? member.bungieNetUserInfo
      if (info?.membershipId != null) ids.add(String(info.membershipId))
    }
    return ids
  } catch (err) {
    console.warn('[runIngestion] clan roster lookup failed', { clanId, err })
    return new Set()
  }
}

type SyncResult = {
  synced: number
  imported: number
  flagged: number
  skipped: number
  builds: number
  newRuns: {
    activityName: string
    activityType: ActivityType
    pointsAwarded: number
    verificationStatus: RunRecord['verificationStatus']
  }[]
  hasMore: boolean
  cursor: SyncCursor | null
  remaining?: ScoreRunRequest[]
}

export type ScoreRunRequest = { instanceId: string; type: 'raid' | 'dungeon' }

export async function syncRunsForUser(
  stored: StoredDestinyUser,
  options: SyncDepthOptions & {
    maxNewImports?: number
    timeBudgetMs?: number
    cursor?: SyncCursor
  } = {}
): Promise<SyncResult> {
  await ensureDestinyIndexes()

  const accessToken = (await getValidAccessToken(stored)) ?? undefined
  const budgetMs = options.timeBudgetMs ?? Number.POSITIVE_INFINITY
  const started = Date.now()
  const overBudget = () => Date.now() - started >= budgetMs

  const membershipType = stored.destinyMembershipType
  const membershipId = stored.bungieMembershipId
  if (!membershipType || !membershipId) {
    throw new Error('Missing Destiny membership — disconnect and reconnect Bungie.')
  }

  const clanMembershipIds = overBudget() ? new Set<string>() : await loadClanMembershipIds(stored.clanId)

  const profile = (await getPlayerProfile(membershipType, membershipId, [100, 200], accessToken)) as {
    characters?: { data?: Record<string, { classType?: number }> }
  }

  const characterIds = Object.keys(profile.characters?.data ?? {})
  if (!characterIds.length) {
    throw new Error('No characters found on linked Bungie account.')
  }

  const depth = syncHistoryDepth(options)
  const seen = new Set<string>()
  let synced = 0
  let imported = 0
  let flagged = 0
  let skipped = 0
  let builds = 0
  const newRuns: SyncResult['newRuns'] = []
  const maxNew = options.maxNewImports ?? Number.POSITIVE_INFINITY
  let cursor = options.cursor ?? emptySyncCursor()
  let importedNew = 0
  let hasMore = false
  const characterCount = characterIds.length

  const importOne = async (
    instanceId: string,
    activityTypeHint: ActivityType,
    pantheonOnly: boolean,
    row: ActivityHistoryRow,
    includePrevious: boolean,
    activityKind: 'raid' | 'dungeon' | 'pantheon'
  ) => {
    try {
      const result = await pgcrToRunRecord(
        instanceId,
        activityTypeHint,
        stored.userId,
        stored.bungieDisplayName,
        stored.clanId,
        {
          pantheonOnly,
          historyRow: row,
          accessToken,
          clanMembershipIds,
          clanName: stored.clanName,
          ownerMembershipId: stored.bungieMembershipId || undefined,
        }
      )
      if (!result) {
        skipped++
        return
      }

      let { record, pgcr } = result
      if (!shouldImportActivity(record.completedAt, includePrevious, activityKind)) {
        skipped++
        return
      }
      if (activityKind !== 'pantheon') record.scoredInActiveSeason = true

      const existing = await getRunRecordById(record.id)
      if (existing) {
        const review = await getAdminReviewByRunId(record.id)
        record = await mergeRunRecordOnResync(existing, record, review)
      }
      if (activityKind !== 'pantheon' || existing?.scoredInActiveSeason) record.scoredInActiveSeason = true

      const isNew = !(await runRecordExists(record.id))
      await saveRunRecord(record)

      if (
        record.verificationStatus === 'verified' &&
        (record.pointsAwarded ?? 0) > 0 &&
        stored.bungieMembershipId
      ) {
        await recordRunBonds(record, stored.bungieMembershipId).catch((err) =>
          console.warn('[runIngestion] bond persist failed', { runId: record.id, err })
        )
      }

      if (isNew) {
        imported++
        newRuns.push({
          activityName: record.activityName,
          activityType: record.type,
          pointsAwarded: record.pointsAwarded ?? 0,
          verificationStatus: record.verificationStatus,
        })
      }

      if (record.verificationStatus === 'verified' || record.verificationStatus === 'flagged') {
        const memberBuilds = await extractAllBuildsFromPgcr(pgcr, record, membershipId)
        for (const build of memberBuilds) {
          await saveBuildSnapshot(build)
          builds++
        }
      }

      if (record.verificationStatus === 'flagged') {
        const review = await getAdminReviewByRunId(record.id)
        const reviewClosed = review?.status === 'approved' || review?.status === 'rejected'
        if (!reviewClosed) {
          flagged++
          await queueAdminReview({
            id: `review-${record.id}`,
            runId: record.id,
            suspiciousScore: record.suspiciousScore,
            aiSummary: record.aiReview?.summary ?? 'Flagged for manual review',
            status: 'pending',
            run: record,
          })
        }
      }

      synced++
    } catch (err) {
      console.warn('[runIngestion] PGCR failed', instanceId, err)
      skipped++
    }
  }

  while (cursor.character < characterCount) {
    if (Number.isFinite(maxNew) && importedNew >= maxNew) {
      hasMore = true
      break
    }
    if (overBudget()) {
      hasMore = true
      break
    }
    const spec = SYNC_MODE_SPECS[cursor.mode]
    if (!spec) {
      cursor = { character: cursor.character + 1, mode: 0, page: 0 }
      continue
    }
    const characterId = characterIds[cursor.character]
    if (!characterId) break
    const countPerPage = spec.deep ? depth.countPerPage : SYNC_COUNT
    const includePrevious = depth.includePrevious && spec.deep
    const activityKind = spec.hint
    let activities: ActivityHistoryRow[] = []
    try {
      const response = (await getActivityHistory(
        membershipType,
        membershipId,
        characterId,
        spec.mode,
        countPerPage,
        accessToken,
        cursor.page
      )) as { activities?: ActivityHistoryRow[] }
      activities = response?.activities ?? []
    } catch (err) {
      console.warn('[runIngestion] activity history failed', { mode: spec.mode, characterId, err })
      const next = advanceSyncCursor(cursor, { characterCount, shortPage: true, depthPages: depth.pages })
      cursor = next.cursor
      if (next.done) {
        hasMore = false
        break
      }
      continue
    }

    const pageRows: { instanceId: string; row: ActivityHistoryRow }[] = []
    for (const row of activities) {
      const instanceId = row.activityDetails?.instanceId
      if (!instanceId || seen.has(instanceId)) continue
      if (!shouldImportActivity(row.period, includePrevious, activityKind)) continue
      seen.add(instanceId)
      pageRows.push({ instanceId, row })
    }
    const known = await findExistingPgcrIds(pageRows.map((row) => row.instanceId))
    const room = Number.isFinite(maxNew) ? Math.max(0, maxNew - importedNew) : Number.POSITIVE_INFINITY
    const plan = planSyncImports({
      candidates: pageRows.map((row) => ({ instanceId: row.instanceId, known: known.has(row.instanceId) })),
      limit: room,
    })
    skipped += plan.skippedKnown
    const rowById = new Map(pageRows.map((row) => [row.instanceId, row.row]))
    let stoppedEarly = false
    for (const instanceId of plan.importIds) {
      if (overBudget()) {
        stoppedEarly = true
        hasMore = true
        break
      }
      const row = rowById.get(instanceId)
      if (!row) continue
      await importOne(instanceId, spec.hint, spec.pantheonOnly, row, includePrevious, activityKind)
      importedNew += 1
    }
    if (stoppedEarly || plan.deferred > 0) {
      hasMore = true
      break
    }
    const shortPage = activities.length < countPerPage || cursor.page + 1 >= pagesForSyncMode(cursor.mode, depth.pages)
    const next = advanceSyncCursor(cursor, { characterCount, shortPage, depthPages: depth.pages })
    cursor = next.cursor
    if (next.done) {
      hasMore = false
      break
    }
  }

  return { synced, imported, flagged, skipped, builds, newRuns, hasMore, cursor: hasMore ? cursor : null }
}

/** Score specific raid or dungeon PGCRs, including clears from before this season. */
export async function scoreSelectedRuns(
  stored: StoredDestinyUser,
  runs: ScoreRunRequest[],
  options: { timeBudgetMs?: number } = {}
): Promise<SyncResult> {
  await ensureDestinyIndexes()
  const accessToken = (await getValidAccessToken(stored)) ?? undefined
  const membershipId = stored.bungieMembershipId
  if (!membershipId) throw new Error('That Guardian is not linked on TopNest yet.')

  const budgetMs = options.timeBudgetMs ?? Number.POSITIVE_INFINITY
  const started = Date.now()
  const overBudget = () => Date.now() - started >= budgetMs
  const clanMembershipIds = overBudget() ? new Set<string>() : await loadClanMembershipIds(stored.clanId)
  let synced = 0
  let imported = 0
  let flagged = 0
  let skipped = 0
  let builds = 0
  const newRuns: SyncResult['newRuns'] = []
  const seen = new Set<string>()
  const queued = runs.slice(0, RECENT_HISTORY_PAGES * HISTORY_PAGE_SIZE * 2)
  const remaining: ScoreRunRequest[] = []

  for (let index = 0; index < queued.length; index += 1) {
    const requested = queued[index]
    if (!requested) continue
    if (overBudget()) {
      remaining.push(...queued.slice(index).filter((row) => /^\d{1,22}$/.test(row.instanceId) && !seen.has(row.instanceId)))
      break
    }
    if (!/^\d{1,22}$/.test(requested.instanceId) || seen.has(requested.instanceId)) continue
    seen.add(requested.instanceId)
    try {
      const result = await pgcrToRunRecord(
        requested.instanceId,
        requested.type,
        stored.userId,
        stored.bungieDisplayName,
        stored.clanId,
        {
          accessToken,
          clanMembershipIds,
          clanName: stored.clanName,
          ownerMembershipId: membershipId,
        }
      )
      if (!result || (result.record.type !== 'raid' && result.record.type !== 'dungeon')) {
        skipped++
        continue
      }
      let { record, pgcr } = result
      record.scoredInActiveSeason = true
      const existing = await getRunRecordById(record.id)
      if (existing) {
        const review = await getAdminReviewByRunId(record.id)
        record = await mergeRunRecordOnResync(existing, record, review)
        record.scoredInActiveSeason = true
      }
      const isNew = !(await runRecordExists(record.id))
      await saveRunRecord(record)
      if (record.verificationStatus === 'verified' && (record.pointsAwarded ?? 0) > 0) {
        await recordRunBonds(record, membershipId).catch((err) =>
          console.warn('[runIngestion] bond persist failed', { runId: record.id, err })
        )
      }
      if (isNew) {
        imported++
        newRuns.push({
          activityName: record.activityName,
          activityType: record.type,
          pointsAwarded: record.pointsAwarded ?? 0,
          verificationStatus: record.verificationStatus,
        })
      }
      if (record.verificationStatus === 'verified' || record.verificationStatus === 'flagged') {
        const memberBuilds = await extractAllBuildsFromPgcr(pgcr, record, membershipId)
        for (const build of memberBuilds) {
          await saveBuildSnapshot(build)
          builds++
        }
      }
      if (record.verificationStatus === 'flagged') {
        const review = await getAdminReviewByRunId(record.id)
        const reviewClosed = review?.status === 'approved' || review?.status === 'rejected'
        if (!reviewClosed) {
          flagged++
          await queueAdminReview({
            id: `review-${record.id}`,
            runId: record.id,
            suspiciousScore: record.suspiciousScore,
            aiSummary: record.aiReview?.summary ?? 'Flagged for manual review',
            status: 'pending',
            run: record,
          })
        }
      }
      synced++
    } catch (err) {
      console.warn('[runIngestion] selected PGCR failed', requested.instanceId, err)
      skipped++
    }
  }

  return {
    synced,
    imported,
    flagged,
    skipped,
    builds,
    newRuns,
    hasMore: remaining.length > 0,
    cursor: null,
    remaining,
  }
}
