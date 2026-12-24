// Section and layout tokens are counted apart and the 1px divider is skipped. The raw numbers join the
// component tokens (6, 12, 16), which takes that tier over the limit.
export default function Page() {
  return (
    <main className="flex flex-col gap-section-lg">
      <section className="space-y-section-md gap-px">
        <div className="flex gap-component-sm">a</div>
        <div className="flex gap-component-lg">b</div>
        <div className="flex gap-component-xl">c</div>
        <div className="flex gap-layout-sm gap-1 gap-2 gap-3 gap-4">d</div>
      </section>
    </main>
  )
}
