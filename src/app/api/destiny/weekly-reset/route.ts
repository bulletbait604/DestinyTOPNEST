import { NextResponse } from 'next/server'
import { refreshLiveWeeklyRotationBounded } from '@/lib/destiny/bungieWeekly'
import { cacheControlUntilWeeklyReset, getWeeklyResetState } from '@/lib/destiny/weeklyRotation'

/**
 * Public weekly rotation. Featured raids and dungeons come from Destiny2/Milestones,
 * then a scraped weekly reset post cached in Mongo, then the static calendar.
 * The CDN entry expires at the next Tuesday 17:00 UTC reset.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function GET() {
  const now = new Date()
  try {
    await refreshLiveWeeklyRotationBounded(now)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error'
    console.warn('[weekly-reset] rotation refresh failed:', message)
  }
  const state = getWeeklyResetState(now)
  const res = NextResponse.json(state)
  const live = state.rotationSource === 'bungie' || state.rotationSource === 'web' || state.rotationSource === 'mixed'
  res.headers.set(
    'Cache-Control',
    live
      ? cacheControlUntilWeeklyReset(now, { scope: 'public', maxAge: 60, staleWhileRevalidate: 60 })
      : 'public, max-age=0, s-maxage=15, stale-while-revalidate=15'
  )
  return res
}
