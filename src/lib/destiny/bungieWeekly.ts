/**
 * Load this week's featured raids and dungeons from Destiny2/Milestones.
 * Results are cached until the next Tuesday 17:00 UTC reset and never reused
 * for a later week.
 *
 * Public milestones already include activity hashes. Known raid and dungeon
 * hashes resolve from the local catalog so a cache miss does not wait on
 * dozens of manifest definition calls.
 */

import { ACTIVITY_CATALOG } from '@/lib/destiny/activityCatalog'
import { getDestinyEntityDefinition, getPublicMilestones } from '@/lib/destiny/bungieClient'
import { destinyApiKey } from '@/lib/destiny/env'
import {
  CANONICAL_DUNGEONS,
  CANONICAL_RAIDS,
  DUNGEON_ACTIVITY_MODE,
  RAID_ACTIVITY_MODE,
  knownFeaturedActivity,
  selectFeaturedWeeklyActivities,
  type FeaturedSelection,
  type WeeklyMilestoneSnapshot,
} from '@/lib/destiny/weeklyFeaturedSelection'
import { readMongoWeeklyRotation, writeMongoWeeklyRotation, type WeeklyRotationStore } from '@/lib/destiny/weeklyRotationCache'
import { fetchScrapedFeaturedWeek } from '@/lib/destiny/weeklyRotationScrape'
import { getCurrentWeekResetStart, getNextWeeklyReset } from '@/lib/destiny/weeklyRotation'
import {
  clearLiveFeaturedWeek,
  getLiveFeaturedWeek,
  setLiveFeaturedWeek,
  type LiveFeaturedWeek,
  type LiveRotationSource,
} from '@/lib/destiny/weeklyRotationLive'

const DISPLAY_BY_KEY = new Map<string, string>(
  [...CANONICAL_RAIDS, ...CANONICAL_DUNGEONS].map((name) => [name.toLowerCase(), name])
)

const NAME_BY_HASH = new Map<number, string>()
for (const [key, entry] of Object.entries(ACTIVITY_CATALOG)) {
  if (key === 'pantheon') continue
  const display = DISPLAY_BY_KEY.get(key)
  if (display) NAME_BY_HASH.set(entry.hash, display)
}

interface PublicMilestoneActivity {
  activityHash?: number | string
  activityModeType?: number | string
  challengeObjectiveHashes?: Array<number | string>
}

interface PublicMilestone {
  milestoneHash?: number | string
  activities?: PublicMilestoneActivity[]
  startDate?: string
  endDate?: string
  order?: number
}

interface DefinitionDisplay {
  displayProperties?: { name?: string; description?: string }
  friendlyName?: string
  directActivityModeType?: number
}

export interface BungieMilestoneLoadDeps {
  getMilestones?: () => Promise<unknown>
  getDefinition?: (entityType: string, hash: number) => Promise<DefinitionDisplay | null>
}

let inflight: Promise<void> | null = null
let inflightWeek: string | null = null
let failure: { weekStart: string; untilMs: number } | null = null

export type WeeklyMilestoneLoader = (now: Date) => Promise<FeaturedSelection | null>

function asNumber(value: number | string | undefined): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

function weekStartFor(now: Date): string {
  return getCurrentWeekResetStart(now).toISOString().slice(0, 10)
}

function warnWeekly(message: string, detail?: string): void {
  if (detail) console.warn(`[weekly] ${message}: ${detail}`)
  else console.warn(`[weekly] ${message}`)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error'
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await fn(items[index]!)
    }
  })
  await Promise.all(workers)
  return results
}

async function readDefinition(
  entityType: string,
  hash: number,
  getDefinition?: BungieMilestoneLoadDeps['getDefinition']
): Promise<DefinitionDisplay | null> {
  try {
    if (getDefinition) return await getDefinition(entityType, hash)
    return (await getDestinyEntityDefinition(entityType, hash)) as DefinitionDisplay
  } catch (error) {
    warnWeekly(`${entityType} ${hash} lookup failed`, errorMessage(error))
    return null
  }
}

function milestoneEntries(response: unknown): Array<[string, PublicMilestone]> {
  if (!response || typeof response !== 'object') return []
  if (Array.isArray(response)) {
    return response.map((entry, index) => {
      const milestone = entry as PublicMilestone
      return [String(milestone.milestoneHash ?? index), milestone]
    })
  }
  return Object.entries(response as Record<string, PublicMilestone>)
}

