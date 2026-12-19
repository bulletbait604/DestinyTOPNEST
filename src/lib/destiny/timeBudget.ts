/** Wall-clock budget helpers for serverless run sync, lookup, and scoring. */

export type TimeBudget = {
  startedAt: number
  budgetMs: number
}

export function createTimeBudget(budgetMs: number, startedAt = Date.now()): TimeBudget {
  return { startedAt, budgetMs }
}

export function elapsedMs(budget: TimeBudget, now = Date.now()): number {
  return now - budget.startedAt
}

export function remainingBudgetMs(budget: TimeBudget, now = Date.now()): number {
  if (!Number.isFinite(budget.budgetMs)) return Number.POSITIVE_INFINITY
  return budget.budgetMs - elapsedMs(budget, now)
}

export function isOverBudget(budget: TimeBudget, now = Date.now()): boolean {
  if (!Number.isFinite(budget.budgetMs)) return false
  return remainingBudgetMs(budget, now) <= 0
}

/** Leave a small cushion so the handler can still serialize a partial response. */
export function shouldStopForBudget(budget: TimeBudget, cushionMs = 250, now = Date.now()): boolean {
  if (!Number.isFinite(budget.budgetMs)) return false
  return remainingBudgetMs(budget, now) <= cushionMs
}
