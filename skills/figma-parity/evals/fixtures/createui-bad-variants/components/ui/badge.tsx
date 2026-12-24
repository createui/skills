import { cva } from "class-variance-authority"

const badgeVariants = cva("inline-flex items-center justify-center whitespace-nowrap", {
  variants: {
    // The badge's color intent.
    variant: {
      primary: "text-primary-base",
      neutral: "text-strongest",
    },
    appearance: {
      /* isn't a { group } */
      solid: "data-disabled:bg-weak",
      outline: "bg-transparent border-1",
    },
    size: {
      sm: "h-5 px-1 gap-0.5 text-ui-control-sm",
      md: "h-5 px-1 gap-0.5 text-ui-control-sm",
      lg: "h-5 px-1 gap-0.5 text-ui-control-md",
    },
    shape: {
      rounded: "",
      pill: "",
    },
  },
  compoundVariants: [
    { size: "sm", className: "rounded-indicator-20" },
    { size: "md", className: "rounded-indicator-20" },
    { size: "lg", className: "rounded-indicator-24" },
    { variant: "primary", appearance: "solid", className: "bg-primary-solid text-white" },
    { variant: "neutral", appearance: "solid", className: "bg-strong text-static" },
    { variant: "primary", appearance: "outline", className: "border-primary-border" },
    { variant: "neutral", appearance: "outline", className: "border-stroke-medium" },
  ],
})

export function Badge({ className, ...props }) {
  return <span className={badgeVariants(props)} {...props} />
}
