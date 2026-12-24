export default function Page() {
  return (
    <main className="flex flex-col gap-layout-sm">
      <section className="space-y-section-md">
        <div className="flex gap-component-xs">a</div>
        <div className="flex gap-component-sm">b</div>
        <div className="flex gap-3">
          <div className="flex gap-x-component-md">c</div>
        </div>
        <div className="flex gap-component-lg">d</div>
        <div className="flex gap-component-xl">e</div>
        <div className="flex gap-component-md gap-px">f</div>
      </section>
    </main>
  )
}