function activityIsRelevant(activity: PublicMilestoneActivity): boolean {
  const mode = asNumber(activity.activityModeType)
  const hash = asNumber(activity.activityHash)
  return mode === RAID_ACTIVITY_MODE || mode === DUNGEON_ACTIVITY_MODE || (hash != null && NAME_BY_HASH.has(hash))
}

function milestoneText(definition: DefinitionDisplay | null): string {
  return `${definition?.displayProperties?.name ?? ''} ${definition?.friendlyName ?? ''} ${definition?.displayProperties?.description ?? ''}`.toLowerCase()
}

function endsWithinWeek(milestone: PublicMilestone, now: Date): boolean {
  if (!milestone.endDate) return false
  const end = Date.parse(milestone.endDate)
  return Number.isFinite(end) && end > now.getTime() && end <= now.getTime() + 8 * 24 * 60 * 60 * 1000
}

/** Featured, pantheon, nightfall, or anything that ends before the following reset. */
function milestoneLooksWeekly(definition: DefinitionDisplay | null, milestone: PublicMilestone, now: Date): boolean {
  const text = milestoneText(definition)
  if (/feature|rotator|pinnacle|pantheon|nightfall|grandmaster/.test(text)) return true
  if ((milestone.activities ?? []).some(activityIsRelevant)) return true
  return endsWithinWeek(milestone, now)
}

function pairComplete(selection: FeaturedSelection | null): boolean {
  return Boolean(selection && selection.raids.length >= 2 && selection.dungeons.length >= 2)
}

function snapshotFromMilestone(
  hash: string,
  milestone: PublicMilestone,
  definition: DefinitionDisplay | null,
  activityNames: Map<number, { name?: string; mode?: number }>
): WeeklyMilestoneSnapshot {
  return {
    milestoneHash: hash,
    name: definition?.displayProperties?.name,
    friendlyName: definition?.friendlyName,
    description: definition?.displayProperties?.description,
    order: milestone.order,
    startDate: milestone.startDate,
    endDate: milestone.endDate,
    activities: (milestone.activities ?? []).flatMap((activity) => {
      const activityHash = asNumber(activity.activityHash)
      const known = activityHash != null ? NAME_BY_HASH.get(activityHash) : undefined
      const resolved = activityHash != null ? activityNames.get(activityHash) : undefined
      const name = known ?? resolved?.name
      const mode = asNumber(activity.activityModeType) ?? resolved?.mode
      if (!name && mode !== RAID_ACTIVITY_MODE && mode !== DUNGEON_ACTIVITY_MODE) return []
      return [{ name, activityModeType: mode }]
    }),
  }
}

function catalogSnapshots(entries: Array<[string, PublicMilestone]>): WeeklyMilestoneSnapshot[] {
  return entries.map(([hash, milestone]) => snapshotFromMilestone(hash, milestone, null, new Map()))
}

function activityHasWeeklyChallenge(activity: PublicMilestoneActivity): boolean {
  return (activity.challengeObjectiveHashes ?? []).some((hash) => asNumber(hash) != null)
}

function milestoneHasWeeklyChallenge(milestone: PublicMilestone): boolean {
  return (milestone.activities ?? []).some(activityHasWeeklyChallenge)
}

function dedupeNames(names: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const name of names) {
    const key = name.trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out
}

/**
 * Current public milestones list every raid, not a single "Featured Raid" row.
 * Featured rotator raids are the canonical raids whose live activities carry a
 * weekly challenge. The current expansion raid can also have a challenge, so
 * names outside the rotator catalog are ignored.
 */
