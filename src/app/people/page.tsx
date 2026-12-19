import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Community',
  'Find players, teachers who guided a first clear, and clan standings.',
  '/people'
)

export default function PeopleRoutePage() {
  return <HubScreen view="community" section="players" />
}
