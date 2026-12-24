import { Button } from '@/components/ui/button'

export default function Page({ open, name, count, total }) {
  return (
    <main>
      <p>Ready? Click: <Button>Go</Button></p>
      <p>Need help? Contact: <Button>Support</Button></p>
      <p>Hi {name}, ready? Start: <Button>Start</Button></p>
      {open ? <br /> : <Button>Open</Button>}
      {count > 0 ? total : <Button>Add</Button>}
      {open ? <b>on</b> : count ? "some" : <Button>Turn on</Button>}
    </main>
  )
}