function selectRotatorChallenges(
  rows: Array<{ milestone: PublicMilestone; definition: DefinitionDisplay | null }>,
  now: Date
): FeaturedSelection | null {
  const raids: string[] = []
  const dungeons: string[] = []
  const ends: number[] = []
  for (const { milestone, definition } of rows) {
    if (!milestoneHasWeeklyChallenge(milestone)) continue
    const start = milestone.startDate ? Date.parse(milestone.startDate) : Number.NaN
    const end = milestone.endDate ? Date.parse(milestone.endDate) : Number.NaN
    if (Number.isFinite(start) && start > now.getTime()) continue
    if (Number.isFinite(end) && end <= now.getTime()) continue
    const known = knownFeaturedActivity(definition?.displayProperties?.name ?? '')
    if (!known) continue
    if (known.kind === 'raid') raids.push(known.display)
    else dungeons.push(known.display)
    if (Number.isFinite(end)) ends.push(end)
  }
  const uniqueRaids = dedupeNames(raids)
  const uniqueDungeons = dedupeNames(dungeons)
  if (uniqueRaids.length < 2 && uniqueDungeons.length < 2) return null
  return {
    raids: uniqueRaids.slice(0, 2),
    dungeons: uniqueDungeons.slice(0, 2),
    endsAtMs: ends.length ? Math.min(...ends) : undefined,
  }
}

function mergeSelections(primary: FeaturedSelection | null, fallback: FeaturedSelection | null): FeaturedSelection | null {
  if (!primary) return fallback
  if (!fallback) return primary
  const raids = primary.raids.length >= 2 ? primary.raids : fallback.raids
  const dungeons = primary.dungeons.length >= 2 ? primary.dungeons : fallback.dungeons
  const ends = [primary.endsAtMs, fallback.endsAtMs].filter((value): value is number => value != null && Number.isFinite(value))
  if (raids.length < 2 && dungeons.length < 2 && !primary.pantheon && !fallback.pantheon && !primary.nightfall && !fallback.nightfall) {
    return null
  }
  return {
    raids: raids.slice(0, 2),
    dungeons: dungeons.slice(0, 2),
    pantheon: primary.pantheon || fallback.pantheon,
    nightfall: primary.nightfall || fallback.nightfall,
    endsAtMs: ends.length ? Math.min(...ends) : undefined,
  }
}

/** Fetch milestones and resolve activity names. Null when the API key is missing or the call fails. */
export async function loadBungieFeaturedSelection(
  now: Date,
  deps: BungieMilestoneLoadDeps = {}
): Promise<FeaturedSelection | null> {
  if (!deps.getMilestones && !destinyApiKey()) {
    warnWeekly('Bungie API key is not configured; skipping live milestones')
    return null
  }

  let response: unknown
  try {
    response = await (deps.getMilestones ?? getPublicMilestones)()
  } catch (error) {
    warnWeekly('Bungie milestone refresh failed', errorMessage(error))
    throw error
  }

  const entries = milestoneEntries(response)
  if (!entries.length) {
    warnWeekly('Bungie milestones response was empty')
    return null
  }

  const fromCatalog = selectFeaturedWeeklyActivities(catalogSnapshots(entries), now)
  if (pairComplete(fromCatalog)) {
    console.info(
      `[weekly] live milestones resolved from activity hashes (${fromCatalog!.raids.join(', ')}; ${fromCatalog!.dungeons.join(', ')})`
    )
    return fromCatalog
  }

  const candidates = entries.filter(
    ([, milestone]) => milestoneLooksWeekly(null, milestone, now) || (milestone.activities?.length ?? 0) > 0
  )
  const definitions = await mapPool(candidates, 6, async ([hash, milestone]) => {
    const numeric = asNumber(milestone.milestoneHash) ?? asNumber(hash)
    const definition = numeric != null ? await readDefinition('DestinyMilestoneDefinition', numeric, deps.getDefinition) : null
    return { hash, milestone, definition }
  })

  const weekly = definitions.filter(({ milestone, definition }) => milestoneLooksWeekly(definition, milestone, now))
  const unknownHashes: number[] = []
  const seenHashes = new Set<number>()
  for (const { milestone } of weekly) {
    for (const activity of milestone.activities ?? []) {
      const hash = asNumber(activity.activityHash)
      if (hash == null || NAME_BY_HASH.has(hash) || seenHashes.has(hash)) continue
      seenHashes.add(hash)
      unknownHashes.push(hash)
    }
  }

  const activityNames = new Map<number, { name?: string; mode?: number }>()
  await mapPool(unknownHashes.slice(0, 40), 6, async (hash) => {
    const definition = await readDefinition('DestinyActivityDefinition', hash, deps.getDefinition)
    activityNames.set(hash, {
      name: definition?.displayProperties?.name,
      mode: definition?.directActivityModeType,
    })
  })

  const snapshots = weekly.map(({ hash, milestone, definition }) =>
    snapshotFromMilestone(hash, milestone, definition, activityNames)
  )
  const fromChallenges = selectRotatorChallenges(definitions, now)
  const fromLabels = selectFeaturedWeeklyActivities(snapshots, now)
  const selected = mergeSelections(fromChallenges, fromLabels)
  if (fromChallenges?.raids.length === 2) {
    console.info(`[weekly] live milestones named featured raids from weekly challenges (${fromChallenges.raids.join(', ')})`)
  }
  if ((selected?.raids.length ?? 0) < 2 && (selected?.dungeons.length ?? 0) < 2) {
    warnWeekly(
      'Bungie milestones did not name this week\'s featured pair',
      `raids=${selected?.raids.length ?? 0} dungeons=${selected?.dungeons.length ?? 0} milestones=${entries.length}`
    )
  }
  return selected
}

