/**
 * Bungie Destiny 2 manifest resolution.
 * Index: https://www.bungie.net/Platform/Destiny2/Manifest/
 * Per-entity: /Destiny2/Manifest/{EntityType}/{hash}/
 */

import clientPromise from '@/lib/mongodb'
import { getMongoDbName } from '@/lib/database'
import {
  getDestinyEntityDefinition,
  getDestinyManifest,
  searchDestinyEntities,
  type ManifestDisplayProperties,
} from '@/lib/destiny/bungieClient'
import { activityCatalogLookup } from '@/lib/destiny/activityCatalog'
import { activityIconPathFallback, activityIconUrlForName } from '@/lib/destiny/activityIconPaths'
import { classIconPathForClass, classIconRefForClass, classIconUrlForClass } from '@/lib/destiny/classIconPaths'
import { itemIconPathFallback } from '@/lib/destiny/itemIconPaths'
import { itemNameLookupCandidates } from '@/lib/destiny/itemNameAliases'
import { isGenericIconUrl, isUsableIconUrl } from '@/lib/destiny/iconUtils'
import { findGearModByHash, findGearModByName, gearModToIconRef } from '@/lib/destiny/gearCatalog'
import { isPlaceholderGearName } from '@/lib/destiny/gearIconPick'
import { catalogLookup, type ManifestEntityType } from '@/lib/destiny/itemsCatalog'
import { DESTINY_MANIFEST_URL, destinyApiConfigured } from '@/lib/destiny/env'
import type { DestinyIconRef } from '@/lib/destiny/types'

export type { DestinyIconRef }

const NAME_SEARCH_ENTITIES: ManifestEntityType[] = [
  'DestinyInventoryItemDefinition',
  'DestinySandboxPerkDefinition',
  'DestinyActivityDefinition',
  'DestinyPresentationNodeDefinition',
  'DestinyDamageTypeDefinition',
  'DestinyClassDefinition',
  'DestinyPlugSetDefinition',
]

const HASH_RESOLVE_ENTITIES: ManifestEntityType[] = [
  'DestinyInventoryItemDefinition',
  'DestinySandboxPerkDefinition',
  'DestinyActivityDefinition',
  'DestinyPresentationNodeDefinition',
  'DestinyDamageTypeDefinition',
  'DestinyClassDefinition',
  'DestinyPlugSetDefinition',
  'DestinyEquipableItemSetDefinition',
  'DestinyLoadoutColorDefinition',
]

function isGenericIconPath(path?: string | null): boolean {
  if (!path) return true
  return isGenericIconUrl(buildBungieIconUrl(path))
}

function activityIconFromDefinition(def: unknown): string | undefined {
  if (!def || typeof def !== 'object') return undefined
  const activity = def as {
    pgcrImage?: string
    selectionScreenDisplayProperties?: ManifestDisplayProperties
    displayProperties?: ManifestDisplayProperties
    releaseIcon?: string
  }

  for (const icon of [
    activity.pgcrImage,
    activity.selectionScreenDisplayProperties?.icon,
    activity.displayProperties?.icon,
    activity.releaseIcon,
  ]) {
    if (icon && !isGenericIconPath(icon)) {
      const url = buildBungieIconUrl(icon)
      if (url) return url
    }
  }

  return undefined
}

const CACHE_COLLECTION = 'destiny_manifest_cache'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

/** Full definition metadata resolved from the live manifest. */
export interface ManifestDefinitionInfo {
  hash: number
  entityType: ManifestEntityType
  name: string
  iconUrl?: string
  tierLabel?: string
  description?: string
  itemTypeDisplayName?: string
  /** Armor 3.0 set hash from equippingBlock.equipableItemSetHash. */
  equipableItemSetHash?: number
}

interface CacheDoc {
  _id: string
  hash: number
  entityType: ManifestEntityType
  name: string
  iconPath?: string
  iconUrl?: string
  tierLabel?: string
  description?: string
  itemTypeDisplayName?: string
  equipableItemSetHash?: number
  cachedAt: string
  manifestVersion?: string
}

