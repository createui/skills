import { cn } from "@/lib/utils"

export default function Page({ open }: { open: boolean }) {
  return (
    <main>
      <button className="focus-visible:ring-2 focus-visible:ring-primary-500">Save</button>
      <button className="outline-none focus:ring-4">Send</button>
      <a href="/a" className={cn("outline-2 outline-transparent", open && "group-focus-visible:ring")}>Open</a>
      <button className="outline-2 outline-transparent focus-visible:outline-primary-base">Good</button>
      <button className="ring-1 ring-offset-2 focus:ring-0 focus:ring-offset-2 focus:ring-transparent focus:ring-none has-[:focus-visible]:inset-ring-1 focus-visible:outline-2">Also good</button>
      {/* design-allow: a11y/focus-ring third-party: vendor widget styling */}
      <button className="focus-visible:ring-2">Vendor</button>
    </main>
  )
}
