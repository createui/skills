import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Chip } from "@/components/ui/chip"
import { RadioGroup } from "@/components/ui/radio-group"
import { StepperItem } from "@/components/ui/stepper"

export default function Page() {
  return (
    <>
      <Button size="xl">Large</Button>
      <Button variant="inverse-light">Soft on color</Button>
      <Button variant="inverse-solid" appearance="outline">On color</Button>
      <Button variant="neutral-light" size="lg">Quiet</Button>
      <Badge variant="inverse">Tag</Badge>
      <Chip size="xl">Chip</Chip>
      <RadioGroup placement="left" />
      <StepperItem variant="neutral-light" />
      <Button size="xxl" variant="inverse-bright">
        Not a deprecated value
      </Button>
      <Button size="lg" variant="on-color">
        Current names stay clean
      </Button>
    </>
  )
}
