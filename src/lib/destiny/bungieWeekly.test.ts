import { afterEach, describe, expect, it } from 'vitest'
import { ACTIVITY_CATALOG } from '@/lib/destiny/activityCatalog'
import {
  clearBungieWeeklyCacheForTests,
  loadBungieFeaturedSelection,
  refreshLiveWeeklyRotation,
} from '@/lib/destiny/bungieWeekly'
import { getWeeklyResetState } from '@/lib/destiny/weeklyRotation'

const OCT_11 = new Date('2026-10-11T18:00:00.000Z')
const RESET_END = '2026-10-13T17:00:00.000Z'

const VOG = ACTIVITY_CATALOG['vault of glass']!.hash
const SALVATION = ACTIVITY_CATALOG["salvation's edge"]!.hash
const WARLORD = ACTIVITY_CATALOG["warlord's ruin"]!.hash
const PIT = ACTIVITY_CATALOG['pit of heresy']!.hash

afterEach(() => {
  clearBungieWeeklyCacheForTests()
})

describe('live Bungie milestone load', () => {
  it('resolves the featured pair from catalog hashes without definition lookups', async () => {
    let definitionCalls = 0
    const selected = await loadBungieFeaturedSelection(OCT_11, {
      getMilestones: async () => ({
        raidChallenge: {
          milestoneHash: 11,
          endDate: RESET_END,
          activities: [{ activityHash: ACTIVITY_CATALOG['garden of salvation']!.hash }],
        },
        featuredRaid: {
          milestoneHash: 12,
          endDate: RESET_END,
          activities: [{ activityHash: String(VOG) }, { activityHash: SALVATION }],
        },
        featuredDungeon: {
          milestoneHash: 13,
          endDate: RESET_END,
          activities: [{ activityHash: WARLORD }, { activityHash: PIT }],
        },
      }),
      getDefinition: async () => {
        definitionCalls += 1
        return null
      },
    })

    expect(definitionCalls).toBe(0)
    expect(selected?.raids).toEqual(['Vault of Glass', "Salvation's Edge"])
    expect(selected?.dungeons).toEqual(["Warlord's Ruin", 'Pit of Heresy'])
  })

  it('falls back to milestone definitions when hashes are not in the catalog', async () => {
    const selected = await loadBungieFeaturedSelection(OCT_11, {
      getMilestones: async () => ({
        featuredRaid: {
          milestoneHash: 21,
          endDate: RESET_END,
          activities: [{ activityHash: 9001 }, { activityHash: 9002 }],
        },
        featuredDungeon: {
          milestoneHash: 22,
          endDate: RESET_END,
          activities: [{ activityHash: 9003 }, { activityHash: 9004 }],
        },
      }),
      getDefinition: async (entityType, hash) => {
        if (entityType === 'DestinyMilestoneDefinition' && hash === 21) {
          return { displayProperties: { name: 'Featured Raid' } }
        }
        if (entityType === 'DestinyMilestoneDefinition' && hash === 22) {
          return { displayProperties: { name: 'Featured Dungeon' } }
        }
        const names: Record<number, { name: string; mode: number }> = {
          9001: { name: 'Vault of Glass', mode: 4 },
          9002: { name: "Salvation's Edge", mode: 4 },
          9003: { name: "Warlord's Ruin", mode: 82 },
          9004: { name: 'Pit of Heresy', mode: 82 },
        }
        const match = names[hash]
        return match ? { displayProperties: { name: match.name }, directActivityModeType: match.mode } : null
      },
    })

    expect(selected?.raids).toEqual(['Vault of Glass', "Salvation's Edge"])
    expect(selected?.dungeons).toEqual(["Warlord's Ruin", 'Pit of Heresy'])
  })

  it('reads featured rotator raids from weekly challenge milestones on the live Dec 15 payload', async () => {
    const selected = await loadBungieFeaturedSelection(new Date('2026-12-17T18:00:00.000Z'), {
      getMilestones: async () => ({
        '2136320298': {
          milestoneHash: 2136320298,
          activities: [
            { activityHash: 1441982566, challengeObjectiveHashes: [1863972407] },
            { activityHash: 3889634515, challengeObjectiveHashes: [1863972407] },
          ],
          startDate: '2026-12-15T17:00:00Z',
          endDate: '2026-12-22T17:00:00Z',
          order: 8002,
        },
        '3181387331': {
          milestoneHash: 3181387331,
          activities: [{ activityHash: 2122313384, challengeObjectiveHashes: [897950155] }],
          startDate: '2026-12-15T17:00:00Z',
          endDate: '2026-12-22T17:00:00Z',
          order: 9200,
        },
        '4196566271': {
          milestoneHash: 4196566271,
          activities: [{ activityHash: 1541433876, challengeObjectiveHashes: [] }],
          startDate: '2026-12-15T17:00:00Z',
          endDate: '2026-12-22T17:00:00Z',
          order: 7995,
        },
        '3022338715': {
          milestoneHash: 3022338715,
          activities: [{ activityHash: 1044919065, challengeObjectiveHashes: [2620817143] }],
          startDate: '2026-12-15T17:00:00Z',
          endDate: '2026-12-22T17:00:00Z',
          order: 7777,
        },
      }),
      getDefinition: async (entityType, hash) => {
        if (entityType !== 'DestinyMilestoneDefinition') return null
        const names: Record<number, string> = {
          2136320298: 'Vow of the Disciple',
          3181387331: 'Last Wish',
          4196566271: "Salvation's Edge",
          3022338715: 'The Desert Perpetual',
        }
        return names[hash] ? { displayProperties: { name: names[hash] } } : null
      },
    })

    expect(selected?.raids).toEqual(['Vow of the Disciple', 'Last Wish'])
    expect(selected?.dungeons ?? []).toEqual([])
  })

  it('fills featured dungeons from the reset post when Bungie only names the raids', async () => {
    const now = new Date('2026-12-17T18:00:00.000Z')
    await refreshLiveWeeklyRotation(now, {
      loadBungie: async () => ({
        raids: ['Vow of the Disciple', 'Last Wish'],
        dungeons: [],
        endsAtMs: new Date('2026-12-22T17:00:00.000Z').getTime(),
      }),
      loadWeb: async () => ({
        raids: ['Vow of the Disciple', 'Last Wish'],
        dungeons: ["Warlord's Ruin", 'Pit of Heresy'],
        nightfall: 'The Sunless Cell',
      }),
      store: {
        read: async () => null,
        write: async () => undefined,
      },
    })
    const state = getWeeklyResetState(now)
    expect(state.rotationSource).toBe('mixed')
    expect(state.featuredRaids.map((raid) => raid.name)).toEqual(['Vow of the Disciple', 'Last Wish'])
    expect(state.featuredDungeons.map((dungeon) => dungeon.name)).toEqual(["Warlord's Ruin", 'Pit of Heresy'])
  })

  it('refreshes the live cache from milestones and keeps the backup calendar when both sources miss', async () => {
    await refreshLiveWeeklyRotation(OCT_11, {
      loadBungie: async () =>
        loadBungieFeaturedSelection(OCT_11, {
          getMilestones: async () => ({
            featuredRaid: {
              milestoneHash: 12,
              endDate: RESET_END,
              activities: [{ activityHash: VOG }, { activityHash: SALVATION }],
            },
            featuredDungeon: {
              milestoneHash: 13,
              endDate: RESET_END,
              activities: [{ activityHash: WARLORD }, { activityHash: PIT }],
            },
          }),
        }),
      loadWeb: async () => {
        throw new Error('scrape should not run')
      },
      store: {
        read: async () => null,
        write: async () => undefined,
      },
    })
    expect(getWeeklyResetState(OCT_11).rotationSource).toBe('bungie')
    expect(getWeeklyResetState(OCT_11).featuredRaids.map((raid) => raid.name)).toEqual([
      'Vault of Glass',
      "Salvation's Edge",
    ])

    clearBungieWeeklyCacheForTests()
    await refreshLiveWeeklyRotation(OCT_11, {
      loadBungie: async () => null,
      loadWeb: async () => null,
      store: {
        read: async () => null,
        write: async () => {
          throw new Error('should not write a backup calendar')
        },
      },
    })
    expect(getWeeklyResetState(OCT_11).rotationSource).toBe('schedule')
  })
})
