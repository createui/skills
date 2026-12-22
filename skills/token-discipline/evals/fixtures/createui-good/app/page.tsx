// it's all tokens: no raw color, no fixed pixel size
export default function Page() {
  return (
    <div className="bg-away-weakest p-4 rounded-none hover:bg-neutral-weak">
      <p className="text-body bg-on-base-alpha-8 gap-3 px-0.5">Semantic tokens only</p>
      <i
        className={`flex items-center
          dark:bg-neutral-weak
          gap-2`}
      />
      <a href="#FFF" id="#abc">anchors are not colors</a>
      <svg><use href="#icon-a1b" /><path fill="url(#a1b2c3)" /></svg>
      <div style={{ opacity: 0.5, transitionDuration: "150ms" }} />
    </div>
  )
}
