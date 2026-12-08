import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { ACTIVITY_CATALOG } from '@/lib/destiny/activityCatalog'
import { GET } from '@/app/api/destiny/loot/route'
import { lootItemTypeLabel } from '@/lib/destiny/activityLootTypes'
import { lootSpecErrors } from '@/lib/destiny/encounterLoot'
import { getActivityLootTable, listActivityLootKeys, lootActivityKey, lootRemovedFromRotation } from '@/lib/destiny/activityLootTables'

describe('activity loot mapping', () => {
  it('resolves every curated encounter name to a manifest item', () => {
    for (const key of listActivityLootKeys()) getActivityLootTable(key)
    expect(lootSpecErrors).toEqual([])
  })

  it('groups Vault of Glass by encounter and keeps the current armor', () => {
    const table = getActivityLootTable('Vault of Glass')
    expect(table?.encounterGrouping).toBe('curated')
    const fatebringer = table?.items.filter((item) => item.hash === 2171478765)
    expect(fatebringer?.map((item) => item.encounter).sort()).toEqual(['Gatekeeper', 'Templar'])
    expect(lootItemTypeLabel(fatebringer![0]!)).toBe('Legendary · Kinetic Hand Cannon')
    expect(fatebringer?.[0]?.iconUrl.startsWith('https://www.bungie.net/')).toBe(true)
    const vex = table?.items.find((item) => item.name === 'Vex Mythoclast')
    expect(vex).toMatchObject({ encounter: 'Atheon', tier: 'Exotic' })
    expect(vex?.obtain).toMatch(/Rare drop from Atheon/)
    const zealot = table?.items.find((item) => item.hash === 656307180)
    expect(zealot?.name).toBe('Prime Zealot Mask')
    expect(zealot?.encounter).toBeTruthy()
    const cloak = table?.items.find((item) => item.name === 'Shattered Vault Cloak')
    expect(lootItemTypeLabel(cloak!)).toBe('Legendary · Hunter Cloak')
    expect(table?.items.every((item) => item.encounter.length > 0)).toBe(true)
  })

  it('keeps only currently listed Prophecy gear', () => {
    const table = getActivityLootTable('Prophecy')
    const names = new Set(table?.items.map((item) => item.name))
    const nameList = Array.from(names)
    expect(names.has('Judgment')).toBe(true)
    expect(names.has('Prosecutor')).toBe(true)
    expect(nameList.some((name) => name.includes('CODA') || name.startsWith('Flowing') || name.startsWith('Crushing') || name.startsWith('Channeling'))).toBe(true)
    expect(nameList.some((name) => name.startsWith('Moonfang'))).toBe(false)
    expect(names.has('The Last Breath')).toBe(false)
    expect(names.has('A Swift Verdict')).toBe(false)
    expect(names.has('The Long Walk')).toBe(false)
    const removed = lootRemovedFromRotation().filter((row) => row.activity === 'prophecy')
    expect(removed.some((row) => row.name.startsWith('Moonfang'))).toBe(true)
  })

  it('does not present quest exotics as encounter drops', () => {
    const shown = listActivityLootKeys().flatMap((key) => getActivityLootTable(key)?.items ?? [])
    const names = new Set(shown.map((item) => item.name))
    expect(names.has('Wish-Ender')).toBe(false)
    expect(names.has('Gjallarhorn')).toBe(false)
    expect(names.has('Divinity')).toBe(false)
    expect(names.has('Xenophage')).toBe(false)
    expect(names.has('Necrochasm')).toBe(false)
    expect(getActivityLootTable("Crota's End")?.notes.join(' ')).toMatch(/Necrochasm/)
  })

  it('uses the current Pit and Shattered Throne pools', () => {
    const pit = getActivityLootTable('Pit of Heresy')
    expect(pit?.items.some((item) => item.name === 'Adamantite' && item.encounter === 'Every encounter')).toBe(true)
    expect(pit?.items.some((item) => item.name === 'Premonition')).toBe(false)
    const throne = getActivityLootTable('Shattered Throne')
    expect(throne?.items.some((item) => item.name === 'Vulpecula')).toBe(true)
    expect(throne?.items.some((item) => item.name === 'Wish-Ender')).toBe(false)
    expect(throne?.items.some((item) => item.kind === 'armor' && item.name.includes("Techeun's Regalia"))).toBe(true)
  })

  it('returns no table when Bungie data has no match', () => {
    expect(getActivityLootTable('Not a real activity')).toBeNull()
  })

  it('gives every displayed item an encounter and a Bungie icon', () => {
    for (const key of listActivityLootKeys()) {
      const table = getActivityLootTable(key)
      expect(table, key).toBeTruthy()
      const seen = new Set<string>()
      for (const item of table!.items) {
        expect(item.encounter.length, item.name).toBeGreaterThan(0)
        expect(item.iconUrl).toBe(`https://www.bungie.net${item.iconPath}`)
        expect(['weapon', 'armor']).toContain(item.kind)
        const id = `${item.encounter}:${item.hash}`
        expect(seen.has(id), id).toBe(false)
        seen.add(id)
      }
    }
  })

  it('covers rotator raids and dungeons', () => {
    for (const name of Object.keys(ACTIVITY_CATALOG)) {
      if (name === 'crown of sorrow' || name === 'pantheon') {
        expect(getActivityLootTable(name)?.items).toEqual([])
        expect(getActivityLootTable(name)?.encounterGrouping).toBe('unverified')
        continue
      }
      expect(getActivityLootTable(name)?.items.length, name).toBeGreaterThan(0)
    }
    expect(lootActivityKey("King's Fall: Expert")).toBe("king's fall")
    expect(getActivityLootTable("King's Fall: Expert")?.items.some((item) => item.name === 'Touch of Malice' && item.encounter === 'Oryx')).toBe(true)
    expect(getActivityLootTable('Warden of Nothing')?.items[0]?.encounter).toBe('Nightfall completion')
  })

  it('serves one activity from the cached catalog', async () => {
    const response = await GET(new NextRequest('http://localhost/api/destiny/loot?activity=Vault%20of%20Glass'))
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toContain('max-age=86400')
    const body = (await response.json()) as { found: boolean; items: { name: string; encounter: string }[] }
    expect(body.found).toBe(true)
    expect(body.items.some((item) => item.name === 'Fatebringer' && item.encounter === 'Templar')).toBe(true)

    const missing = await GET(new NextRequest('http://localhost/api/destiny/loot?activity=Not%20Real'))
    expect(missing.status).toBe(404)
    const empty = await GET(new NextRequest('http://localhost/api/destiny/loot'))
    expect(empty.status).toBe(400)
  })
})
