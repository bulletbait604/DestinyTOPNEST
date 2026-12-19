import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata('Profile', 'Your Guardian, stamps, and season prizes.', '/profile')

export default function ProfileRoutePage() {
  return <HubScreen view="profile" section="guardian" />
}
