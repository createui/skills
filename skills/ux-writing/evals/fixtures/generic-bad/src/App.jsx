export default function App() {
  const ask = () => window.confirm('Are you sure?')
  return (
    <div>
      <button onClick={ask}>OK</button>
      <a href="/x">here</a>
      <div role="alert">Unknown error</div>
    </div>
  )
}
