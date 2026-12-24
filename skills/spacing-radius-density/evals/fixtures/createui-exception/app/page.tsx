export default function Page({ dense }: { dense: string }) {
  return (
    <main>
      {/* design-allow: spacing/arbitrary-value third-party: embed needs its exact height */}
      <div className="p-[13px]">Embed</div>
      {/* design-allow: radius/nested-mismatch brand-asset: */}
      <p>Empty note above is invalid</p>
    </main>
  )
}
