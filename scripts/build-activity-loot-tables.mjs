/**
 * Build the weekly loot tables from the Bungie manifest.
 *
 * Sources, in order:
 * 1. DestinyPresentationNodeDefinition badges whose description is
 *    "Trophies from … raid/dungeon/pantheon". Each badge's class nodes list
 *    the weapons and armor Bungie attaches to that activity.
 * 2. DestinyCollectibleDefinition.sourceString for activities that have no
 *    badge (Prophecy, Grasp of Avarice, Pit of Heresy, Shattered Throne,
 *    Crown of Sorrow, and named Nightfall strikes). Item name, icon, slot,
 *    and tier come from DestinyInventoryItemDefinition.
 *
 * DestinyActivityDefinition.rewards is not used. On current activities those
 * arrays are empty or generic engrams, not the weapon and armor pool.
 * Collectible sources and presentation nodes do not name an encounter, so
 * this file does not invent per-encounter tables.
 *
 * Run: node scripts/build-activity-loot-tables.mjs
 * Optional: MANIFEST_DIR=/path/to/json (files named Destiny*Definition.json)
 */
import { writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { loadManifestTables } from './lib/manifestClient.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(__dirname, '../src/lib/destiny/activityLootTables.generated.json')

const CLASS_CATEGORY = { 21: 'Warlock', 22: 'Titan', 23: 'Hunter' }
const WEAPON_SLOT = { 2: 'Kinetic', 3: 'Energy', 4: 'Power' }
const ARMOR_SLOT_CATEGORY = {
  45: 'Helmet',
  46: 'Arms',
  47: 'Chest',
  48: 'Legs',
  49: 'Class Item',
}

const SKIP_SOURCE = /leviathan|scourge of the past|eater of worlds|spire of stars|eververse|guided game|exotic archive|exotic quest|grandmaster nightfall$|^source: nightfall$|flawless chest|ritual playlist|lost sector|vanguard ops, crucible/i

function releaseVersion(item) {
  let version = 0
  for (const trait of item?.traitIds ?? []) {
    const match = String(trait).match(/releases\.v(\d+)/)
    if (match) version = Math.max(version, Number(match[1]))
  }
  return version
}

function slotAndClass(item) {
  const categories = new Set(item.itemCategoryHashes ?? [])
  let className
  for (const [hash, name] of Object.entries(CLASS_CATEGORY)) {
    if (categories.has(Number(hash))) className = name
  }
  if (item.itemType === 3) {
    for (const [hash, name] of Object.entries(WEAPON_SLOT)) {
      if (categories.has(Number(hash))) return { slot: name, className }
    }
    return { slot: 'Weapon', className }
  }
  for (const [hash, name] of Object.entries(ARMOR_SLOT_CATEGORY)) {
    if (categories.has(Number(hash))) return { slot: name, className }
  }
  const display = item.itemTypeDisplayName || 'Armor'
  return { slot: display, className }
}

function tierOf(item) {
  const tier = item.inventory?.tierType
  if (tier === 6) return 'Exotic'
  if (tier === 5) return 'Legendary'
  return null
}

function activityFromBadge(node) {
  const desc = node.displayProperties?.description || ''
  const quoted = desc.match(/"([^"]+)"/)
  if (quoted) return quoted[1].replace(/\.$/, '').trim()
  if (/pantheon/i.test(desc)) return 'The Pantheon'
  return (node.displayProperties?.name || '').replace(/^Raid:\s*|^Dungeon:\s*/i, '').trim()
}

function activityFromSource(source) {
  if (!source || SKIP_SOURCE.test(source)) return null
  const patterns = [
    /^Source:\s*"([^"]+)"\s*(?:Epic\s+)?Raid\.?$/i,
    /^Source:\s*"([^"]+)"\s*(?:Epic\s+)?Dungeon\.?$/i,
    /^Source:\s*Dungeon\s*"([^"]+)"\.?$/i,
    /^Source:\s*Last Wish raid\.?$/i,
    /^Complete the "([^"]+)" dungeon\.?$/i,
    /^Acquired from the raid "([^"]+)"\.?$/i,
    /^Source:\s*(Vesper's Host|Sundered Doctrine|Equilibrium|Pantheon|Pinnacle Ops)$/i,
    /^Fireteam Ops$/i,
    /^Source: Complete Nightfall strike "([^"]+)"\.?$/i,
  ]
  for (const pattern of patterns) {
    const match = source.match(pattern)
    if (!match) continue
    if (pattern.source.includes('Last Wish')) return 'Last Wish'
    if (pattern.source.includes('Fireteam')) return 'Fireteam Ops'
    return match[1].replace(/\.$/, '').trim()
  }
  return null
}

