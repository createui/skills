export default function Page() {
  return (
    <main>
      <div role="tablist">
        <button onClick={() => {}}>Overview</button>
      </div>
      <div role="switch" aria-checked="true" />
      <select name="plan">
        <option>Free</option>
      </select>
      <table>
        <tbody />
      </table>
      <input type="checkbox" />
      <input type="hidden" name="csrf" />
    </main>
  )
}
