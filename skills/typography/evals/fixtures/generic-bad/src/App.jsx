export default function App({ price }) {
  return (
    <div className="text-sm leading-tight">
      <h1>One</h1>
      <h4>Four</h4>
      <span className="text-[17px]">{price.toFixed(2)}</span>
      <Tooltip>
        <span className="truncate">Full text is in the tooltip</span>
      </Tooltip>
    </div>
  )
}
