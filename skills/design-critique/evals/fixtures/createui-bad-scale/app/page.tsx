export default function Page() {
  return (
    <main className="flex flex-col gap-8">
      <h1 className="text-body-lg font-bold">Overview</h1>
      <h2 className="text-heading-h2">Traffic</h2>
      <section className="space-y-6">
        <p className="text-paragraph-md font-medium">Visitors</p>
        <p className="text-numeric-xl font-semibold">1,204</p>
        <p className="text-body-sm font-normal">this week</p>
        <p className="text-ui-caption-xs">updated today</p>
      </section>
      <div className="flex gap-3">
        <div className="flex gap-1">
          <span className="text-body-md">a</span>
        </div>
        <div className="flex gap-10">b</div>
      </div>
    </main>
  )
}
