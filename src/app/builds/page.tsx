import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Builds',
  'Shared Destiny 2 builds, in-game loadouts, and a side-by-side compare.',
  '/builds'
)

export default function BuildsRoutePage() {
  return <HubScreen view="builds" section="shared" />
}
