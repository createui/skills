const LINKS = ['a', 'b']
export function Nav({ tags }) {
  return <div>{LINKS.map((l) => <a key={l}>{l}</a>)}{tags.map((t) => <span key={t}>{t}</span>)}</div>
}
