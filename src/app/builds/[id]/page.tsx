import type { Metadata } from 'next'
import CommunityBuildPage from '@/app/components/destiny/community/CommunityBuildPage'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = pageMetadata(
  'Build',
  'A shared Destiny 2 build on Destiny\'s Top Nest.',
  '/builds'
)

export default function BuildPage({ params }: { params: { id: string } }) {
  return <CommunityBuildPage buildId={params.id} />
}
