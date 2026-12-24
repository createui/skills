export default function Page({ name, total }) {
  return (
    <main className="max-w-2xl">
      <h1 className="text-heading-h2 text-strongest">Invoices</h1>
      <p className="text-paragraph-md text-body">You’re on the Team plan.</p>
      <h2 className="text-heading-h5 text-strongest">Summary</h2>
      <p className="truncate text-body-sm" title={name}>
        {name}
      </p>
      <table className="tabular-nums">
        <tbody>
          <tr>
            <td className="text-body-sm">{total.toFixed(2)}</td>
          </tr>
        </tbody>
      </table>
      <span className="text-numeric-xl font-numeric md:text-heading-h4">$4,299</span>
    </main>
  )
}
