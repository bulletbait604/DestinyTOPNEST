import { NextRequest, NextResponse } from 'next/server'
import {
  ACTIVITY_LOOT_MANIFEST_VERSION,
  getActivityLootTable,
} from '@/lib/destiny/activityLootTables'

export const dynamic = 'force-dynamic'

/**
 * Manifest loot for one activity. Served from the generated catalog so this
 * stays off /api/destiny/week and does not call Bungie.
 */
export async function GET(req: NextRequest) {
  const activity = req.nextUrl.searchParams.get('activity')?.trim() ?? ''
  if (!activity) {
    return NextResponse.json({ error: 'Missing activity.' }, { status: 400 })
  }

  const table = getActivityLootTable(activity)
  const headers = {
    'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
  }
  if (!table) {
    return NextResponse.json(
      {
        found: false,
        activity,
        manifestVersion: ACTIVITY_LOOT_MANIFEST_VERSION,
        items: [],
        notes: ['Bungie collectible data has no weapon or armor table for this activity.'],
      },
      { status: 404, headers }
    )
  }

  return NextResponse.json({ found: true, activity, ...table }, { headers })
}