import { buildBungieIconUrl } from '@/lib/destiny/bungieUrls'

export { buildBungieIconUrl, DESTINY_MANIFEST_URL }

function cacheId(entityType: ManifestEntityType, hash: number): string {
  return `${entityType}:${hash}`
}

const VERSION_PROBE_MS = 6 * 60 * 60 * 1000
let versionProbe: { at: number; version?: string } | null = null

async function cachedManifestVersion(): Promise<string | undefined> {
  if (versionProbe && Date.now() - versionProbe.at < VERSION_PROBE_MS) return versionProbe.version
  let version: string | undefined
  if (destinyApiConfigured()) {
    try {
      version = (await getDestinyManifest()).version
    } catch {
      version = undefined
    }
  }
  versionProbe = { at: Date.now(), version }
  return version
}

async function readCache(entityType: ManifestEntityType, hash: number): Promise<CacheDoc | null> {
  try {
    const client = await clientPromise
    const doc = await client.db(getMongoDbName()).collection<CacheDoc>(CACHE_COLLECTION).findOne({ _id: cacheId(entityType, hash) })
    if (!doc) return null
    const age = Date.now() - new Date(doc.cachedAt as string).getTime()
    if (age > CACHE_TTL_MS) return null
    const liveVersion = await cachedManifestVersion()
    const storedVersion = typeof doc.manifestVersion === 'string' ? doc.manifestVersion : ''
    if (liveVersion && storedVersion && storedVersion !== liveVersion) return null
    return doc as unknown as CacheDoc
  } catch {
    return null
  }
}

async function writeCache(entry: CacheDoc): Promise<void> {
  try {
    const client = await clientPromise
    await client.db(getMongoDbName()).collection<CacheDoc>(CACHE_COLLECTION).updateOne(
      { _id: entry._id },
      { $set: entry },
      { upsert: true }
    )
  } catch {
    /* non-fatal */
  }
}

function propsFromDefinition(def: unknown): ManifestDisplayProperties | undefined {
  if (!def || typeof def !== 'object') return undefined
  return (def as { displayProperties?: ManifestDisplayProperties }).displayProperties
}

function tierFromDefinition(def: unknown): string | undefined {
  if (!def || typeof def !== 'object') return undefined
  return (def as { inventory?: { tierTypeName?: string } }).inventory?.tierTypeName
}

function itemTypeFromDefinition(def: unknown): string | undefined {
  if (!def || typeof def !== 'object') return undefined
  return (def as { itemTypeDisplayName?: string }).itemTypeDisplayName
}

function equipableItemSetHashFromDefinition(def: unknown): number | undefined {
  if (!def || typeof def !== 'object') return undefined
  const hash = (def as { equippingBlock?: { equipableItemSetHash?: number } }).equippingBlock
    ?.equipableItemSetHash
  return typeof hash === 'number' && hash > 0 ? hash : undefined
}

function cacheToInfo(doc: CacheDoc): ManifestDefinitionInfo {
  return {
    hash: doc.hash,
    entityType: doc.entityType,
    name: doc.name,
    iconUrl: doc.iconUrl,
    tierLabel: doc.tierLabel,
    description: doc.description,
    itemTypeDisplayName: doc.itemTypeDisplayName,
    equipableItemSetHash: doc.equipableItemSetHash,
  }
}

function iconRefFromInfo(info: ManifestDefinitionInfo): DestinyIconRef {
  return {
    name: info.name,
    hash: info.hash,
    iconUrl: info.iconUrl,
    tierLabel: info.tierLabel,
    entityType: info.entityType,
  }
}

function catalogIconUrl(name: string): string | undefined {
  for (const candidate of itemNameLookupCandidates(name)) {
    const classPath = classIconPathForClass(candidate)
    if (classPath) return buildBungieIconUrl(classPath)
    const activity = activityCatalogLookup(candidate)
    if (activity?.iconPath) return buildBungieIconUrl(activity.iconPath)
    const activityFallback = activityIconPathFallback(candidate)
    if (activityFallback) return buildBungieIconUrl(activityFallback)
    const item = catalogLookup(candidate)
    if (item?.iconPath) return buildBungieIconUrl(item.iconPath)
    const itemFallback = itemIconPathFallback(candidate)
    if (itemFallback) return buildBungieIconUrl(itemFallback)
  }
  return undefined
}

