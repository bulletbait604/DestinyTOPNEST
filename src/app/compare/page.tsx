import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Compare builds',
  'Compare two Destiny 2 builds side by side.',
  '/compare'
)

export default function CompareRoutePage() {
  return <HubScreen view="builds" section="compare" />
}
