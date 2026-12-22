export default function Page({ save, rest }) {
  return (
    <main>
      <img src="/a.png" />
      <Button iconOnly leading={<RiAddLine />} />
      <Button iconOnly><RiDeleteBinLine /></Button>
      <button onClick={save}>
        <svg viewBox="0 0 16 16"><path d="M0 0h16" /></svg>
      </button>
      <a href="/x"><RiArrowRightLine /></a>
      <TooltipTrigger asChild><Button iconOnly leading={<RiDeleteBinLine />} /></TooltipTrigger>
      <TooltipTrigger asChild><Button leading={<RiAddLine />} /></TooltipTrigger>
      <Named asChild aria-label="Close"><button /></Named>
      <Spread asChild {...rest}><button /></Spread>
    </main>
  )
}
