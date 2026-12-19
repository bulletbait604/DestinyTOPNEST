/**
 * Server-side Bungie / Destiny 2 API client.
 * All requests use DESTINY_API (X-API-Key). Never expose the key to the browser.
 * Endpoint catalog: https://bungie-net.github.io/  Root: https://www.bungie.net/Platform
 */

import { bungieRetryDelayMs } from '@/lib/destiny/bungieRateLimit'
import { BUNGIE_API_BASE, DESTINY_MANIFEST_PATH, destinyApiKey } from '@/lib/destiny/env'
import JSONbig from 'json-bigint'

const parseBungieJson = JSONbig({ storeAsString: true })

/** Per-request cap so one stalled Bungie call cannot consume a 60s serverless limit. */
export const BUNGIE_REQUEST_TIMEOUT_MS = 8_000
const BUNGIE_TRANSIENT_RETRY_LIMIT = 1
const BUNGIE_TRANSIENT_RETRY_DELAY_MS = 250

export class BungieApiError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public bungieErrorCode?: number
  ) {
    super(message)
    this.name = 'BungieApiError'
  }
}

interface BungieEnvelope<T> {
  ErrorCode: number
  ErrorStatus: string
  Message: string
  MessageData: Record<string, string>
  Response: T
}

function requestTimeoutMs(requested?: number): number {
  return requested && requested > 0 ? requested : BUNGIE_REQUEST_TIMEOUT_MS
}

function isTransientHttpStatus(status: number): boolean {
  return status === 408 || status === 502 || status === 503 || status === 504
}

function errorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return ''
  const direct = 'code' in error ? String((error as { code?: unknown }).code ?? '') : ''
  if (direct) return direct
  const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined
  if (cause && typeof cause === 'object' && 'code' in cause) {
    return String((cause as { code?: unknown }).code ?? '')
  }
  return ''
}

export function isTransientBungieFailure(error: unknown): boolean {
  if (error instanceof BungieApiError) return isTransientHttpStatus(error.statusCode)
  if (!error || typeof error !== 'object') return false
  const name = 'name' in error ? String((error as { name?: unknown }).name ?? '') : ''
  if (name === 'AbortError' || name === 'TimeoutError') return true
  const code = errorCode(error)
  if (
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'EAI_AGAIN' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'UND_ERR_HEADERS_TIMEOUT' ||
    code === 'UND_ERR_BODY_TIMEOUT' ||
    code === 'UND_ERR_SOCKET'
  ) {
    return true
  }
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase()
  return (
    message.includes('fetch failed') ||
    message.includes('network') ||
    message.includes('econnreset') ||
    message.includes('socket hang up') ||
    message.includes('aborted')
  )
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ res: Response; raw: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const parent = init.signal
  const onParentAbort = () => controller.abort()
  if (parent) {
    if (parent.aborted) controller.abort()
    else parent.addEventListener('abort', onParentAbort)
  }
  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    const raw = await res.text()
    return { res, raw }
  } finally {
    clearTimeout(timer)
    parent?.removeEventListener('abort', onParentAbort)
  }
}

