import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BungieApiError,
  getDestinyEntityDefinition,
  isTransientBungieFailure,
} from '@/lib/destiny/bungieClient'
import {
  getCachedPostGameCarnageReport,
  memoryPgcrCacheStore,
  setPgcrCacheStoreForTests,
  trimPgcrForCache,
} from '@/lib/destiny/pgcrCache'

const originalFetch = globalThis.fetch
const originalDestinyApi = process.env.DESTINY_API
const originalBungieApi = process.env.BUNGIE_API_KEY

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalDestinyApi === undefined) delete process.env.DESTINY_API
  else process.env.DESTINY_API = originalDestinyApi
  if (originalBungieApi === undefined) delete process.env.BUNGIE_API_KEY
  else process.env.BUNGIE_API_KEY = originalBungieApi
  setPgcrCacheStoreForTests(null)
  vi.useRealTimers()
})

function bungieOk(response: unknown) {
  return new Response(
    JSON.stringify({ ErrorCode: 1, ErrorStatus: 'Success', Message: 'Ok', MessageData: {}, Response: response }),
    { status: 200 }
  )
}

describe('bungie client timeouts and retries', () => {
  it('aborts a stalled Bungie request instead of waiting out the serverless limit', async () => {
    process.env.DESTINY_API = 'test-key'
    vi.useFakeTimers()
    globalThis.fetch = vi.fn((_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        })
      })
    }) as typeof fetch

    const pending = getDestinyEntityDefinition('DestinyActivityDefinition', 1)
    const assertion = expect(pending).rejects.toMatchObject({ statusCode: 504 })
    await vi.advanceTimersByTimeAsync(8_000)
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(8_000)
    await assertion
    expect(globalThis.fetch).toHaveBeenCalledTimes(2)
  })

  it('retries one HTTP 502 and then returns the successful payload', async () => {
    process.env.DESTINY_API = 'test-key'
    let calls = 0
    globalThis.fetch = vi.fn(async () => {
      calls += 1
      if (calls === 1) return new Response('bad gateway', { status: 502 })
      return bungieOk({ name: 'Vault of Glass' })
    }) as typeof fetch

    await expect(getDestinyEntityDefinition('DestinyActivityDefinition', 1)).resolves.toEqual({ name: 'Vault of Glass' })
    expect(calls).toBe(2)
  })

  it('retries a connection reset once', async () => {
    process.env.DESTINY_API = 'test-key'
    let calls = 0
    globalThis.fetch = vi.fn(async () => {
      calls += 1
      if (calls === 1) {
        const error = new TypeError('fetch failed')
        ;(error as TypeError & { cause?: { code: string } }).cause = { code: 'ECONNRESET' }
        throw error
      }
      return bungieOk({ ok: true })
    }) as typeof fetch

    await expect(getDestinyEntityDefinition('DestinyActivityDefinition', 1)).resolves.toEqual({ ok: true })
    expect(calls).toBe(2)
  })

  it('does not retry a non-transient 4xx response', async () => {
    process.env.DESTINY_API = 'test-key'
    let calls = 0
    globalThis.fetch = vi.fn(async () => {
      calls += 1
      return new Response('missing', { status: 404 })
    }) as typeof fetch

    await expect(getDestinyEntityDefinition('DestinyActivityDefinition', 1)).rejects.toBeInstanceOf(BungieApiError)
    expect(calls).toBe(1)
  })

  it('treats connection resets as transient and 404s as permanent', () => {
    const reset = new TypeError('fetch failed')
    ;(reset as TypeError & { cause?: { code: string } }).cause = { code: 'ECONNRESET' }
    expect(isTransientBungieFailure(reset)).toBe(true)
    expect(isTransientBungieFailure(new BungieApiError('Bungie HTTP 404', 404))).toBe(false)
    expect(isTransientBungieFailure(new BungieApiError('Bungie HTTP 409', 409))).toBe(false)
    expect(isTransientBungieFailure(new BungieApiError('Bungie HTTP 502', 502))).toBe(true)
  })
})

describe('finished PGCR cache', () => {
  it('reuses a cached finished report instead of calling Bungie again', async () => {
    process.env.DESTINY_API = 'test-key'
    const store = memoryPgcrCacheStore()
    setPgcrCacheStoreForTests(store)
    const payload = {
      period: '2026-10-02T00:00:00.000Z',
      activityWasStartedFromBeginning: true,
      activityDetails: { instanceId: '555', mode: 4, referenceId: 1, completionReason: 0 },
      entries: [
        {
          player: { destinyUserInfo: { membershipId: '999', displayName: 'Ada' }, characterClass: 'Hunter', lightLevel: 2010 },
          values: { kills: { basic: { value: 40 } }, deaths: { basic: { value: 2 } }, unusedStat: { basic: { value: 9 } } },
          extended: { weapons: [{ referenceId: 123, extra: true }], values: { completed: { basic: { value: 1 } } } },
        },
      ],
      unusedRoot: { huge: true },
    }
    let calls = 0
    globalThis.fetch = vi.fn(async () => {
      calls += 1
      return bungieOk(payload)
    }) as typeof fetch

    const first = (await getCachedPostGameCarnageReport('555')) as { unusedRoot?: unknown; entries?: Array<{ values?: Record<string, unknown> }> }
    const second = await getCachedPostGameCarnageReport('555')
    expect(calls).toBe(1)
    expect(first.unusedRoot).toBeUndefined()
    expect(first.entries?.[0]?.values?.unusedStat).toBeUndefined()
    expect(second).toEqual(first)
    expect(trimPgcrForCache(payload)?.activityDetails).toMatchObject({ instanceId: '555' })
  })
})