function withCatalogIcon(ref: DestinyIconRef, name: string): DestinyIconRef {
  const catalogUrl = catalogIconUrl(name)
  if (catalogUrl && (!ref.iconUrl || isGenericIconUrl(ref.iconUrl))) {
    return { ...ref, iconUrl: catalogUrl }
  }
  if (ref.iconUrl) return ref
  return catalogUrl ? { ...ref, iconUrl: catalogUrl } : ref
}

/** Apply static catalog / path fallbacks to a resolved icon ref (server or client). */
export function finalizeIconRef(ref: DestinyIconRef): DestinyIconRef {
  return withCatalogIcon(ref, ref.name)
}

/** Client-safe activity icon URL from static Bungie manifest paths. */
export { activityIconUrlForName }

/** Current manifest version string from Bungie (updates each content patch). */
export async function getLiveManifestVersion(): Promise<string | undefined> {
  if (!destinyApiConfigured()) return undefined
  try {
    const manifest = await getDestinyManifest()
    return manifest.version
  } catch {
    return undefined
  }
}

function linkedSandboxPerkHash(def: unknown): number | undefined {
  if (!def || typeof def !== 'object') return undefined
  const perks = (def as { perks?: Array<{ perkHash?: number }> }).perks
  const hash = perks?.find((perk) => perk.perkHash && perk.perkHash > 0)?.perkHash
  return hash && hash > 0 ? hash : undefined
}

function plugIconShouldFollowPerk(def: unknown): boolean {
  const type = (itemTypeFromDefinition(def) ?? '').toLowerCase()
  return /trait|perk|fragment|aspect|\bmod\b|ability/.test(type)
}

/** Resolve any manifest definition hash to name, icon, tier, and description. */
export async function resolveDefinition(
  entityType: ManifestEntityType,
  hash: number,
  fallbackName = `Hash ${hash}`
): Promise<ManifestDefinitionInfo> {
  return resolveDefinitionInner(entityType, hash, fallbackName, 0)
}

async function resolveDefinitionInner(
  entityType: ManifestEntityType,
  hash: number,
  fallbackName: string,
  depth: number
): Promise<ManifestDefinitionInfo> {
  const cached = await readCache(entityType, hash)
  if (cached?.name && isUsableIconUrl(cached.iconUrl)) return cacheToInfo(cached)

  if (!destinyApiConfigured()) {
    const iconUrl = (await gearCatalogIcon(hash)) ?? catalogIconUrl(fallbackName)
    return { hash, entityType, name: fallbackName, iconUrl }
  }

  try {
    const def = await getDestinyEntityDefinition(entityType, hash)
    const props = propsFromDefinition(def)
    const name = props?.name || fallbackName
    let iconPath = props?.icon
    let iconUrl =
      entityType === 'DestinyActivityDefinition'
        ? activityIconFromDefinition(def)
        : buildBungieIconUrl(props?.icon)
    if (entityType === 'DestinyActivityDefinition' && def && typeof def === 'object') {
      const pgcr = (def as { pgcrImage?: string }).pgcrImage
      if (pgcr && !isGenericIconPath(pgcr)) iconPath = pgcr
    }
    if (
      depth === 0 &&
      entityType === 'DestinyInventoryItemDefinition' &&
      !isUsableIconUrl(iconUrl) &&
      plugIconShouldFollowPerk(def)
    ) {
      const perkHash = linkedSandboxPerkHash(def)
      if (perkHash) {
        const perk = await resolveDefinitionInner('DestinySandboxPerkDefinition', perkHash, name, 1)
        if (isUsableIconUrl(perk.iconUrl)) {
          iconUrl = perk.iconUrl
          iconPath = undefined
        }
      }
    }
    if (
      !isUsableIconUrl(iconUrl) &&
      (entityType === 'DestinyInventoryItemDefinition' || entityType === 'DestinySandboxPerkDefinition')
    ) {
      iconUrl = (await gearCatalogIcon(hash)) ?? iconUrl
    }
    if (!isUsableIconUrl(iconUrl)) iconUrl = catalogIconUrl(name)
    const tierLabel = tierFromDefinition(def)
    const description = props?.description
    const itemTypeDisplayName = itemTypeFromDefinition(def)
    const equipableItemSetHash =
      entityType === 'DestinyInventoryItemDefinition'
        ? equipableItemSetHashFromDefinition(def)
        : undefined

    await writeCache({
      _id: cacheId(entityType, hash),
      hash,
      entityType,
      name,
      iconPath,
      iconUrl,
      tierLabel,
      description,
      itemTypeDisplayName,
      equipableItemSetHash,
      cachedAt: new Date().toISOString(),
      manifestVersion: await cachedManifestVersion(),
    })

    return {
      hash,
      entityType,
      name,
      iconUrl,
      tierLabel,
      description,
      itemTypeDisplayName,
      equipableItemSetHash,
    }
  } catch {
    const iconUrl = (await gearCatalogIcon(hash)) ?? catalogIconUrl(fallbackName)
    return { hash, entityType, name: fallbackName, iconUrl }
  }
}

