export function Logo() {
  return (
    <div>
      {/* design-allow: token/raw-color brand-asset: the partner logo keeps its own blue */}
      <i className="bg-[#1877F2] p-4" />
      <i
        // design-allow: token/raw-size third-party: the embed needs 13px
        className="gap-[13px]"
      />
      {/* design-allow: token/raw-color brand-asset: nothing below needs it */}
      <p className="p-4">No raw value here</p>
      {/* design-allow: token/raw-color because-i-said-so: not a valid code */}
      <i className="bg-[#B45900]" />
      <i className="bg-[#123456]" />
    </div>
  )
}
