import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Clans',
  'Clan standings when two or more clanmates finish a verified clear together.',
  '/clans'
)

export default function ClansRoutePage() {
  return <HubScreen view="community" section="clans" />
}
