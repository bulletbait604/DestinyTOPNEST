import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Prize rules',
  'Season dates, New Bonds scoring, raid and dungeon leaderboards, and prize eligibility.',
  '/rules'
)

export default function RulesPage() {
  return <HubScreen view="profile" section="prizes" />
}
