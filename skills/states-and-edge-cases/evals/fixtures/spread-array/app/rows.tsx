export function Rows({ rows }) {
  const copy = [...rows]
  const tabs = ['all', ...rows]
  return (
    <ul>
      {copy.map((r) => <li key={r}>{r}</li>)}
      {tabs.map((t) => <li key={t}>{t}</li>)}
    </ul>
  )
}
