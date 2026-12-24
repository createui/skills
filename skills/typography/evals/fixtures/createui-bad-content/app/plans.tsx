export function Plans({ name, total, description }) {
  return (
    <section>
      <h2 className="text-heading-h4">Don't miss the "Pro" plan...</h2>
      <p className="line-clamp-2 text-body-sm">{description}</p>
      <p className="truncate text-body-sm">{name}</p>
      <table>
        <tbody>
          <tr>
            <td>{total.toLocaleString()}</td>
          </tr>
        </tbody>
      </table>
      <span className="text-numeric-lg">$4,299</span>
      <input placeholder="Search..." aria-label="Search" />
      <p>Fast &mdash; and simple</p>
      <code>const a = 'x'</code>
    </section>
  )
}
