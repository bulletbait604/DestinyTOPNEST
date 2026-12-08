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
 * DestinyActivityDefinition.rewards is not the loot table: those lists are
 * empty or generic engrams. Collectible sources do not name an encounter.
 */

import generated from '@/lib/destiny/activityLootTables.generated.json'
import { normalizeActivityKey } from '@/lib/destiny/activityIconPaths'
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

function notesFor(table: GeneratedTable): string[] {
  const notes = [
    'Bungie does not publish which encounter drops each item. This is the activity pool from collectibles and collection badges.',
  ]
  const weapons = table.items.filter((item) => item.kind === 'weapon')
  const armor = table.items.some((item) => item.kind === 'armor')
  if (weapons.length === 0) {
    notes.push('Collectible sources for this activity list armor only. Quest exotics are not tagged as drops.')
  } else if (!armor && weapons.length === 1) {
    notes.push('This is the strike weapon Bungie tags to that Nightfall. The weekly rotating weapon is not assigned per strike in the manifest.')
  } else if (table.source === 'collectible-source' && armor && weapons.length < 3) {
    notes.push('Only the weapons Bungie still tags to this activity are listed.')
  }
  return notes
}

function withIcons(key: string, table: GeneratedTable): ActivityLootTable {
  const items: ActivityLootItem[] = table.items.map((item) => ({
    ...item,
    iconUrl: item.iconPath.startsWith('http') ? item.iconPath : `${BUNGIE}${item.iconPath}`,
  }))
  return {
    key,
    name: table.name,
    source: table.source,
    sourceDetail: table.sourceDetail,
    encounterGrouping: 'unavailable',
    manifestVersion: generated.manifestVersion,
    featuredLabel: FEATURED_LABEL,
    notes: notesFor(table),
    items,
  }
}

export function getActivityLootTable(name: string): ActivityLootTable | null {
  const key = lootActivityKey(name)
  const table = tables[key]
  if (!table) return null
  return withIcons(key, table)
}

export function listActivityLootKeys(): string[] {
  return Object.keys(tables).sort()
}
