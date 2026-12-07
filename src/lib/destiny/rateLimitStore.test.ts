import { describe, expect, it } from 'vitest'
import {
  applySlidingWindow,
  collectionRateStampStore,
  memoryRateStampStore,
  takeStoredRateLimit,
  type RateLimitCollection,
  type RateLimitDoc,
} from '@/lib/destiny/rateLimitStore'

function fakeCollection(): RateLimitCollection & { docs: Map<string, RateLimitDoc> } {
  const docs = new Map<string, RateLimitDoc>()
  return {
    docs,
    async findOne(filter) {
      return docs.get(filter._id) ?? null
    },
    async insertOne(doc) {
      if (docs.has(doc._id)) throw new Error('duplicate')
      docs.set(doc._id, doc)
    },
    async updateOne(filter, update) {
      const current = docs.get(filter._id)
      if (!current || current.version !== filter.version) return { matchedCount: 0 }
      docs.set(filter._id, { _id: filter._id, stamps: update.$set.stamps, version: update.$set.version })
      return { matchedCount: 1 }
    },
  }
}

describe('shared rate limit', () => {
  it('closes the window after the limit inside ten minutes', () => {
    const first = applySlidingWindow([], 1_000, 2, 10 * 60 * 1000)
    expect(first.allow).toBe(true)
    const second = applySlidingWindow(first.next, 2_000, 2, 10 * 60 * 1000)
    expect(second.allow).toBe(true)
    const third = applySlidingWindow(second.next, 3_000, 2, 10 * 60 * 1000)
    expect(third.allow).toBe(false)
    expect(third.retryAfterSec).toBeGreaterThan(0)
    const later = applySlidingWindow(second.next, 1_000 + 10 * 60 * 1000, 2, 10 * 60 * 1000)
    expect(later.allow).toBe(true)
  })

  it('shares one window across callers of the same store', async () => {
    const store = memoryRateStampStore()
    const input = { key: 'quick-rate:voter', limit: 2, windowMs: 10 * 60 * 1000 }
    expect((await takeStoredRateLimit(store, { ...input, now: 1_000 })).ok).toBe(true)
    expect((await takeStoredRateLimit(store, { ...input, now: 1_100 })).ok).toBe(true)
    const blocked = await takeStoredRateLimit(store, { ...input, now: 1_200 })
    expect(blocked.ok).toBe(false)
    expect((await takeStoredRateLimit(store, { ...input, key: 'quick-rate:other', now: 1_200 })).ok).toBe(true)
  })

  it('keeps the cap when two instances use the same database collection', async () => {
    const collection = fakeCollection()
    const instanceA = collectionRateStampStore(collection)
    const instanceB = collectionRateStampStore(collection)
    const input = { key: 'quick-rate:voter', limit: 1, windowMs: 10 * 60 * 1000 }
    expect((await takeStoredRateLimit(instanceA, { ...input, now: 5_000 })).ok).toBe(true)
    expect((await takeStoredRateLimit(instanceB, { ...input, now: 6_000 })).ok).toBe(false)
  })
})
