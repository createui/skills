export function Tags({ tags, names, ids, query }) {
  const isEmpty = query === ''
  if (isEmpty(names) || ids.isEmpty) return <p>Nothing yet</p>
  return (
    <div>
      {tags.map((t) => <span key={t}>{t}</span>)}
      {names.map((n) => <span key={n}>{n}</span>)}
      {ids.map((i) => <span key={i}>{i}</span>)}
    </div>
  )
}
