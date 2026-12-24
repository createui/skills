export default async function Page() {
  const posts = await fetch('https://example.com/posts').then((r) => r.json())
  return posts.length ? <ul>{posts.map((p) => <li key={p.id}>{p.title}</li>)}</ul> : <EmptyState />
}
