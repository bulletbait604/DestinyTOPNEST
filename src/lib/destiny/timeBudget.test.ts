import { describe, expect, it } from 'vitest'
import { LOOKUP_TIME_BUDGET_MS, SCORE_TIME_BUDGET_MS, SYNC_TIME_BUDGET_MS } from '@/lib/destiny/syncBatch'
import { createTimeBudget, isOverBudget, remainingBudgetMs, shouldStopForBudget } from '@/lib/destiny/timeBudget'

describe('serverless time budgets', () => {
  it('keeps sync, lookup, and scoring under the browser and Vercel limits', () => {
    expect(SYNC_TIME_BUDGET_MS).toBeLessThan(25_000)
    expect(LOOKUP_TIME_BUDGET_MS).toBeLessThan(25_000)
    expect(SCORE_TIME_BUDGET_MS).toBeLessThan(25_000)
    expect(SYNC_TIME_BUDGET_MS).toBeLessThan(60_000)
  })

  it('reports remaining time and stops before the budget is fully spent', () => {
    const budget = createTimeBudget(1_000, 5_000)
    expect(remainingBudgetMs(budget, 5_200)).toBe(800)
    expect(isOverBudget(budget, 5_999)).toBe(false)
    expect(isOverBudget(budget, 6_000)).toBe(true)
    expect(shouldStopForBudget(budget, 250, 5_800)).toBe(true)
  })
})
