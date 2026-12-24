export function toggle() {
  document.documentElement.classList.toggle("dark")
}

export default function App() {
  return <main className="bg-[var(--bg)] dark:opacity-90">App</main>
}
