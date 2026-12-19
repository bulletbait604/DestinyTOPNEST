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
