import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Passport',
  'Stamps for verified raid and dungeon clears.',
  '/passport'
)

export default function PassportRoutePage() {
  return <HubScreen view="profile" section="passport" />
}
