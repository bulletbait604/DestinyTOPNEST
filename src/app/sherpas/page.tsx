import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Teachers',
  'Sherpas who already cleared the activity and guided someone through a first clear.',
  '/sherpas'
)

export default function SherpasRoutePage() {
  return <HubScreen view="community" section="teachers" />
}
