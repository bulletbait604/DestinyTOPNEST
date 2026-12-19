/**
 * Mongo cache for finished Destiny post-game carnage reports.
 * Completed PGCRs do not change, so a trimmed copy can be reused on later syncs.
 */

import clientPromise from '@/lib/mongodb'
import { getMongoDbName } from '@/lib/database'
import { getPostGameCarnageReport } from '@/lib/destiny/bungieClient'
import { DESTINY_COLLECTIONS } from '@/lib/destiny/collections'

const KEEP_VALUE_KEYS = [
  'kills',
  'deaths',
  'assists',
  'score',
  'characterLevel',
  'completed',
  'timePlayedSeconds',
  'activityDurationSeconds',
  'fireteamId',
  'playerCount',
  'completionReason',
] as const

export type CachedPgcr = Record<string, unknown>

export interface PgcrCacheStore {
  get(instanceId: string): Promise<CachedPgcr | null>
  set(instanceId: string, payload: CachedPgcr): Promise<void>
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function trimValues(values: unknown): Record<string, unknown> | undefined {
  const source = asRecord(values)
  if (!source) return undefined
  const trimmed: Record<string, unknown> = {}
  for (const key of KEEP_VALUE_KEYS) {
    if (key in source) trimmed[key] = source[key]
  }
  return Object.keys(trimmed).length ? trimmed : undefined
}

function trimPlayer(player: unknown): Record<string, unknown> | undefined {
  const source = asRecord(player)
  if (!source) return undefined
  const info = asRecord(source.destinyUserInfo)
  return {
    destinyUserInfo: info
      ? {
          membershipId: info.membershipId,
          displayName: info.displayName,
          membershipType: info.membershipType,
          bungieGlobalDisplayName: info.bungieGlobalDisplayName,
          bungieGlobalDisplayNameCode: info.bungieGlobalDisplayNameCode,
        }
      : undefined,
    characterClass: source.characterClass,
    classHash: source.classHash,
    lightLevel: source.lightLevel,
  }
}

function trimWeapons(weapons: unknown): Array<{ referenceId: number }> | undefined {
  if (!Array.isArray(weapons)) return undefined
  const trimmed = weapons
    .map((weapon) => {
      const row = asRecord(weapon)
      const referenceId = Number(row?.referenceId)
      return Number.isFinite(referenceId) && referenceId > 0 ? { referenceId } : null
    })
    .filter((weapon): weapon is { referenceId: number } => Boolean(weapon))
  return trimmed.length ? trimmed : undefined
}

function trimEntry(entry: unknown): Record<string, unknown> | null {
  const source = asRecord(entry)
  if (!source) return null
  const extended = asRecord(source.extended)
  return {
    player: trimPlayer(source.player),
    characterClass: source.characterClass,
    values: trimValues(source.values),
    extended: extended
      ? {
          weapons: trimWeapons(extended.weapons),
          values: trimValues(extended.values),
        }
      : undefined,
  }
}

/** Keep only the PGCR fields used for scoring, verification, and build snapshots. */
export function trimPgcrForCache(payload: unknown): CachedPgcr | null {
  const source = asRecord(payload)
  if (!source) return null
  const details = asRecord(source.activityDetails)
  const entries = Array.isArray(source.entries)
    ? source.entries.map(trimEntry).filter((entry): entry is Record<string, unknown> => Boolean(entry))
    : []
  return {
    period: source.period,
    activityDurationInSeconds: source.activityDurationInSeconds,
    activityWasStartedFromBeginning: source.activityWasStartedFromBeginning,
    activityDetails: details
      ? {
          instanceId: details.instanceId,
          mode: details.mode,
          modes: details.modes,
          referenceId: details.referenceId,
          directorActivityHash: details.directorActivityHash,
          completionReason: details.completionReason,
        }
      : undefined,
    entries,
  }
}

/** Finished reports have a period, activity details, and at least one player entry. */
export function isFinishedPgcr(payload: unknown): boolean {
  const source = asRecord(payload)
  if (!source) return false
  const details = asRecord(source.activityDetails)
  return Boolean(source.period && details && Array.isArray(source.entries) && source.entries.length > 0)
}

export function memoryPgcrCacheStore(): PgcrCacheStore {
  const rows = new Map<string, CachedPgcr>()
  return {
    async get(instanceId) {
      return rows.get(instanceId) ?? null
    },
    async set(instanceId, payload) {
      rows.set(instanceId, payload)
    },
  }
}

let indexReady: Promise<void> | null = null
let storeOverride: PgcrCacheStore | null = null

export function setPgcrCacheStoreForTests(store: PgcrCacheStore | null): void {
  storeOverride = store
}

async function mongoCollection() {
  const client = await clientPromise
  return client.db(getMongoDbName()).collection(DESTINY_COLLECTIONS.pgcrCache)
}

function ensureIndex(): Promise<void> {
  if (!indexReady) {
    indexReady = mongoCollection()
      .then((col) => col.createIndex({ cachedAt: -1 }))
      .then(() => undefined)
      .catch(() => undefined)
  }
  return indexReady
}

const mongoPgcrCacheStore: PgcrCacheStore = {
  async get(instanceId) {
    if (!process.env.MONGODB_URI?.trim()) return null
    try {
      await ensureIndex()
      const row = await (await mongoCollection()).findOne({ _id: instanceId })
      const payload = row?.payload
      return payload && typeof payload === 'object' ? (payload as CachedPgcr) : null
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error'
      console.warn('[pgcr-cache] read failed:', message)
      return null
    }
  },
  async set(instanceId, payload) {
    if (!process.env.MONGODB_URI?.trim()) return
    try {
      await ensureIndex()
      await (await mongoCollection()).updateOne(
        { _id: instanceId },
        { $set: { payload, cachedAt: new Date() } },
        { upsert: true }
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error'
      console.warn('[pgcr-cache] write failed:', message)
    }
  },
}

function activeStore(): PgcrCacheStore {
  return storeOverride ?? mongoPgcrCacheStore
}

export async function readCachedPgcr(instanceId: string): Promise<CachedPgcr | null> {
  if (!instanceId) return null
  return activeStore().get(instanceId)
}

export async function writeCachedPgcr(instanceId: string, payload: unknown): Promise<void> {
  if (!instanceId || !isFinishedPgcr(payload)) return
  const trimmed = trimPgcrForCache(payload)
  if (!trimmed) return
  await activeStore().set(instanceId, trimmed)
}

/** Node-only PGCR fetch: reuse a finished cached report before calling Bungie. */
export async function getCachedPostGameCarnageReport(activityId: string, accessToken?: string) {
  const cached = await readCachedPgcr(activityId)
  if (cached) return cached
  const pgcr = await getPostGameCarnageReport(activityId, accessToken)
  if (isFinishedPgcr(pgcr)) {
    const trimmed = trimPgcrForCache(pgcr)
    if (trimmed) {
      await writeCachedPgcr(activityId, trimmed)
      return trimmed
    }
  }
  return pgcr
}
