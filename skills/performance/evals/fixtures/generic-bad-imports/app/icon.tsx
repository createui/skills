import * as Icons from "lucide-react"

export function Icon({ name }) {
  const Glyph = Icons[name]
  return <Glyph />
}
