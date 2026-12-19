'use client'

import { use } from 'react'
import CommunityBuildPage from '@/app/components/destiny/community/CommunityBuildPage'

export default function BuildPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <CommunityBuildPage buildId={id} />
}