async function gearCatalogIcon(hash: number): Promise<string | undefined> {
  if (!hash) return undefined
  const mod = await findGearModByHash(hash)
  return mod?.iconUrl && isUsableIconUrl(mod.iconUrl) ? mod.iconUrl : undefined
}

export async function resolveInventoryItem(hash: number, fallbackName?: string): Promise<ManifestDefinitionInfo> {
  return resolveDefinition('DestinyInventoryItemDefinition', hash, fallbackName ?? `Item ${hash}`)
}

export async function resolveActivityByHash(hash: number, fallbackName?: string): Promise<ManifestDefinitionInfo> {
  return resolveDefinition('DestinyActivityDefinition', hash, fallbackName ?? `Activity ${hash}`)
}

export async function resolveManifestHash(
  entityType: ManifestEntityType,
  hash: number,
  fallbackName: string
): Promise<DestinyIconRef> {
  const info = await resolveDefinition(entityType, hash, fallbackName)
  return finalizeIconRef(iconRefFromInfo(info))
}

/** Fill missing iconUrl via Bungie manifest hash lookup or name search. */
export async function enrichIconRef(
  ref: DestinyIconRef | undefined,
  fallbackName?: string,
  preferredEntity?: ManifestEntityType
): Promise<DestinyIconRef | undefined> {
  const name = ref?.name ?? fallbackName
  if (!ref && !name) return undefined

  if (ref?.iconUrl && isUsableIconUrl(ref.iconUrl)) {
    return withCatalogIcon(ref, name ?? ref.name)
  }

  if (ref?.hash) {
    const entities = ref.entityType
      ? [ref.entityType, ...HASH_RESOLVE_ENTITIES.filter((e) => e !== ref.entityType)]
      : HASH_RESOLVE_ENTITIES

    for (const entity of entities) {
      try {
        const resolved = await resolveManifestHash(entity, ref.hash, name ?? `Hash ${ref.hash}`)
        if (resolved.iconUrl) return resolved
      } catch {
        /* try next entity table */
      }
    }
  }

  if (name) {
    return resolveByName(name, preferredEntity)
  }

  return ref ? withCatalogIcon(ref, ref.name) : undefined
}

function orderedArmoryHits<T extends { name: string }>(query: string, hits: T[]): T[] {
  const q = query.trim().toLowerCase()
  const wantsOrnament = q.includes('ornament')
  const filtered = hits.filter((hit) => {
    const name = hit.name.trim().toLowerCase()
    if (!name || isPlaceholderGearName(hit.name)) return false
    if (!wantsOrnament && name.includes('ornament')) return false
    return true
  })
  return filtered.sort((a, b) => {
    const aExact = a.name.trim().toLowerCase() === q ? 0 : 1
    const bExact = b.name.trim().toLowerCase() === q ? 0 : 1
    return aExact - bExact
  })
}

