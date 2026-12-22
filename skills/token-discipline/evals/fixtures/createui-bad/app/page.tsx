export default function Page() {
  return (
    <div className="bg-[#FAF7EA] p-[16px] rounded-[0px] hover:bg-[#FAF7EA]/50">
      <p className="text-[#123456] bg-[#B45900] mt-[13px]">Hex without one exact token</p>
      <span className="bg-blue-500 text-white text-[13px]">Palette and white</span>
      <i
        className={`flex items-center
          dark:bg-[#0A0A0A]
          gap-[13px]`}
      />
      <b
        className="inline
          rounded-full
          px-[7px]"
      />
      <div style={{ padding: "13px", color: "#FF8C8A", borderRadius: "9999px" }} />
      <div className="bg-white-alpha-8 bg-on-base-alpha-8" />
      <i style={{ boxShadow: `0 0 0 1px
        #FF8C8A` }} />
      <a href="#FFF" id="#abc">not a color</a>
    </div>
  )
}
