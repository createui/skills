export default function Page() {
  return (
    <main>
      <aside className="transition-all duration-500">Menu</aside>
      <div className="transition-[width,opacity] duration-200">Panel</div>
      <div className="animate-in fade-in ease-in duration-200 data-[state=closed]:duration-300">Saved</div>
      <span className="size-2 animate-pulse" />
      {/* design-allow: motion/duration-range brand-asset: intro of the brand mark */}
      <div className="duration-700">Mark</div>
    </main>
  )
}
