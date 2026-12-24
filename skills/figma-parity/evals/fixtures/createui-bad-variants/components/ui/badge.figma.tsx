import figma from "@figma/code-connect"
import { Badge } from "./badge"

figma.connect(Badge, "https://www.figma.com/design/KEY/kit?node-id=1-2", {
  props: {
    variant: figma.enum("Variant", { Primary: "primary", Neutral: "secondary", Ghost: "neutral" }),
  },
  example: (props) => <Badge {...props} />,
})
