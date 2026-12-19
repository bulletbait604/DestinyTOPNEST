import { BRAND_FULL, BRAND_LOGO_ALT, BRAND_MARK_PATH } from '@/lib/destiny/branding'

export default function NotFound() {
  return (
    <main className="gh-not-found">
      <section className="gh-card gh-gate">
        <img src={BRAND_MARK_PATH} alt={BRAND_LOGO_ALT} width={72} height={72} />
        <p className="gh-muted">404</p>
        <h1>This page is not in the nest</h1>
        <p className="gh-muted">
          {BRAND_FULL} does not have a page at this address. Head home, or open the season boards.
        </p>
        <div className="gh-actions">
          <a className="gh-btn gh-btn-primary" href="/">
            Home
          </a>
          <a className="gh-btn gh-btn-ghost" href="/boards">
            Leaderboards
          </a>
        </div>
      </section>
    </main>
  )
}
