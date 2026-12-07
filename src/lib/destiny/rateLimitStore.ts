/**
 * Shared sliding-window rate limit.
 * Production stores the window in Mongo so a new serverless instance cannot
 * reset the cap. If the database is down, this instance still applies the
 * same window in memory.
 */

export type RateDecision = { ok: true } | { ok: false; retryAfterSec: number }

export function applySlidingWindow(
  stamps: number[],
  now: number,
  limit: number,
  windowMs: number
): { allow: boolean; retryAfterSec: number; next: number[] } {
  const recent = stamps.filter((stamp) => now - stamp < windowMs).sort((a, b) => a - b)
  if (recent.length >= limit) {
    const oldest = recent[0] ?? now
    return {
      allow: false,
      retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
      next: recent,
    }
  }
  return { allow: true, retryAfterSec: 0, next: [...recent, now] }
}

export interface RateStampSnapshot {
  stamps: number[]
  version: number
}

export interface RateStampStore {
  read(key: string): Promise<RateStampSnapshot>
  compareAndWrite(key: string, version: number, stamps: number[]): Promise<boolean>
}

export function memoryRateStampStore(): RateStampStore {
  const rows = new Map<string, RateStampSnapshot>()
  return {
    async read(key) {
      const row = rows.get(key) ?? { stamps: [], version: 0 }
      return { stamps: row.stamps.slice(), version: row.version }
    },
    async compareAndWrite(key, version, stamps) {
      const row = rows.get(key) ?? { stamps: [], version: 0 }
      if (row.version !== version) return false
      rows.set(key, { stamps: stamps.slice(), version: version + 1 })
      return true
    },
  }
}

export async function takeStoredRateLimit(
  store: RateStampStore,
  input: { key: string; now: number; limit: number; windowMs: number }
): Promise<RateDecision> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await store.read(input.key)
    const decision = applySlidingWindow(current.stamps, input.now, input.limit, input.windowMs)
    const wrote = await store.compareAndWrite(input.key, current.version, decision.next)
    if (!wrote) continue
    return decision.allow ? { ok: true } : { ok: false, retryAfterSec: decision.retryAfterSec }
  }
  return { ok: false, retryAfterSec: 1 }
}

export type RateLimitDoc = { _id: string; stamps?: unknown; version?: unknown }

export interface RateLimitCollection {
  findOne(filter: { _id: string }): Promise<RateLimitDoc | null>
  insertOne(doc: { _id: string; stamps: number[]; version: number; updatedAt: Date }): Promise<unknown>
  updateOne(
    filter: { _id: string; version: number },
    update: { $set: { stamps: number[]; version: number; updatedAt: Date } }
  ): Promise<{ matchedCount: number }>
}

export function collectionRateStampStore(collection: RateLimitCollection): RateStampStore {
  return {
    async read(key) {
      const doc = await collection.findOne({ _id: key })
      const stamps = Array.isArray(doc?.stamps) ? doc.stamps.filter((stamp): stamp is number => typeof stamp === 'number') : []
      const version = typeof doc?.version === 'number' ? doc.version : 0
      return { stamps, version }
    },
    async compareAndWrite(key, version, stamps) {
      const updatedAt = new Date()
      if (version === 0) {
        try {
          await collection.insertOne({ _id: key, stamps, version: 1, updatedAt })
          return true
        } catch {
          return false
        }
      }
      const result = await collection.updateOne(
        { _id: key, version },
        { $set: { stamps, version: version + 1, updatedAt } }
      )
      return result.matchedCount === 1
    },
  }
}

const memoryFallback = memoryRateStampStore()
let mongoStore: RateStampStore | null = null

async function sharedStore(): Promise<RateStampStore> {
  if (!process.env.MONGODB_URI?.trim()) return memoryFallback
  if (!mongoStore) {
    const [{ default: clientPromise }, { getMongoDbName }, { DESTINY_COLLECTIONS }] = await Promise.all([
      import('@/lib/mongodb'),
      import('@/lib/database'),
      import('@/lib/destiny/collections'),
    ])
    const client = await clientPromise
    const collection = client.db(getMongoDbName()).collection(DESTINY_COLLECTIONS.rateLimits)
    mongoStore = collectionRateStampStore(collection as unknown as RateLimitCollection)
  }
  return mongoStore
}

export async function takeDurableRateLimit(input: {
  namespace: string
  userId: string
  limit: number
  windowMs: number
  now?: number
}): Promise<RateDecision> {
  const userId = input.userId.trim().toLowerCase()
  const now = input.now ?? Date.now()
  if (!userId) return { ok: false, retryAfterSec: Math.ceil(input.windowMs / 1000) }
  const key = `${input.namespace}:${userId}`
  try {
    const store = await sharedStore()
    return await takeStoredRateLimit(store, { key, now, limit: input.limit, windowMs: input.windowMs })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error'
    console.warn('[rate-limit] shared store failed, using this instance', message)
    return takeStoredRateLimit(memoryFallback, { key, now, limit: input.limit, windowMs: input.windowMs })
  }
}

export function resetDurableRateLimitForTests(): void {
  mongoStore = null
}
