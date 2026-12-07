import { describe, expect, it } from 'vitest'
import { activityArtUrl } from '@/lib/destiny/activityIconPaths'

describe('activity art', () => {
  it('uses a cached Bungie manifest image when one is present', () => {
    expect(
      activityArtUrl('Vault of Glass', 'https://www.bungie.net/img/destiny_content/pgcr/vault_of_glass.jpg')
    ).toBe('https://www.bungie.net/img/destiny_content/pgcr/vault_of_glass.jpg')
  })

  it('falls back to the official catalog image for a known raid', () => {
    expect(activityArtUrl('Deep Stone Crypt')).toBe(
      'https://www.bungie.net/img/destiny_content/pgcr/europa-raid-deep-stone-crypt.jpg'
    )
  })

  it('ignores a non-Bungie address and uses the catalog instead', () => {
    expect(activityArtUrl('Vault of Glass', 'https://example.com/fan-art.jpg')).toBe(
      'https://www.bungie.net/img/destiny_content/pgcr/vault_of_glass.jpg'
    )
  })

  it('returns nothing when the activity has no official art', () => {
    expect(activityArtUrl('Not A Real Raid')).toBeUndefined()
  })
})