import { RiAddLine } from "@create-ui/assets/icons"
import { Badge } from "@/components/ui/badge"
import { Button, ButtonLabel } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

export default function Page({ tone }: { tone: "primary" | "danger" }) {
  return (
    <Tabs defaultValue="a">
      <TabsList>
        <TabsTrigger value="a">A</TabsTrigger>
      </TabsList>
      <Button variant="primary" appearance="outline" size="lg" leading={<RiAddLine />}>
        Add
      </Button>
      <Button variant="neutral">
        <RiAddLine />
        <ButtonLabel>Legacy form</ButtonLabel>
      </Button>
      <Button variant={tone}>Dynamic</Button>
      <Badge variant="success">Ok</Badge>
      {/* <button> inside a comment is not code */}
    </Tabs>
  )
}
