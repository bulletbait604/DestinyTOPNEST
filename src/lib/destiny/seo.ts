import type { Metadata } from 'next'
import { BRAND_FULL, BRAND_TAGLINE, SITE_URL } from '@/lib/destiny/branding'

export { SITE_URL }

export const OG_IMAGE = {
  url: '/og.png',
  width: 1200,
  height: 630,
  alt: "Destiny's Top Nest — Guardian Hub for raids, dungeons, and weekly clears",
} as const

export const PUBLIC_ROUTES: { path: string; title: string; description: string; changeFrequency: 'daily' | 'weekly' | 'monthly'; priority: number }[] = [
  {
    path: '/',
    title: BRAND_FULL,
    description: BRAND_TAGLINE,
    changeFrequency: 'daily',
    priority: 1,
  },
  {
    path: '/score',
    title: 'Score a run',
    description: 'Sync verified raid and dungeon clears so they count on the season boards.',
    changeFrequency: 'daily',
    priority: 0.8,
  },
  {
    path: '/rate',
    title: 'Vote MVP',
    description: 'Crown one MVP from a run you played, then rank teammates.',
    changeFrequency: 'daily',
    priority: 0.8,
  },
  {
    path: '/boards',
    title: 'Leaderboards',
    description: 'Raid, Dungeon, and New Teammates season standings. Leaders can win a Destiny 2 3D print.',
    changeFrequency: 'daily',
    priority: 0.9,
  },
  {
    path: '/ask',
    title: 'Ask Destiny AI',
    description: 'Current step-by-step Destiny 2 answers for raids, dungeons, and weekly activities.',
    changeFrequency: 'weekly',
    priority: 0.7,
  },
  {
    path: '/builds',
    title: 'Builds',
    description: 'Shared Destiny 2 builds, in-game loadouts, and a side-by-side compare.',
    changeFrequency: 'daily',
    priority: 0.7,
  },
  {
    path: '/compare',
    title: 'Compare builds',
    description: 'Compare two Destiny 2 builds side by side.',
    changeFrequency: 'weekly',
    priority: 0.5,
  },
  {
    path: '/people',
    title: 'Community',
    description: 'Find players, teachers who guided a first clear, and clan standings.',
    changeFrequency: 'daily',
    priority: 0.7,
  },
  {
    path: '/sherpas',
    title: 'Teachers',
    description: 'Sherpas who already cleared the activity and guided someone through a first clear.',
    changeFrequency: 'daily',
    priority: 0.7,
  },
  {
    path: '/clans',
    title: 'Clans',
    description: 'Clan standings when two or more clanmates finish a verified clear together.',
    changeFrequency: 'daily',
    priority: 0.6,
  },
  {
    path: '/quests',
    title: 'Weekly and quests',
    description: 'This week’s featured raids and dungeons, weekly goals, and quest search.',
    changeFrequency: 'daily',
    priority: 0.7,
  },
  {
    path: '/contracts',
    title: 'Weekly goals',
    description: 'Three goals that reset Tuesday. They do not change board points.',
    changeFrequency: 'weekly',
    priority: 0.5,
  },
  {
    path: '/profile',
    title: 'Profile',
    description: 'Your Guardian, stamps, and season prizes.',
    changeFrequency: 'weekly',
    priority: 0.5,
  },
  {
    path: '/passport',
    title: 'Passport',
    description: 'Stamps for verified raid and dungeon clears.',
    changeFrequency: 'weekly',
    priority: 0.5,
  },
  {
    path: '/rules',
    title: 'Prize rules',
    description: 'Season dates, scoring, leaderboards, and prize eligibility.',
    changeFrequency: 'monthly',
    priority: 0.6,
  },
]

export function pageMetadata(title: string, description: string, path = '/'): Metadata {
  const fullTitle = title === BRAND_FULL ? BRAND_FULL : `${title} · ${BRAND_FULL}`
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: fullTitle,
      description,
      url: path,
      siteName: BRAND_FULL,
      type: 'website',
      images: [OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: [OG_IMAGE.url],
    },
  }
}
