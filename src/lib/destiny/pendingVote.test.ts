import { describe, expect, it } from 'vitest'
import { pendingVoteFromSearch, pendingVoteReturnPath, resetPendingVoteForTests, consumePendingVote } from '@/lib/destiny/pendingVote'

describe('pending vote replay', () => {
  it('keeps a rank tag and an MVP pick in the Bungie return path', () => {
    const tagPath = pendingVoteReturnPath({
      kind: 'tag',
      membershipId: '222',
      displayName: 'Ada-1',
      runId: 'run-1',
      tag: 'useless',
      enable: true,
    })
    expect(pendingVoteFromSearch(tagPath.split('?')[1] ?? '')).toEqual({
      kind: 'tag',
      membershipId: '222',
      displayName: 'Ada-1',
      runId: 'run-1',
      tag: 'useless',
      enable: true,
    })

    const offPath = pendingVoteReturnPath({
      kind: 'tag',
      membershipId: '222',
      displayName: 'Ada-1',
      tag: 'new_light',
      enable: false,
    })
    expect(pendingVoteFromSearch(offPath.split('?')[1] ?? '')?.kind).toBe('tag')
    expect(pendingVoteFromSearch(offPath.split('?')[1] ?? '')).toMatchObject({ enable: false, tag: 'new_light' })

    const mvpPath = pendingVoteReturnPath({
      kind: 'mvp',
      membershipId: '333',
      displayName: 'Banshee',
      runId: 'run-9',
    })
    expect(pendingVoteFromSearch(mvpPath.split('?')[1] ?? '')).toEqual({
      kind: 'mvp',
      membershipId: '333',
      displayName: 'Banshee',
      runId: 'run-9',
    })
  })

  it('ignores a return path that is not a vote', () => {
    expect(pendingVoteFromSearch('q=Ada')).toBeNull()
    expect(pendingVoteFromSearch('guardian=nope&tag=useless')).toBeNull()
    expect(pendingVoteFromSearch('guardian=222&tag=mvp')).toBeNull()
  })

  it('consumes the same pick only once', () => {
    resetPendingVoteForTests()
    const search = 'guardian=222&q=Ada&tag=chill&on=1'
    expect(consumePendingVote(search)?.kind).toBe('tag')
    expect(consumePendingVote(search)).toBeNull()
  })
})
