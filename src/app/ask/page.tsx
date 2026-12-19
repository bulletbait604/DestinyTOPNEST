import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Ask Destiny AI',
  'Current step-by-step Destiny 2 answers for raids, dungeons, and weekly activities.',
  '/ask'
)

export default function AskPage() {
  return <HubScreen view="ask" />
}
