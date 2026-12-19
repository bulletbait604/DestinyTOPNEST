import { describe, expect, it } from 'vitest'
import { SCORE_TIME_BUDGET_MS } from '@/lib/destiny/syncBatch'

/** Mirrors scoreSelectedRuns budget gating so a long PGCR list returns the rest. */
function takeScoreBatch(
  runs: { instanceId: string }[],
  elapsedMs: number[],
  budgetMs: number
): { scored: string[]; remaining: string[]; hasMore: boolean } {
  const scored: string[] = []
  let spent = 0
  for (let index = 0; index < runs.length; index += 1) {
    if (spent >= budgetMs) {
      return { scored, remaining: runs.slice(index).map((row) => row.instanceId), hasMore: true }
    }
    scored.push(runs[index]!.instanceId)
    spent += elapsedMs[index] ?? 0
  }
  return { scored, remaining: [], hasMore: false }
}

describe('budgeted selected-run scoring', () => {
  it('returns remaining instance ids when scoring runs out of time', () => {
    const runs = [{ instanceId: '1' }, { instanceId: '2' }, { instanceId: '3' }]
    const result = takeScoreBatch(runs, [9_000, 9_000, 9_000], SCORE_TIME_BUDGET_MS)
    expect(result.scored).toEqual(['1', '2'])
    expect(result.remaining).toEqual(['3'])
    expect(result.hasMore).toBe(true)
  })
})