async function resolveFromArmorySearch(
  name: string,
  entities: ManifestEntityType[]
): Promise<DestinyIconRef | undefined> {
  for (const entity of entities) {
    try {
      const results = orderedArmoryHits(name, await searchDestinyEntities(entity, name))
      for (const hit of results.slice(0, 5)) {
        if (!hit.hash) continue
        const resolved = await resolveManifestHash(entity, hit.hash, hit.name || name)
        if (resolved.iconUrl && isUsableIconUrl(resolved.iconUrl) && !isPlaceholderGearName(resolved.name)) {
          return resolved
        }
        const searchIcon = buildBungieIconUrl(hit.icon)
        if (searchIcon && isUsableIconUrl(searchIcon)) {
          return withCatalogIcon(
            { name: hit.name || name, hash: hit.hash, iconUrl: searchIcon, entityType: entity },
            name
          )
        }
      }
    } catch {
      /* try next entity */
    }
  }
  return undefined
}

export async function resolveByName(
  name: string,
  preferredEntity: ManifestEntityType = 'DestinyInventoryItemDefinition'
): Promise<DestinyIconRef> {
  for (const candidate of itemNameLookupCandidates(name)) {
    const catalog = catalogLookup(candidate)
    if (catalog) {
      return resolveManifestHash(catalog.entity, catalog.hash, name)
    }
  }

  const fromGear = await findGearModByName(name)
  if (fromGear?.iconUrl && isUsableIconUrl(fromGear.iconUrl)) {
    return gearModToIconRef(fromGear)
  }

  const entities = [
    preferredEntity,
    ...NAME_SEARCH_ENTITIES.filter((entity) => entity !== preferredEntity),
  ]

  if (destinyApiConfigured()) {
    for (const candidate of itemNameLookupCandidates(name)) {
      const fromSearch = await resolveFromArmorySearch(candidate, entities)
      if (fromSearch?.iconUrl && isUsableIconUrl(fromSearch.iconUrl)) return fromSearch
    }
  }

  return withCatalogIcon({ name, entityType: preferredEntity }, name)
}

export async function resolveActivity(name: string): Promise<DestinyIconRef> {
  const catalog = activityCatalogLookup(name) ?? catalogLookup(name)
  if (catalog?.entity === 'DestinyActivityDefinition') {
    return withCatalogIcon(await resolveManifestHash(catalog.entity, catalog.hash, name), name)
  }
  return withCatalogIcon(await resolveByName(name, 'DestinyActivityDefinition'), name)
}

/** Prefer activity hash when available (PGCR / run records), fall back to name lookup. */
export async function resolveActivityRef(name: string, hash?: number): Promise<DestinyIconRef> {
  if (hash && hash > 0) {
    return withCatalogIcon(iconRefFromInfo(await resolveActivityByHash(hash, name)), name)
  }
  return resolveActivity(name)
}

export async function resolveSubclass(name: string): Promise<DestinyIconRef> {
  const key = name.trim().toLowerCase()
  const damageKey = ['prismatic', 'arc', 'solar', 'void', 'strand', 'stasis'].find((k) => key.includes(k))
  if (damageKey) {
    const catalog = catalogLookup(damageKey)
    if (catalog) return resolveManifestHash(catalog.entity, catalog.hash, name)
  }
  return resolveByName(name, 'DestinyDamageTypeDefinition')
}

export async function resolveClassIcon(characterClass: string): Promise<DestinyIconRef> {
  const staticRef = classIconRefForClass(characterClass)
  if (staticRef) return staticRef

  const catalog = catalogLookup(characterClass)
  if (catalog) return resolveManifestHash(catalog.entity, catalog.hash, characterClass)

  const iconUrl = classIconUrlForClass(characterClass)
  return iconUrl ? { name: characterClass, iconUrl } : { name: characterClass }
}

export async function resolveMany(names: string[], entity?: ManifestEntityType): Promise<DestinyIconRef[]> {
  return Promise.all(names.map((n) => resolveByName(n, entity)))
}