export interface WeeklyRotationRefreshDeps {
  loadBungie?: WeeklyMilestoneLoader
  loadWeb?: (now: Date) => Promise<FeaturedSelection | null>
  store?: WeeklyRotationStore
}

function pairOf(names: string[] | undefined): string[] | undefined {
  return names && names.length >= 2 ? names.slice(0, 2) : undefined
}

function mergeFeatured(
  bungie: FeaturedSelection | null,
  web: FeaturedSelection | null
): { selection: FeaturedSelection; source: LiveRotationSource } | null {
  const raids = pairOf(bungie?.raids) ?? pairOf(web?.raids) ?? []
  const dungeons = pairOf(bungie?.dungeons) ?? pairOf(web?.dungeons) ?? []
  const pantheon = bungie?.pantheon || web?.pantheon
  const nightfall = bungie?.nightfall || web?.nightfall
  if (raids.length < 2 && dungeons.length < 2 && !pantheon && !nightfall) return null
  const raidsFrom = pairOf(bungie?.raids) ? 'bungie' : pairOf(web?.raids) ? 'web' : null
  const dungeonsFrom = pairOf(bungie?.dungeons) ? 'bungie' : pairOf(web?.dungeons) ? 'web' : null
  let source: LiveRotationSource = bungie ? 'bungie' : 'web'
  if (raidsFrom && dungeonsFrom) source = raidsFrom === dungeonsFrom ? raidsFrom : 'mixed'
  else if (raidsFrom) source = raidsFrom
  else if (dungeonsFrom) source = dungeonsFrom
  const ends = [bungie?.endsAtMs, web?.endsAtMs].filter((value): value is number => value != null && Number.isFinite(value))
  return {
    source,
    selection: {
      raids,
      dungeons,
      pantheon,
      nightfall,
      endsAtMs: ends.length ? Math.min(...ends) : undefined,
    },
  }
}

/** Remember a parsed week until the next reset, and not a moment longer. */
export function applyLiveFeaturedSelection(
  now: Date,
  selection: FeaturedSelection | null,
  source: LiveRotationSource = 'bungie'
): LiveFeaturedWeek | null {
  if (!selection) return null
  const raids = selection.raids.length >= 2 ? selection.raids.slice(0, 2) : undefined
  const dungeons = selection.dungeons.length >= 2 ? selection.dungeons.slice(0, 2) : undefined
  if (!raids && !dungeons && !selection.pantheon && !selection.nightfall) return null

  const nextReset = getNextWeeklyReset(now).getTime()
  let expiresAtMs = nextReset
  if (selection.endsAtMs != null && Number.isFinite(selection.endsAtMs)) {
    expiresAtMs = Math.min(expiresAtMs, selection.endsAtMs)
  }
  if (expiresAtMs <= now.getTime()) return null

  const entry: LiveFeaturedWeek = {
    weekStart: weekStartFor(now),
    expiresAtMs,
    raids,
    dungeons,
    pantheon: selection.pantheon,
    nightfall: selection.nightfall,
    source,
  }
  setLiveFeaturedWeek(entry, now.getTime())
  return entry
}

function noteFailure(weekStart: string, now: Date): void {
  const nextReset = getNextWeeklyReset(now).getTime()
  failure = { weekStart, untilMs: Math.min(now.getTime() + 60_000, nextReset) }
}