function lootKey(name) {
  return name
    .trim()
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/^(raid|dungeon|pantheon):\s*/i, '')
    .replace(/:\s*.*$/, '')
    .trim()
}

function displayName(name) {
  if (lootKey(name) === 'pantheon') return 'The Pantheon'
  return name
}

function suitName(collectible, nodes) {
  for (const parent of collectible.parentNodeHashes ?? []) {
    const name = nodes[String(parent)]?.displayProperties?.name || ''
    if (/suit$/i.test(name)) return name.replace(/\s+suit$/i, '').trim()
  }
  return undefined
}

function toLootItem(collectible, item, nodes) {
  if (!item || item.redacted || item.blacklisted) return null
  if (item.itemType !== 2 && item.itemType !== 3) return null
  if ((item.itemCategoryHashes ?? []).includes(56)) return null
  const tier = tierOf(item)
  if (!tier) return null
  const name = item.displayProperties?.name || collectible.displayProperties?.name
  const iconPath = item.displayProperties?.icon
  if (!name || !iconPath || iconPath.includes('missing_icon')) return null
  const { slot, className } = slotAndClass(item)
  const setName = item.itemType === 2 ? suitName(collectible, nodes) : undefined
  return {
    hash: Number(item.hash),
    name,
    iconPath,
    kind: item.itemType === 3 ? 'weapon' : 'armor',
    typeName: item.itemTypeDisplayName || (item.itemType === 3 ? 'Weapon' : 'Armor'),
    slot,
    tier,
    ...(className ? { className } : {}),
    ...(setName ? { setName } : {}),
    release: releaseVersion(item),
  }
}

function sortItems(items) {
  const slotOrder = { Kinetic: 0, Energy: 1, Power: 2, Helmet: 3, Arms: 4, Chest: 5, Legs: 6, 'Class Item': 7 }
  const classOrder = { Titan: 0, Hunter: 1, Warlock: 2 }
  return [...items].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'weapon' ? -1 : 1
    if (a.kind === 'weapon' && a.tier !== b.tier) return a.tier === 'Exotic' ? -1 : 1
    const set = (a.setName || '').localeCompare(b.setName || '')
    if (set) return set
    const cls = (classOrder[a.className] ?? 9) - (classOrder[b.className] ?? 9)
    if (cls) return cls
    const slot = (slotOrder[a.slot] ?? 9) - (slotOrder[b.slot] ?? 9)
    if (slot) return slot
    return a.name.localeCompare(b.name)
  })
}

function dedupeVersions(items) {
  const best = new Map()
  for (const item of items) {
    const key = [item.kind, item.name.toLowerCase(), item.slot, item.className || '', item.setName || ''].join('|')
    const previous = best.get(key)
    if (!previous || item.release > previous.release || (item.release === previous.release && item.hash > previous.hash)) {
      best.set(key, item)
    }
  }
  return [...best.values()]
}

function stripRelease(item) {
  const { release, ...rest } = item
  return rest
}

async function loadTables() {
  if (process.env.MANIFEST_DIR) {
    const dir = process.env.MANIFEST_DIR
    const { readFileSync } = await import('fs')
    const version = process.env.MANIFEST_VERSION || 'local'
    return {
      version,
      tables: {
        DestinyPresentationNodeDefinition: JSON.parse(readFileSync(resolve(dir, 'DestinyPresentationNodeDefinition.json'), 'utf8')),
        DestinyCollectibleDefinition: JSON.parse(readFileSync(resolve(dir, 'DestinyCollectibleDefinition.json'), 'utf8')),
        DestinyInventoryItemDefinition: JSON.parse(readFileSync(resolve(dir, 'DestinyInventoryItemDefinition.json'), 'utf8')),
      },
    }
  }
  return loadManifestTables([
    'DestinyPresentationNodeDefinition',
    'DestinyCollectibleDefinition',
    'DestinyInventoryItemDefinition',
  ])
}

