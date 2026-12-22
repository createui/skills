export default function Page() {
  return (
    <main className="bg-static text-body">
      <h1 className="text-strongest">Billing</h1>
      <p className="bg-weak text-subtle">Next invoice in 3 days.</p>
      <div className="bg-primary-solid text-on-strong-solid dark:text-on-base-solid">Upgrade</div>
      <p className="disabled:text-disabled-text text-body">Saved</p>
    </main>
  )
}
