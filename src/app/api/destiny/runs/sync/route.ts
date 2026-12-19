import { NextRequest, NextResponse } from 'next/server'
import { verifyAuth } from '@/lib/auth/verifyAuth'
import { destinyAuthHandler } from '@/lib/destiny/apiHandler'
import { getDestinyUserBySiteUserId } from '@/lib/destiny/destinyUserStore'
import { invalidateOverviewCache } from '@/lib/destiny/overviewCache'
import { syncRunsForUser } from '@/lib/destiny/runIngestion'
import { syncHistoryDepth } from '@/lib/destiny/runLookup'
import { SYNC_NEW_PGCR_LIMIT, SYNC_TIME_BUDGET_MS, parseSyncCursor } from '@/lib/destiny/syncBatch'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: NextRequest) {
  return destinyAuthHandler(req, async () => {
    const authUser = await verifyAuth(req)
    const siteUserId = authUser.username.toLowerCase()
    const stored = await getDestinyUserBySiteUserId(siteUserId)

    if (!stored?.oauth) {
      return NextResponse.json(
        { error: 'Connect your Bungie account from Overview first.' },
        { status: 400 }
      )
    }

    let body: { includePrevious?: boolean; pages?: number; cursor?: unknown } = {}
    try {
      body = (await req.json()) as { includePrevious?: boolean; pages?: number; cursor?: unknown }
    } catch {
      body = {}
    }
    const depth = syncHistoryDepth({
      includePrevious: Boolean(body.includePrevious),
      pages: body.pages,
    })

    try {
      const result = await syncRunsForUser(stored, {
        ...depth,
        cursor: parseSyncCursor(body.cursor),
        maxNewImports: SYNC_NEW_PGCR_LIMIT,
        timeBudgetMs: SYNC_TIME_BUDGET_MS,
      })
      if (result.synced > 0 || result.imported > 0) {
        invalidateOverviewCache()
      }
      const caughtUp = `Synced ${result.synced} run(s) · ${result.builds} build(s) captured${result.imported ? ` · ${result.imported} new` : ''}.`
      return NextResponse.json({
        ok: true,
        synced: result.synced,
        imported: result.imported,
        flagged: result.flagged,
        skipped: result.skipped,
        builds: result.builds,
        newRuns: result.newRuns,
        hasMore: result.hasMore,
        cursor: result.cursor,
        message: result.hasMore ? `${caughtUp} More runs are still catching up.` : caughtUp,
      })
    } catch (error) {
      console.error('[destiny/runs/sync]', error)
      return NextResponse.json({ error: 'Run sync failed. Try again in a few minutes.' }, { status: 502 })
    }
  })
}
