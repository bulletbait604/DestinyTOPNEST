/** Loot row resolved from the Bungie manifest. Safe to import from client code. */

export type ActivityLootKind = 'weapon' | 'armor'
export type ActivityLootTier = 'Exotic' | 'Legendary'
export type ActivityLootSource = 'presentation-badge' | 'collectible-source'

export interface ActivityLootItem {
  hash: number
  name: string
  iconPath: string
  iconUrl: string
  kind: ActivityLootKind
  /** Bungie itemTypeDisplayName, such as Hand Cannon or Helmet. */
  typeName: string
  /** Kinetic, Energy, Power, Helmet, Arms, Chest, Legs, or Class Item. */
  slot: string
  tier: ActivityLootTier
  className?: string
  setName?: string
}

export interface ActivityLootTable {
  key: string
  name: string
  source: ActivityLootSource
  sourceDetail: string
  /** Bungie does not publish encounter drop tables for these activities. */
  encounterGrouping: 'unavailable'
  manifestVersion: string
  /** Shown when this activity is on the current weekly featured list. */
  featuredLabel: string
  notes: string[]
  items: ActivityLootItem[]
}

export function lootItemTypeLabel(item: Pick<ActivityLootItem, 'kind' | 'slot' | 'typeName' | 'className' | 'tier'>): string {
  if (item.kind === 'weapon') return `${item.tier} · ${item.slot} ${item.typeName}`
  const classLabel = item.className ? `${item.className} ` : ''
  return `${item.tier} · ${classLabel}${item.typeName}`
}
