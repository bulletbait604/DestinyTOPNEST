import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Leaderboards',
  'Raid, Dungeon, and New Teammates season standings. Leaders can win a Destiny 2 3D print.',
  '/boards'
)

export default function BoardsRoutePage() {
  return <HubScreen view="boards" />
}