async function bungieFetch<T>(
  path: string,
  options: RequestInit & {
    accessToken?: string
    rateLimitAttempt?: number
    transientAttempt?: number
    timeoutMs?: number
  } = {}
): Promise<T> {
  const apiKey = destinyApiKey()
  if (!apiKey) {
    throw new BungieApiError('Bungie sign-in is not ready on this site yet.', 503)
  }

  const { accessToken, rateLimitAttempt = 0, transientAttempt = 0, timeoutMs, ...fetchOptions } = options
  const headers: Record<string, string> = {
    'X-API-Key': apiKey,
    ...(fetchOptions.headers as Record<string, string>),
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`
  }

  const retryTransient = async (): Promise<T> => {
    await new Promise((resolve) => setTimeout(resolve, BUNGIE_TRANSIENT_RETRY_DELAY_MS))
    return bungieFetch(path, { ...options, transientAttempt: transientAttempt + 1 })
  }

  try {
    const { res, raw } = await fetchWithTimeout(
      `${BUNGIE_API_BASE}${path}`,
      {
        ...fetchOptions,
        headers,
        cache: 'no-store',
      },
      requestTimeoutMs(timeoutMs)
    )

    if (res.status === 429) {
      const delay = bungieRetryDelayMs(res.headers.get('retry-after'), rateLimitAttempt)
      if (delay != null) {
        await new Promise((resolve) => setTimeout(resolve, delay))
        return bungieFetch(path, { ...options, rateLimitAttempt: rateLimitAttempt + 1 })
      }
      throw new BungieApiError('Bungie rate limit reached. Try again shortly.', 429)
    }

    if (!res.ok) {
      if (isTransientHttpStatus(res.status) && transientAttempt < BUNGIE_TRANSIENT_RETRY_LIMIT) {
        return retryTransient()
      }
      throw new BungieApiError(`Bungie HTTP ${res.status}`, res.status)
    }

    const body = parseBungieJson.parse(raw) as BungieEnvelope<T>
    if (body.ErrorCode !== 1) {
      throw new BungieApiError(body.Message || body.ErrorStatus, 502, body.ErrorCode)
    }

    return body.Response
  } catch (error) {
    if (error instanceof BungieApiError) throw error
    if (isTransientBungieFailure(error) && transientAttempt < BUNGIE_TRANSIENT_RETRY_LIMIT) {
      return retryTransient()
    }
    if (isTransientBungieFailure(error)) {
      throw new BungieApiError('Bungie did not answer in time.', 504)
    }
    throw error
  }
}

export interface ManifestDisplayProperties {
  name?: string
  icon?: string
  description?: string
  hasIcon?: boolean
}

/** Single entity definition from live manifest table (item, activity, perk, etc.). */
export async function getDestinyEntityDefinition(entityType: string, hash: number) {
  return bungieFetch<unknown>(`${DESTINY_MANIFEST_PATH}${entityType}/${hash}/`)
}

export interface DestinyManifestInfo {
  version?: string
  mobileAssetContentPath?: string
  mobileGearAssetContentPaths?: Record<string, string>
  jsonWorldContentPaths?: Record<string, string>
  jsonWorldComponentContentPaths?: Record<string, Record<string, string>>
}

/** Manifest index at https://www.bungie.net/Platform/Destiny2/Manifest/ */
export async function getDestinyManifest(): Promise<DestinyManifestInfo> {
  return bungieFetch<DestinyManifestInfo>(DESTINY_MANIFEST_PATH)
}

/**
 * Public milestones for the current reset, including featured raid and dungeon rotators.
 * https://bungie-net.github.io/ Destiny2.GetPublicMilestones
 */
export async function getPublicMilestones() {
  return bungieFetch<Record<string, unknown>>('/Destiny2/Milestones/')
}

export interface ArmorySearchResult {
  hash: number
  name: string
  icon?: string
}

/** Search Bungie armory for manifest entities by name. */
export async function searchDestinyEntities(
  entityType: string,
  searchTerm: string,
  page = 0
): Promise<ArmorySearchResult[]> {
  const encoded = encodeURIComponent(searchTerm)
  const response = await bungieFetch<{
    searchResults?: Array<{
      entityType?: string
      hash?: number
      displayProperties?: ManifestDisplayProperties
    }>
  }>(`/Destiny2/Armory/Search/${entityType}/${encoded}/?page=${page}`)

  const results = response?.searchResults ?? []
  return results
    .filter((r) => r.hash != null)
    .map((r) => ({
      hash: r.hash as number,
      name: r.displayProperties?.name ?? searchTerm,
      icon: r.displayProperties?.icon,
    }))
}

/** Public — no OAuth required. Health check + manifest version probe. */
export async function getDestinyManifestHealth(): Promise<DestinyManifestInfo> {
  return getDestinyManifest()
}

/** Resolve a player by Bungie global display name + code. */
export async function searchPlayer(displayName: string, displayNameCode: number) {
  const encoded = encodeURIComponent(displayName)
  return bungieFetch<
    Array<{
      membershipId: string
      membershipType: number
      displayName: string
    }>
  >(`/User/Search/GlobalName/${encoded}/${displayNameCode}/`)
}

/** Profiles, vault, characters, equipment, inventories, in-game loadouts, and item plugs. */
export const DESTINY_PROFILE_COMPONENTS = [100, 102, 200, 201, 205, 206, 300, 302, 304, 305, 800, 900, 1100] as const

/** Full profile used for in-game loadouts. Component 206 is CharacterLoadouts. Component 102 is the vault. */
export async function getDestinyProfile(membershipType: number, membershipId: string, accessToken?: string) {
  return getPlayerProfile(membershipType, membershipId, [...DESTINY_PROFILE_COMPONENTS], accessToken)
}

/** Profile + characters — requires membershipType + membershipId. */
export async function getPlayerProfile(
  membershipType: number,
  membershipId: string,
  components: number[] = [100, 200],
  accessToken?: string
) {
  const componentQuery = components.join(',')
  return bungieFetch(
    `/Destiny2/${membershipType}/Profile/${membershipId}/?components=${componentQuery}`,
    { accessToken }
  )
}

/** Lifetime account stats (all characters merged). */
export async function getAccountHistoricalStats(membershipType: number, membershipId: string, accessToken?: string) {
  return bungieFetch(`/Destiny2/${membershipType}/Account/${membershipId}/Stats/?groups=1`, { accessToken })
}

/** Raid (4) + dungeon (82) lifetime stats merged across characters (characterId 0). */
export async function getRaidDungeonModeStats(membershipType: number, membershipId: string, accessToken?: string) {
  return bungieFetch(`/Destiny2/${membershipType}/Account/${membershipId}/Character/0/Stats/?modes=4,82&groups=1`, {
    accessToken,
  })
}

/** Global Bungie settings (seal root presentation nodes etc.). */
export async function getCommonSettings() {
  return bungieFetch<{ destiny2CoreSettings?: Record<string, unknown> }>(`/Settings/`)
}

/** Character equipment, character inventories, vault, and in-game saved loadouts. */
export async function getCharacterLoadoutProfile(
  membershipType: number,
  membershipId: string,
  accessToken?: string
) {
  return getDestinyProfile(membershipType, membershipId, accessToken)
}

/** Character equipment + item sockets/stats for live build parsing. */
export async function getCharacterLoadout(
  membershipType: number,
  membershipId: string,
  _characterId: string,
  accessToken?: string
) {
  return getCharacterLoadoutProfile(membershipType, membershipId, accessToken)
}

/** Unique weapon kill stats for one character. */
export async function getUniqueWeaponStats(
  membershipType: number,
  membershipId: string,
  characterId: string,
  accessToken?: string
) {
  return bungieFetch(
    `/Destiny2/${membershipType}/Account/${membershipId}/Character/${characterId}/Stats/UniqueWeapons/`,
    { accessToken }
  )
}

/** Activity history path. `page` walks backward through older clears. */
export function activityHistoryPath(
  membershipType: number,
  membershipId: string,
  characterId: string,
  mode: number,
  count = 25,
  page = 0
): string {
  return `/Destiny2/${membershipType}/Account/${membershipId}/Character/${characterId}/Stats/Activities/?mode=${mode}&count=${count}&page=${page}`
}

/** Activity history for a character. */
export async function getActivityHistory(
  membershipType: number,
  membershipId: string,
  characterId: string,
  mode: number,
  count = 25,
  accessToken?: string,
  page = 0
) {
  return bungieFetch(activityHistoryPath(membershipType, membershipId, characterId, mode, count, page), {
    accessToken,
  })
}

/** Post-game carnage report — core for run verification. */
export async function getPostGameCarnageReport(activityId: string, accessToken?: string) {
  return bungieFetch(`/Destiny2/Stats/PostGameCarnageReport/${activityId}/`, { accessToken })
}

/** Clan info. */
export async function getClan(clanId: string, accessToken?: string) {
  return bungieFetch(`/GroupV2/${clanId}/`, { accessToken })
}

/** Look up a clan by its exact name. groupType 1 is a clan. */
export async function searchClanByName(groupName: string, accessToken?: string) {
  const name = groupName.trim()
  return bungieFetch<{
    detail?: {
      groupId?: string | number
      name?: string
      clanInfo?: { clanCallsign?: string }
    }
  }>(`/GroupV2/Name/${encodeURIComponent(name)}/1/`, { accessToken })
}

/** Clan members (50 per page). Bungie expects currentpage as a query param, not a path segment. */
export async function getClanMembers(clanId: string, page = 1, accessToken?: string) {
  type ClanMembersPage = {
    results?: ClanMemberPresenceRow[]
    hasMore?: boolean
    totalResults?: number
  }

  const attempts = [
    `/GroupV2/${clanId}/Members/?currentpage=${page}`,
    `/GroupV2/${clanId}/Members/?currentPage=${page}`,
    `/GroupV2/${clanId}/Members/${page}/`,
  ]

  let lastError: unknown
  for (const path of attempts) {
    try {
      const res = await bungieFetch<ClanMembersPage>(path, { accessToken })
      if (page === 1 || (res.results?.length ?? 0) > 0) {
        return res
      }
    } catch (error) {
      lastError = error
    }
  }

  if (lastError instanceof Error) throw lastError
  return { results: [], hasMore: false, totalResults: 0 }
}

/** Fetch every clan member page for accurate online presence across large rosters. */
export async function getAllClanMembersWithPresence(
  clanId: string,
  accessToken?: string
): Promise<ClanMemberPresenceRow[]> {
  const all: ClanMemberPresenceRow[] = []
  let page = 1
  let totalResults: number | undefined

  while (page <= 40) {
    const res = await getClanMembers(clanId, page, accessToken)
    const batch = res.results ?? []
    if (batch.length) all.push(...batch)
    totalResults = totalResults ?? res.totalResults

    const pageFull = batch.length >= 50
    const belowTotal = totalResults != null ? all.length < totalResults : pageFull
    const hasMore = Boolean(res.hasMore) || (pageFull && belowTotal)

    if (!batch.length || !hasMore) break
    page += 1
  }

  return all
}

export interface BungieLinkedMembership {
  membershipId?: string
  membershipType?: number
  displayName?: string
  bungieGlobalDisplayName?: string
  bungieGlobalDisplayNameCode?: number
  crossSaveOverride?: number
}

/** Every Destiny membership tied to this id, including the cross-save primary. */
export async function getMembershipsById(membershipId: string, membershipType: number, accessToken?: string) {
  return bungieFetch<{
    destinyMemberships?: BungieLinkedMembership[]
    primaryMembershipId?: string
  }>(`/User/GetMembershipsById/${encodeURIComponent(membershipId)}/${membershipType}/`, { accessToken })
}

/** Groups/clans a member belongs to. filter=0 all, groupType=1 clan. */
export async function getGroupsForMember(
  membershipType: number,
  membershipId: string,
  accessToken?: string
) {
  return bungieFetch<{
    results?: Array<{
      group?: {
        groupId?: string | number
        groupType?: number
        name?: string
        memberCount?: number
        clanInfo?: { clanCallsign?: string }
      }
    }>
  }>(`/GroupV2/User/${membershipType}/${membershipId}/0/1/`, { accessToken })
}

/** Fireteam / group roster for an activity instance (when available). */
export async function getActivityHistoryInstance(
  _membershipType: number,
  _membershipId: string,
  instanceId: string
) {
  return getPostGameCarnageReport(instanceId)
}

/**
 * Equip loadout — requires Bungie OAuth with MoveEquipDestinyItems scope.
 */
export async function transferDestinyItem(
  membershipType: number,
  itemInstanceId: string,
  characterId: string,
  transferToVault: boolean,
  accessToken: string,
  stackSize = 1,
  itemReferenceHash = 0
): Promise<void> {
  await bungieFetch<{ TransferStatus: number }>('/Destiny2/Actions/Items/TransferItems/', {
    method: 'POST',
    accessToken,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      itemReferenceHash,
      stackSize,
      transferToVault,
      itemId: itemInstanceId,
      characterId,
      membershipType,
    }),
  })
}

export async function equipDestinyItems(
  membershipType: number,
  characterId: string,
  itemInstanceIds: string[],
  accessToken: string
): Promise<void> {
  if (!itemInstanceIds.length) return
  await bungieFetch('/Destiny2/Actions/Items/EquipItems/', {
    method: 'POST',
    accessToken,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      itemIds: itemInstanceIds,
      characterId,
      membershipType,
    }),
  })
}

export async function applyMetaBuildToCharacter(
  membershipType: number,
  membershipId: string,
  characterId: string,
  plan: {
    items: Array<{
      itemInstanceId?: string
      location?: 'character' | 'vault' | 'other_character'
      ownerCharacterId?: string
    }>
  },
  accessToken: string
): Promise<{ equipped: number; transferred: number }> {
  let transferred = 0
  let equipped = 0

  for (const item of plan.items) {
    if (!item.itemInstanceId) continue
    if (item.location === 'vault') {
      await transferDestinyItem(membershipType, item.itemInstanceId, characterId, false, accessToken)
      transferred += 1
    } else if (item.location === 'other_character' && item.ownerCharacterId) {
      await transferDestinyItem(
        membershipType,
        item.itemInstanceId,
        item.ownerCharacterId,
        true,
        accessToken
      )
      await transferDestinyItem(membershipType, item.itemInstanceId, characterId, false, accessToken)
      transferred += 2
    }
  }

  const ids = plan.items.map((i) => i.itemInstanceId).filter(Boolean) as string[]
  if (ids.length) {
    await equipDestinyItems(membershipType, characterId, ids, accessToken)
    equipped = ids.length
  }

  return { equipped, transferred }
}

export function bungieMembershipTypeLabel(type: number): string {
  switch (type) {
    case 1:
      return 'xbox'
    case 2:
      return 'playstation'
    case 3:
      return 'steam'
    case 4:
      return 'battle.net'
    case 5:
      return 'stadia'
    case 6:
      return 'epic'
    default:
      return 'unknown'
  }
}

/** Bungie Fireteam platform enum from membership type. */
export function membershipTypeToFireteamPlatform(membershipType: number): number {
  switch (membershipType) {
    case 1:
      return 2
    case 2:
      return 1
    case 3:
      return 4
    case 6:
      return 6
    default:
      return 0
  }
}

export interface BungieFriendRow {
  lastSeenAsMembershipId?: string | number
  lastSeenAsBungieMembershipType?: number
  bungieGlobalDisplayName?: string
  bungieGlobalDisplayNameCode?: number
  onlineStatus?: number
  onlineTitle?: number
  bungieNetUser?: { membershipId?: string | number; displayName?: string }
}

export interface ClanMemberPresenceRow {
  memberType?: number
  isOnline?: boolean
  destinyUserInfo?: {
    membershipId?: string | number
    membershipType?: number
    displayName?: string
    LastSeenDisplayName?: string
    iconPath?: string
    bungieGlobalDisplayName?: string
    bungieGlobalDisplayNameCode?: number
  }
  bungieNetUserInfo?: {
    membershipId?: string | number
    displayName?: string
    iconPath?: string
    bungieGlobalDisplayName?: string
    bungieGlobalDisplayNameCode?: number
  }
}

export async function getBungieFriends(accessToken: string) {
  return bungieFetch<{ friends?: BungieFriendRow[] }>('/Social/Friends/', { accessToken })
}

export async function getClanMembersWithPresence(clanId: string, accessToken?: string) {
  const results = await getAllClanMembersWithPresence(clanId, accessToken)
  return { results, hasMore: false }
}

export async function getMyClanFireteams(
  groupId: string,
  platform: number,
  accessToken: string,
  includeClosed = false,
  page = 0
) {
  return bungieFetch<{
    results?: Array<{ fireteamId?: string | number; id?: string | number; isClosed?: boolean }>
  }>(`/Fireteam/Clan/${groupId}/My/${platform}/${includeClosed}/${page}/`, { accessToken })
}

export interface BungieFireteamSummaryRow {
  fireteamId?: string | number
  title?: string
  ownerMembershipId?: string | number
  playerSlotCount?: number
  availablePlayerSlotCount?: number
  activityType?: number
}

export interface BungieFireteamMemberRow {
  destinyUserInfo?: {
    membershipId?: string | number
    membershipType?: number
    displayName?: string
    iconPath?: string
    bungieGlobalDisplayName?: string
    bungieGlobalDisplayNameCode?: number
  }
}

export async function getAvailableClanFireteams(
  groupId: string,
  platform: number,
  accessToken: string,
  page = 0
) {
  // activityType 0 = all, dateRange 1 = today, slotFilter 0 = any, publicOnly 0 = all
  return bungieFetch<{
    results?: BungieFireteamSummaryRow[]
    hasMore?: boolean
  }>(
    `/Fireteam/Clan/${groupId}/Available/${platform}/0/1/0/0/${page}/`,
    { accessToken }
  )
}

export async function getClanFireteam(
  groupId: string,
  fireteamId: string,
  accessToken: string
) {
  return bungieFetch<{
    summary?: BungieFireteamSummaryRow
    members?: BungieFireteamMemberRow[]
    alternates?: BungieFireteamMemberRow[]
  }>(`/Fireteam/Clan/${groupId}/Summary/${fireteamId}/`, { accessToken })
}

/**
 * Best-effort Bungie.net fireteam platform invite (undocumented endpoint used by bungie.net).
 * Returns ok:false when Bungie does not accept the invite.
 */
export async function sendFireteamPlatformInvite(
  groupId: string,
  fireteamId: string,
  membershipType: number,
  membershipId: string,
  accessToken: string
): Promise<{ ok: boolean; result?: number; message?: string }> {
  const paths = [
    `/Fireteam/Clan/${groupId}/PlatformInvite/${fireteamId}/${membershipType}/${membershipId}/`,
    `/Fireteam/Clan/${groupId}/IndividualInvite/${fireteamId}/${membershipType}/${membershipId}/`,
  ]

  let lastMessage = 'Platform invite unavailable'
  for (const path of paths) {
    try {
      const result = await bungieFetch<number | boolean>(path, {
        method: 'POST',
        accessToken,
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      return { ok: true, result: typeof result === 'number' ? result : undefined }
    } catch (err) {
      lastMessage = err instanceof BungieApiError ? err.message : lastMessage
    }
  }

  return { ok: false, message: lastMessage }
}

export async function checkBungieApiHealth(): Promise<{
  configured: boolean
  reachable: boolean
  message: string
}> {
  if (!destinyApiKey()) {
    return {
      configured: false,
      reachable: false,
      message: 'Bungie sign-in is not ready on this site yet.',
    }
  }
  try {
    await getDestinyManifestHealth()
    return {
      configured: true,
      reachable: true,
      message: 'Bungie API connected.',
    }
  } catch {
    return {
      configured: true,
      reachable: false,
      message: 'Bungie did not answer. Try again in a few minutes.',
    }
  }
}
