export default function Page({ save }) {
  return (
    <main>
      <div role="button" onClick={save}>role only</div>
      <div role="button" tabIndex={0} onClick={save}>no key handler</div>
      <div tabIndex={0} onClick={save} onKeyDown={save}>no role</div>
      <div tabIndex={1}>first in the order</div>
      <button onClick={save}><svg viewBox="0 0 16 16"><title>Close</title><path d="M0 0h16" /></svg></button>
      <div aria-hidden="true" onClick={save} />
      <input aria-label="A" className="outline-none data-[focus-visible]:outline-2" />
      <input aria-label="B" className="outline-none data-focus-visible:ring-2" />
      <input aria-label="C" className="outline-none group-data-[focus-visible=true]/row:ring-2" />
      <input aria-label="D" className="outline-none data-[state=open]:ring-2" />
    </main>
  )
}
