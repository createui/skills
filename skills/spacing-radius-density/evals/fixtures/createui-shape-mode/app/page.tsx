export default function Page() {
  return (
    <main>
      <div className="rounded-surface-md p-1">
        <div className="rounded-surface-md">Default mode: wrong</div>
      </div>
      <section data-shape="pill">
        <div className="rounded-surface-md p-1">
          <div className="rounded-surface-md">Under another mode: manual</div>
        </div>
      </section>
    </main>
  )
}
