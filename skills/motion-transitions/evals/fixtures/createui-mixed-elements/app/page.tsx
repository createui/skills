export default function Page() {
  return (
    <main>
      <div className="transition-transform duration-200 motion-reduce:transition-none">Guarded</div>
      <div className="transition-transform duration-200">Unguarded</div>
      <div className="transition-opacity duration-(--duration-slower)">Slow fade</div>
      <div className="transition-opacity duration-(--duration-base)">Fade</div>
      <button className="transition-transform active:scale-(--motion-press-scale)">Press</button>
      <button className="transition-transform hover:scale-105">Grow</button>
      <button className="transition-transform active:scale-(--motion-press-scale) hover:scale-105">Press and grow</button>
      <div className="transition-transform scale-(--motion-scale-from) data-[state=open]:scale-100">Enter</div>
      <div className="animate-bounce active:scale-(--motion-press-scale)">Bounce</div>
    </main>
  )
}
