import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ActivityLootDialogView } from '@/app/components/hub/ActivityLootDialog'
import { getActivityLootTable } from '@/lib/destiny/activityLootTables'

describe('activity loot dialog', () => {
  it('renders a featured popup with icons, names, types, and a close button', () => {
    const table = getActivityLootTable('Vault of Glass')
    expect(table).toBeTruthy()
    const html = renderToStaticMarkup(
      createElement(ActivityLootDialogView, {
        name: 'Vault of Glass',
        kindLabel: 'Raid',
        iconUrl: 'https://www.bungie.net/img/destiny_content/pgcr/vault_of_glass.jpg',
        featured: true,
        status: 'ready',
        items: table!.items,
        notes: table!.notes,
        featuredLabel: table!.featuredLabel,
        onClose: () => undefined,
      })
    )
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('Close loot')
    expect(html).toContain('Vault of Glass')
    expect(html).toContain('Featured this week')
    expect(html).toContain('Fatebringer')
    expect(html).toContain('Legendary · Kinetic Hand Cannon')
    expect(html).toContain('Vex Mythoclast')
    expect(html).toContain('Confluxes')
    expect(html).toContain('Templar')
    expect(html).toContain('Atheon')
    expect(html).toContain('Rare drop from Atheon')
    expect(html).toContain('https://www.bungie.net/common/destiny2_content/icons/')
  })
})
