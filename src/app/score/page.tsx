import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Score a run',
  'Sync verified raid and dungeon clears so they count on the season boards.',
  '/score'
)

export default function ScoreRoutePage() {
  return <HubScreen view="score" />
}
