export default function Page({ dense }: { dense: string }) {
  return (
    <section>
      <div className="rounded-xl p-2">
        <div className="rounded-lg">Only child</div>
      </div>
      <div className="rounded-2xl p-1">
        <img className="rounded-md" alt="" />
        <span>Sibling</span>
      </div>
      <div className="rounded-xl px-2 py-1">
        <div className="rounded-lg">Uneven padding</div>
      </div>
      <div className={dense}>
        <div className="rounded-lg">Parent classes are a variable</div>
      </div>
      <div className={`rounded-xl ${dense}`}>
        <div className="rounded-lg">Built at run time</div>
      </div>
    </section>
  )
}
