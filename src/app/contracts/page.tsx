import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Weekly goals',
  'Three goals that reset Tuesday. They do not change board points.',
  '/contracts'
)

export default function ContractsRoutePage() {
  return <HubScreen view="weekly" />
}
