import { describe, expect, it } from 'vitest'
import { BRAND_FULL } from '@/lib/destiny/branding'
import { pageMetadata, PUBLIC_ROUTES, SITE_URL } from '@/lib/destiny/seo'

describe('site metadata', () => {
  it('gives every public route a distinct title and the production host', () => {
    expect(SITE_URL).toBe('https://topnest.app')
    const titles = PUBLIC_ROUTES.map((route) => route.title)
    expect(new Set(titles).size).toBe(titles.length)
    expect(PUBLIC_ROUTES.some((route) => route.path === '/vote')).toBe(false)
    expect(pageMetadata('Leaderboards', 'Season standings.', '/boards').title).toBe('Leaderboards')
    expect(pageMetadata(BRAND_FULL, 'Hub', '/').openGraph?.images).toEqual(
      expect.arrayContaining([expect.objectContaining({ url: '/og.png', width: 1200, height: 630 })])
    )
  })
})
