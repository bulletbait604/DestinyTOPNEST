/**
 * Featured-activity loot, built from the Bungie manifest by
 * `node scripts/build-activity-loot-tables.mjs`.
 *
 * Presentation-node badges ("Trophies from …") supply the weapon and armor
 * pool when Bungie publishes one. Otherwise the table is the collectibles
 * whose sourceString names the activity. Item names, icons, slots, and tiers
 * are DestinyInventoryItemDefinition fields. Exotic weapons that the badge
 * omits are added when their collectible sourceString still names the activity.
 *
 * Encounter groups and the "still available" filter live in encounterLoot.ts.
 * Items without a sourced encounter are left out of the popup.
 */

import generated from '@/lib/destiny/activityLootTables.generated.json'
import { normalizeActivityKey } from '@/lib/destiny/activityIconPaths'
import { curateActivity, lootRemovals, UNVERIFIED_LOOT, type PoolItem } from '@/lib/destiny/encounterLoot'
import type { ActivityLootItem, ActivityLootTable } from '@/lib/destiny/activityLootTypes'

export type { ActivityLootItem, ActivityLootTable } from '@/lib/destiny/activityLootTypes'
export { lootItemTypeLabel } from '@/lib/destiny/activityLootTypes'

interface GeneratedItem {
  hash: number
  name: string
  iconPath: string
  kind: 'weapon' | 'armor'
  typeName: string
  slot: string
  tier: 'Exotic' | 'Legendary'
  className?: string
  setName?: string
}

interface GeneratedTable {
  name: string
  source: 'presentation-badge' | 'collectible-source'
  sourceDetail: string
  presentationNodeHash?: number
  encounterGrouping: 'unavailable'
  items: GeneratedItem[]
}

const BUNGIE = 'https://www.bungie.net'
const FEATURED_LABEL = 'Featured this week · farmable until reset'

const tables = generated.activities as Record<string, GeneratedTable>

export const ACTIVITY_LOOT_MANIFEST_VERSION = generated.manifestVersion

export function lootActivityKey(name: string): string {
  let key = name.trim().toLowerCase()
  key = key.replace(/^grandmaster(?:\s+nightfall)?\s*[:\-–]?\s*/i, '')
  key = key.replace(/^nightfall\s*[:\-–]?\s*/i, '')
  return normalizeActivityKey(key)
}

function iconUrlFor(iconPath: string): string {
  return iconPath.startsWith('http') ? iconPath : `${BUNGIE}${iconPath}`
}

function toLootItem(item: PoolItem & { encounter: string; obtain?: string; detail?: string }): ActivityLootItem {
  return { ...item, iconUrl: iconUrlFor(item.iconPath) }
}

const curatedByKey = new Map<string, ActivityLootTable>()

function tableForKey(key: string): ActivityLootTable | null {
  const cached = curatedByKey.get(key)
  if (cached) return cached
  const table = tables[key]
  if (!table) return null
  const pool = table.items as PoolItem[]
  const unverified = UNVERIFIED_LOOT[key]
  const curated = unverified ? null : curateActivity(key, pool)
  const nightfallWeapon = !curated && table.sourceDetail.includes('Nightfall strike') && pool.length === 1 && pool[0]?.kind === 'weapon'
  let built: ActivityLootTable
  if (curated) {
    built = {
      key,
      name: table.name,
      source: table.source,
      sourceDetail: curated.source,
      encounterGrouping: 'curated',
      manifestVersion: generated.manifestVersion,
      featuredLabel: FEATURED_LABEL,
      notes: curated.notes,
      items: curated.items.map(toLootItem),
    }
  } else if (nightfallWeapon && pool[0]) {
    built = {
      key,
      name: table.name,
      source: table.source,
      sourceDetail: table.sourceDetail,
      encounterGrouping: 'curated',
      manifestVersion: generated.manifestVersion,
      featuredLabel: FEATURED_LABEL,
      notes: ['This is the weapon Bungie tags to that Nightfall completion. The weekly rotating Nightfall weapon is not assigned per strike in the manifest.'],
      items: [toLootItem({ ...pool[0], encounter: 'Nightfall completion' })],
    }
  } else {
    built = {
      key,
      name: table.name,
      source: table.source,
      sourceDetail: table.sourceDetail,
      encounterGrouping: 'unverified',
      manifestVersion: generated.manifestVersion,
      featuredLabel: FEATURED_LABEL,
      notes: [unverified ?? 'No sourced encounter table is available, so gear is not shown.'],
      items: [],
    }
  }
  curatedByKey.set(key, built)
  return built
}

export function lootRemovedFromRotation(): { activity: string; name: string; hash?: number; reason: string }[] {
  const rows = []
  for (const [key, table] of Object.entries(tables)) {
    rows.push(...lootRemovals(key, table.items as PoolItem[]))
  }
  return rows
}

export function getActivityLootTable(name: string): ActivityLootTable | null {
  const key = lootActivityKey(name)
  if (!tables[key]) return null
  return tableForKey(key)
}

export function listActivityLootKeys(): string[] {
  return Object.keys(tables).sort()
}
