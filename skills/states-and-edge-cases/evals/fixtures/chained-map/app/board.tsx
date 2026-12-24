const LABELS = { open: 'Open', done: 'Done' }

export function Board({ tasks, totals, members, notes, groups }) {
  if (Object.keys(groups).length === 0) return <p>No groups</p>
  return (
    <div>
      {tasks?.filter((t) => isOpen(t.id)).slice(0, 10).map((t) => <p key={t.id}>{t.name}</p>)}
      {Object.entries(totals ?? {}).map(([k, v]) => <p key={k}>{v}</p>)}
      {[...members]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((m) => <p key={m.id}>{m.name}</p>)}
      {Object.values(notes).filter(Boolean).map((n) => <p key={n}>{n}</p>)}
      {Object.keys(LABELS).map((k) => <p key={k}>{LABELS[k]}</p>)}
      {Object.entries(groups).map(([k]) => <p key={k}>{k}</p>)}
    </div>
  )
}
