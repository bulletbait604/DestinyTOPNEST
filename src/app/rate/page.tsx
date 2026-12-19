import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Vote MVP',
  'Crown one MVP from a run you played, then rank teammates.',
  '/rate'
)

export default function RateRoutePage() {
  return <HubScreen view="rate" />
}
