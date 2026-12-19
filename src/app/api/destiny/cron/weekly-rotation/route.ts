import { timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { refreshLiveWeeklyRotation } from '@/lib/destiny/bungieWeekly'
import { cronSecret } from '@/lib/destiny/env'
import { getWeeklyResetState } from '@/lib/destiny/weeklyRotation'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Vercel cron — Tuesday 17:10 UTC, ten minutes after the weekly reset.
 * Pulls Destiny2/Milestones, then a weekly reset post, and caches the pair in Mongo.
 * Set CRON_SECRET and send Authorization: Bearer <CRON_SECRET>.
 */
export async function GET(req: NextRequest) {
  const secret = cronSecret()
  const auth = req.headers.get('authorization')
  if (!secret) {
    return NextResponse.json({ error: 'This scheduled job is not ready.' }, { status: 503 })
  }
  if (!auth || !safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()
  try {
    await refreshLiveWeeklyRotation(now)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error'
    console.warn('[weekly] cron refresh failed:', message)
  }
  const state = getWeeklyResetState(now)
  if (state.rotationSource === 'schedule') {
    console.warn('[weekly] cron finished on the backup calendar', state.weekStart)
  } else {
    console.info('[weekly] cron cached', state.rotationSource, 'rotation for', state.weekStart)
  }
  return NextResponse.json({
    weekStart: state.weekStart,
    rotationSource: state.rotationSource,
    featuredRaids: state.featuredRaids.map((raid) => raid.name),
    featuredDungeons: state.featuredDungeons.map((dungeon) => dungeon.name),
    pantheon: state.pantheon ?? null,
    nightfall: state.nightfall ?? null,
  })
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}