function collectBadgeItems(node, nodes, collectibles) {
  const hashes = []
  const children = node.children ?? {}
  for (const child of children.collectibles ?? []) hashes.push(child.collectibleHash)
  for (const child of children.presentationNodes ?? []) {
    const next = nodes[String(child.presentationNodeHash)]
    if (!next) continue
    for (const collectible of next.children?.collectibles ?? []) hashes.push(collectible.collectibleHash)
  }
  return hashes.map((hash) => collectibles[String(hash)]).filter(Boolean)
}

async function main() {
  const { version, tables } = await loadTables()
  const nodes = tables.DestinyPresentationNodeDefinition
  const collectibles = tables.DestinyCollectibleDefinition
  const items = tables.DestinyInventoryItemDefinition
  const activities = {}

  for (const node of Object.values(nodes)) {
    const desc = node.displayProperties?.description || ''
    if (!/trophies from/i.test(desc)) continue
    if (!/raid|dungeon|pantheon/i.test(`${desc} ${node.displayProperties?.name || ''}`)) continue
    const name = activityFromBadge(node)
    const key = lootKey(name)
    if (!key) continue
    const rows = collectBadgeItems(node, nodes, collectibles)
      .map((collectible) => toLootItem(collectible, items[String(collectible.itemHash)], nodes))
      .filter(Boolean)
    const deduped = sortItems(dedupeVersions(rows)).map(stripRelease)
    if (!deduped.length) continue
    activities[key] = {
      name: displayName(name),
      source: 'presentation-badge',
      sourceDetail: desc,
      presentationNodeHash: node.hash,
      encounterGrouping: 'unavailable',
      items: deduped,
    }
  }

  const sourceBuckets = new Map()
  for (const collectible of Object.values(collectibles)) {
    const name = activityFromSource(collectible.sourceString || '')
    if (!name) continue
    const key = lootKey(name)
    if (activities[key]?.source === 'presentation-badge') continue
    if (!sourceBuckets.has(key)) sourceBuckets.set(key, { name: displayName(name), rows: [], sources: new Set() })
    const bucket = sourceBuckets.get(key)
    bucket.sources.add(collectible.sourceString)
    const item = toLootItem(collectible, items[String(collectible.itemHash)], nodes)
    if (item) bucket.rows.push(item)
  }

  for (const [key, bucket] of sourceBuckets) {
    const deduped = sortItems(dedupeVersions(bucket.rows)).map(stripRelease)
    if (!deduped.length) continue
    activities[key] = {
      name: bucket.name,
      source: 'collectible-source',
      sourceDetail: [...bucket.sources].sort().join(' | '),
      encounterGrouping: 'unavailable',
      items: deduped,
    }
  }

  // Badge class nodes list legendary gear and sometimes skip the exotic weapon.
  // The collectible source string still names the activity, so fold those exotics in.
  for (const collectible of Object.values(collectibles)) {
    const name = activityFromSource(collectible.sourceString || '')
    if (!name) continue
    const key = lootKey(name)
    const table = activities[key]
    if (!table) continue
    const item = toLootItem(collectible, items[String(collectible.itemHash)], nodes)
    if (!item || item.tier !== 'Exotic') continue
    if (table.items.some((existing) => existing.hash === item.hash || existing.name === item.name)) continue
    table.items.push(stripRelease(item))
  }
  for (const table of Object.values(activities)) {
    table.items = sortItems(table.items)
  }

  const ordered = Object.fromEntries(Object.entries(activities).sort(([a], [b]) => a.localeCompare(b)))
  const payload = {
    manifestVersion: version,
    activities: ordered,
  }
  writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`)

  console.log(`Wrote ${Object.keys(ordered).length} activities to ${OUT}`)
  for (const [key, table] of Object.entries(ordered)) {
    const weapons = table.items.filter((item) => item.kind === 'weapon').length
    const armor = table.items.filter((item) => item.kind === 'armor').length
    const exotics = table.items.filter((item) => item.tier === 'Exotic').map((item) => item.name)
    console.log(
      `${key.padEnd(28)} ${table.source.padEnd(22)} weapons=${String(weapons).padStart(2)} armor=${String(armor).padStart(2)} ${exotics.join(', ')}`
    )
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
