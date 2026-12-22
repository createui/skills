import { FilterBar } from "@/components/ui/filter-bar"
import { InputStepper } from "@/components/ui/input-stepper"
import { Pagination } from "@/components/ui/pagination"
import { Select } from "@/components/ui/select"
import { TabMenu } from "@/components/ui/tab-menu"
import { Tabs } from "@/components/ui/tabs"

export default function Page({ mode }: { mode: string }) {
  return (
    <>
      <Tabs variant="horizontal-line" />
      <Tabs variant="horizontal-line" indicator="bottom" />
      <Tabs variant="line" />
      <TabMenu variant="vertical-line" />
      <Pagination variant="full" />
      <InputStepper variant="end-controls" />
      <FilterBar variant={mode} />
      <Select variant="compact" />
      <Tabs layout="horizontal-line" />
      <Select width="hug" />
    </>
  )
}