export async function refreshLiveWeeklyRotation(
  now = new Date(),
  loadOrDeps: WeeklyMilestoneLoader | WeeklyRotationRefreshDeps = loadBungieFeaturedSelection
): Promise<void> {
  const deps: WeeklyRotationRefreshDeps =
    typeof loadOrDeps === 'function' ? { loadBungie: loadOrDeps } : loadOrDeps
  const defaultPath = loadOrDeps === loadBungieFeaturedSelection
  const loadBungie = deps.loadBungie ?? loadBungieFeaturedSelection
  const loadWeb = deps.loadWeb ?? (defaultPath ? fetchScrapedFeaturedWeek : undefined)
  const store: WeeklyRotationStore | undefined =
    deps.store ?? (defaultPath ? { read: readMongoWeeklyRotation, write: writeMongoWeeklyRotation } : undefined)

  const weekStart = weekStartFor(now)
  const memory = getLiveFeaturedWeek(weekStart, now.getTime())
  if (memory && memory.source !== 'web') return
  let cachedWeb: LiveFeaturedWeek | null = memory?.source === 'web' ? memory : null
  if (store) {
    const cached = await store.read(weekStart, now.getTime())
    if (cached && (pairOf(cached.raids) || pairOf(cached.dungeons) || cached.pantheon || cached.nightfall)) {
      setLiveFeaturedWeek(cached, now.getTime())
      if (cached.source !== 'web') return
      cachedWeb = cached
    }
  }
  if (failure && failure.weekStart === weekStart && now.getTime() < failure.untilMs) {
    warnWeekly('skipping live refresh after a recent miss', weekStart)
    return
  }
  if (inflight && inflightWeek === weekStart) {
    await inflight
    return
  }

  inflightWeek = weekStart
  inflight = (async () => {
    let bungie: FeaturedSelection | null = null
    let web: FeaturedSelection | null = null
    try {
      bungie = await loadBungie(now)
    } catch (error) {
      warnWeekly('Bungie milestone refresh failed', errorMessage(error))
    }
    const bungieComplete = Boolean(pairOf(bungie?.raids) && pairOf(bungie?.dungeons))
    if (!bungieComplete && cachedWeb) {
      web = {
        raids: cachedWeb.raids ?? [],
        dungeons: cachedWeb.dungeons ?? [],
        pantheon: cachedWeb.pantheon,
        nightfall: cachedWeb.nightfall,
        endsAtMs: cachedWeb.expiresAtMs,
      }
    } else if (!bungieComplete && loadWeb) {
      try {
        web = await loadWeb(now)
      } catch (error) {
        warnWeekly('reset-post scrape failed', errorMessage(error))
      }
      if (!web) warnWeekly('reset-post scrape did not name this week\'s featured pair')
    }
    const merged = mergeFeatured(bungie, web)
    if (!merged) {
      warnWeekly('live weekly rotation unavailable; using the backup calendar', weekStart)
      noteFailure(weekStart, now)
      return
    }
    const stored = applyLiveFeaturedSelection(now, merged.selection, merged.source)
    if (!stored) {
      warnWeekly('parsed weekly rotation expired before it could be cached', weekStart)
      noteFailure(weekStart, now)
      return
    }
    if (store) {
      await store.write(stored)
      console.info(`[weekly] cached ${stored.source ?? 'bungie'} rotation for ${weekStart}`)
    }
  })()

  try {
    await inflight
  } finally {
    if (inflightWeek === weekStart) {
      inflight = null
      inflightWeek = null
    }
  }
}

/** User-facing callers should not wait forever on a slow Bungie response. */
export async function refreshLiveWeeklyRotationBounded(now = new Date(), timeoutMs = 8000): Promise<void> {
  const weekStart = weekStartFor(now)
  let timedOut = false
  await Promise.race([
    refreshLiveWeeklyRotation(now),
    new Promise<void>((resolve) => {
      setTimeout(() => {
        timedOut = true
        resolve()
      }, timeoutMs)
    }),
  ])
  if (timedOut && !getLiveFeaturedWeek(weekStart, now.getTime())) {
    warnWeekly('live rotation refresh timed out; serving cached or backup calendar', `${timeoutMs}ms`)
  }
}

export function clearBungieWeeklyCacheForTests(): void {
  clearLiveFeaturedWeek()
  failure = null
  inflight = null
  inflightWeek = null
}
