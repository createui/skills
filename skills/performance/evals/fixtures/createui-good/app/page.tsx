import { RiAddLine } from "@create-ui/assets/icons"

export default function Page() {
  return (
    <main>
      <link rel="preload" as="font" href="/brand.woff2" crossOrigin="anonymous" />
      <img src="/a.png" alt="" width={640} height={360} className="h-auto w-full" />
      <img src="/b.png" alt="" className="aspect-video w-full" />
      <img src="/c.png" alt="" className={cn("size-10", "rounded-md")} />
      <video src="/d.mp4" style={{ aspectRatio: "16 / 9", width: "100%" }} />
      <div className="relative h-64">
        <img src="/e.png" alt="" className="absolute inset-0" />
      </div>
      <motion.div animate={{ opacity: 1, x: 0 }} className="transition-[transform,opacity]" />
      <RiAddLine />
    </main>
  )
}
