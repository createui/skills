import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

function Local() {
  const Chip = (p: { size: string }) => null
  return <Chip size="huge" />
}

export default function Page({ v }: { v: "primary" }) {
  return (
    <>
      <Button variant="outline">Outline</Button>
      <Button variant="primary" size="xl">
        Big
      </Button>
      <Button variant="destructive" appearance="soft">
        Delete
      </Button>
      <Button variant={v} size={"md"}>
        Fine
      </Button>
      <Badge variant="success">Fine</Badge>
      <Local />
    </>
  )
}
