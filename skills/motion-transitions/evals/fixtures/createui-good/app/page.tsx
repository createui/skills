export default function Page() {
  return (
    <main>
      <a href="#plans" className="transition-[color,opacity] duration-150 ease-out">Plans</a>
      <div className="animate-in fade-in ease-out duration-200 data-[state=closed]:duration-150 motion-reduce:animate-none">Saved</div>
      <span className="animate-spin" aria-hidden="true" />
      {/* transition-all in a comment is not code */}
    </main>
  )
}
