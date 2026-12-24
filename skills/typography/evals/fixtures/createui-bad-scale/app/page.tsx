export default function Page() {
  return (
    <main>
      <h1 className="text-[40px] leading-[1.2] tracking-[-1.5px]">Title</h1>
      <h1 className="text-heading-xl">Second title</h1>
      <h3 className="text-2xl md:leading-tight">Skipped level</h3>
      <p style={{ fontSize: 13, lineHeight: '18px' }} className="text-body-md">
        Note
      </p>
      {/* design-allow: typography/raw-size third-party: embed needs this size */}
      <div className="text-[13px]">Widget</div>
    </main>
  )
}
