import type { Metadata } from 'next'
import HubScreen from '@/app/components/hub/HubScreen'
import { BRAND_FULL, BRAND_TAGLINE } from '@/lib/destiny/branding'
import { pageMetadata } from '@/lib/destiny/seo'

export const metadata: Metadata = {
  ...pageMetadata(BRAND_FULL, BRAND_TAGLINE, '/'),
  title: { absolute: BRAND_FULL },
}

export default function HomePage() {
  return <HubScreen view="home" />
}
