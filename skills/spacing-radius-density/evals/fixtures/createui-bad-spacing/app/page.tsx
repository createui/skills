export default function Page({ dense }: { dense: string }) {
  return (
    <main data-density="dense" className="p-[13px]">
      <div className="gap-[7px] mt-[1.5rem] rounded-[10px]">Arbitrary</div>
      <Button className="h-9">Height override</Button>
      <button className="size-4" aria-label="Close" />
    </main>
  )
}
