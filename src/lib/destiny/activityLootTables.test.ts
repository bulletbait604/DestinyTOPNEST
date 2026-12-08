import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { ACTIVITY_CATALOG } from '@/lib/destiny/activityCatalog'
import { GET } from '@/app/api/destiny/loot/route'
import { lootItemTypeLabel } from '@/lib/destiny/activityLootTypes'
import { getActivityLootTable, listActivityLootKeys, lootActivityKey } from '@/lib/destiny/activityLootTables'

describe('activity loot mapping', () => {
  it('reads Vault of Glass weapons and armor from the collection badge', () => {
    const table = getActivityLootTable('Vault of Glass')
    expect(table?.source).toBe('presentation-badge')
    expect(table?.encounterGrouping).toBe('unavailable')
    const fatebringer = table?.items.find((item) => item.name === 'Fatebringer')
    expect(fatebringer).toMatchObject({
      hash: 2171478765,
      kind: 'weapon',
      slot: 'Kinetic',
      tier: 'Legendary',
      typeName: 'Hand Cannon',
    })
    expect(fatebringer?.iconUrl.startsWith('https://www.bungie.net/')).toBe(true)
    expect(lootItemTypeLabel(fatebringer!)).toBe('Legendary · Kinetic Hand Cannon')
    expect(table?.items.some((item) => item.name === 'Vex Mythoclast' && item.tier === 'Exotic')).toBe(true)
    const helmet = table?.items.find((item) => item.kind === 'armor' && item.slot === 'Helmet')
    expect(helmet?.className).toBeTruthy()
    expect(lootItemTypeLabel(helmet!)).toContain('Helmet')
  })

  it('folds raid exotics into the badge and accepts master activity names', () => {
    expect(lootActivityKey("King's Fall: Expert")).toBe("king's fall")
    const table = getActivityLootTable("King's Fall: Expert")
    expect(table?.items.some((item) => item.name === 'Touch of Malice' && item.tier === 'Exotic')).toBe(true)
    expect(getActivityLootTable('Root of Nightmares')?.items.some((item) => item.name === 'Conditional Finality')).toBe(true)
    expect(getActivityLootTable("Vesper's Host")?.items.some((item) => item.name === 'Ice Breaker')).toBe(true)
  })

  it('returns no table when Bungie data has no match', () => {
    expect(getActivityLootTable('Not a real activity')).toBeNull()
  })

  it('keeps every mapped item a unique weapon or armor piece with a Bungie icon', () => {
    expect(listActivityLootKeys().length).toBeGreaterThan(20)
    for (const key of listActivityLootKeys()) {
      const table = getActivityLootTable(key)
      expect(table, key).toBeTruthy()
      const hashes = table!.items.map((item) => item.hash)
      expect(new Set(hashes).size, key).toBe(hashes.length)
      expect(table!.items.length, key).toBeGreaterThan(0)
      for (const item of table!.items) {
        expect(item.iconPath.startsWith('/'), item.name).toBe(true)
        expect(item.iconUrl).toBe(`https://www.bungie.net${item.iconPath}`)
        expect(['weapon', 'armor']).toContain(item.kind)
        expect(['Exotic', 'Legendary']).toContain(item.tier)
        expect(item.typeName.length).toBeGreaterThan(0)
        expect(item.slot.length).toBeGreaterThan(0)
      }
    }
  })

  it('covers rotator raids and dungeons, and records thin Bungie pools', () => {
    for (const name of Object.keys(ACTIVITY_CATALOG)) {
      expect(getActivityLootTable(name), name).not.toBeNull()
    }
    expect(getActivityLootTable('Pinnacle Ops')?.items.every((item) => item.kind === 'weapon')).toBe(true)
    const throne = getActivityLootTable('Shattered Throne')
    expect(throne?.items.every((item) => item.kind === 'armor')).toBe(true)
    expect(throne?.notes.join(' ')).toMatch(/armor only/i)
    const pit = getActivityLootTable('Pit of Heresy')
    expect(pit?.items.filter((item) => item.kind === 'weapon').map((item) => item.name)).toEqual(['Premonition'])
    expect(pit?.notes.join(' ')).toMatch(/still tags/i)
  })

  it('uses the strike-specific Nightfall weapon instead of the whole Nightfall pool', () => {
    const table = getActivityLootTable('Grandmaster Nightfall: Warden of Nothing')
    expect(table?.key).toBe('warden of nothing')
    expect(table?.items).toHaveLength(1)
    expect(table?.items[0]?.kind).toBe('weapon')
    expect(table?.notes.join(' ')).toMatch(/rotating weapon/i)
  })

  it('serves one activity from the cached catalog', async () => {
    const response = await GET(new NextRequest('http://localhost/api/destiny/loot?activity=Vault%20of%20Glass'))
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toContain('max-age=86400')
    const body = (await response.json()) as { found: boolean; items: { name: string }[] }
    expect(body.found).toBe(true)
    expect(body.items.some((item) => item.name === 'Fatebringer')).toBe(true)

    const missing = await GET(new NextRequest('http://localhost/api/destiny/loot?activity=Not%20Real'))
    expect(missing.status).toBe(404)
    const empty = await GET(new NextRequest('http://localhost/api/destiny/loot'))
    expect(empty.status).toBe(400)
  })
})
