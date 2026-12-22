import { Button } from "@/components/ui/button"
import { Tabs, TabsList } from "@/components/ui/tabs"
import { Modal } from "@/components/ui/modal"

export default function Page() {
  return (
    <Tabs>
      <TabsList>
        <Button>Open</Button>
        <Modal />
      </TabsList>
    </Tabs>
  )
}
