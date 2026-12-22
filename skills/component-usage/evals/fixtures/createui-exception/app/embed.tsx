export function Embed() {
  return (
    <div>
      {/* design-allow: component/hand-rolled third-party: vendor widget needs its own markup */}
      <button className="vendor-btn">Pay</button>
      {/* design-allow: component/hand-rolled legacy-migration: nothing below needs it */}
      <p>No raw element here</p>
      {/* design-allow: component/hand-rolled because-i-said-so: not a valid code */}
      <select />
    </div>
  )
}
