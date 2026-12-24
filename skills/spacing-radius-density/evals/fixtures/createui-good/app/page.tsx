export default function Page({ dense }: { dense: string }) {
  return (
    <main data-density="compact" className="p-layout-sm">
      <div className="rounded-component-xl p-component-xs">
        <div className="rounded-component-lg p-component-sm">Nested: 8 + 4 = 12</div>
      </div>
      <div className="rounded-xl p-6">
        <div className="rounded-lg">Gap wider than the outer radius</div>
      </div>
      <Button size="sm">Save</Button>
      <div className="rounded-track-thin p-1">
        <div className="rounded-control-16">A pill outside: no nesting arithmetic</div>
      </div>
      <div className="rounded-surface-lg p-2">
        <div className="rounded-track-thin">A pill inside</div>
      </div>
      <div className="rounded-component-full p-component-xs">
        <div className="rounded-component-lg">A full component outside</div>
      </div>
    </main>
  )
}
