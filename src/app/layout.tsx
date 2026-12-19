import type { Metadata, Viewport } from 'next'
import { BRAND_FULL, BRAND_TAGLINE, SITE_URL } from '@/lib/destiny/branding'
import { OG_IMAGE } from '@/lib/destiny/seo'
import './globals.css'
import './theme-nest.css'
import './director.css'
import './ios.css'
import './director-panels.css'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: BRAND_FULL,
    template: `%s · ${BRAND_FULL}`,
  },
  description: BRAND_TAGLINE,
  applicationName: BRAND_FULL,
  alternates: { canonical: '/' },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: [{ url: '/apple-icon.png', type: 'image/png', sizes: '180x180' }],
    shortcut: ['/favicon.ico'],
  },
  openGraph: {
    title: BRAND_FULL,
    description: BRAND_TAGLINE,
    url: '/',
    siteName: BRAND_FULL,
    type: 'website',
    locale: 'en_US',
    images: [OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: BRAND_FULL,
    description: BRAND_TAGLINE,
    images: [OG_IMAGE.url],
  },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f2f7' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
