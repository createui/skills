export default function Page() {
  return (
    <main>
      <div className="rounded-surface-md p-1">
        <div className="rounded-surface-md">Same role inside: wrong</div>
      </div>
      <div className="rounded-(--shape-outer) p-(--shape-inset) [--shape-inset:4px] [--shape-outer:var(--radius-control-40)]">
        <div className="rounded-inner">Derived: fine</div>
      </div>
      <div className="rounded-surface-lg p-4">
        <button className="rounded-control-40 h-10">More than 12px of padding: keeps its own corner</button>
      </div>
      <div className="rounded-5xl p-2">
        <div className="rounded-5xl">48px outer</div>
      </div>
    </main>
  )
}
