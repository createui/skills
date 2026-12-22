export default function Page({ save, rest }) {
  return (
    <main>
      <div onClick={save} className="cursor-pointer">Open</div>
      <span role="button" tabIndex={0} onClick={save} onKeyDown={save}>ok</span>
      <div tabIndex={3}>jump</div>
      <input aria-label="Search" className="focus:outline-none" />
    </main>
  )
}
