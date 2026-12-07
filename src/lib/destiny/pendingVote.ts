import { isBungieMembershipId, RATE_TAGS, type RateTag } from '@/lib/destiny/quickRate'

export const PENDING_VOTE_KEY = 'topnest:pending-vote'

export type PendingVote =
  | { kind: 'mvp'; runId: string; membershipId: string; displayName: string }
  | { kind: 'tag'; membershipId: string; displayName: string; runId?: string; tag: RateTag; enable: boolean }

function cleanName(value: string | null): string {
  const name = (value ?? '').trim().slice(0, 80)
  return name || 'Guardian'
}

function isRateTag(value: string | null): value is RateTag {
  return Boolean(value && (RATE_TAGS as readonly string[]).includes(value))
}

export function pendingVoteReturnPath(vote: PendingVote): string {
  const params = new URLSearchParams()
  params.set('guardian', vote.membershipId)
  params.set('q', vote.displayName)
  if (vote.runId) params.set('run', vote.runId)
  if (vote.kind === 'mvp') params.set('mvp', '1')
  if (vote.kind === 'tag') {
    params.set('tag', vote.tag)
    params.set('on', vote.enable ? '1' : '0')
  }
  return `/rate?${params.toString()}`
}

export function pendingVoteFromSearch(search: string): PendingVote | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const membershipId = params.get('guardian')?.trim() ?? ''
  if (!isBungieMembershipId(membershipId)) return null
  const displayName = cleanName(params.get('q'))
  const runId = params.get('run')?.trim() || undefined
  if (params.get('mvp') === '1' && runId) {
    return { kind: 'mvp', runId, membershipId, displayName }
  }
  const tag = params.get('tag')
  if (isRateTag(tag)) {
    return { kind: 'tag', membershipId, displayName, runId, tag, enable: params.get('on') !== '0' }
  }
  return null
}

export function rememberPendingVote(vote: PendingVote): void {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.setItem(PENDING_VOTE_KEY, JSON.stringify(vote))
  } catch {
    /* private mode */
  }
}

export function readStoredPendingVote(): PendingVote | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(PENDING_VOTE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PendingVote
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.kind === 'mvp' && parsed.runId && isBungieMembershipId(parsed.membershipId)) return parsed
    if (parsed.kind === 'tag' && isRateTag(parsed.tag) && isBungieMembershipId(parsed.membershipId)) return parsed
    return null
  } catch {
    return null
  }
}

export function clearStoredPendingVote(): void {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.removeItem(PENDING_VOTE_KEY)
  } catch {
    /* private mode */
  }
}

let consumedKey = ''

/** Read a pending pick once so a remount does not send it twice. */
export function consumePendingVote(search: string): PendingVote | null {
  const vote = pendingVoteFromSearch(search) ?? readStoredPendingVote()
  if (!vote) return null
  const key = JSON.stringify(vote)
  if (consumedKey === key) return null
  consumedKey = key
  clearStoredPendingVote()
  return vote
}

export function resetPendingVoteForTests(): void {
  consumedKey = ''
}
