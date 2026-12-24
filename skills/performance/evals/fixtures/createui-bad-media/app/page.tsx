export default function Page() {
  return (
    <main>
      <link rel="preload" as="font" href="/brand.woff2" />
      <img src="/h.png" alt="" className="hidden md:block" />
      <img src="/w.png" alt="" width="100%" height="auto" />
      <img src="/hero.png" alt="Dashboard" className="h-auto w-full" />
      <img src="/team.png" alt="Team" className="w-full md:h-64" />
      <video src="/demo.mp4" controls style={{ height: "auto" }} />
      <iframe src="https://example.invalid/embed" title="Map" />
      {/* design-allow: performance/media-dimensions third-party: the badge host sends no size */}
      <img src="https://example.invalid/badge.svg" alt="Build status" />
    </main>
  )
}
