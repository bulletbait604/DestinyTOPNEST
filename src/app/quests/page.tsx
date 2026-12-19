import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Weekly and quests',
  'This week’s featured raids and dungeons, weekly goals, and quest search.',
  '/quests'
)

export default function QuestsRoutePage() {
  return <HubScreen view="weekly" />
}
