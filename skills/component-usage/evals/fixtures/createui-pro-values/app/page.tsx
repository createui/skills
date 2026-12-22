import { InputStepper } from "@/components/ui/input-stepper"
import { Pagination } from "@/components/ui/pagination"

export default function Page() {
  return (
    <>
      <Pagination layout="full" totalPages={9} />
      <Pagination layout="compact-grouped" totalPages={9} />
      <InputStepper layout="vertical-stepper" />
      <InputStepper layout="end-controls" size="md" />
      <Pagination layout="sideways" totalPages={9} />
    </>
  )
}
