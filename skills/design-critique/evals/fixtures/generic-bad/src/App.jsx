import { Button } from './components/ui/button'

export default function App() {
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-xl">Settings</h1>
      <h2 className="text-3xl">Profile</h2>
      <Button>Save</Button>
      <Button variant="default">Publish</Button>
      <Button variant="ghost">Discard</Button>
    </main>
  )
}
