import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

// MoodyBoards buttons: pill shaped, bold label. Regular is 40px, small is 32px. Pressed (aria-pressed) reads as solid ink.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-md font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-brand-hover",
        secondary: "bg-secondary text-secondary-foreground hover:bg-surface-2",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        outline: "border bg-background shadow-xs hover:bg-accent",
        destructive: "bg-secondary text-destructive hover:bg-surface-2",
        link: "text-brand-text underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-8 px-3 text-sm gap-1.5",
        xs: "h-6 px-2 text-xs gap-1 [&_svg:not([class*='size-'])]:size-3",
        lg: "h-12 px-6 text-lg",
        icon: "size-10 text-muted-foreground hover:text-foreground [&_svg:not([class*='size-'])]:size-5",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 text-muted-foreground hover:text-foreground",
        "icon-lg": "size-12 text-muted-foreground hover:text-foreground [&_svg:not([class*='size-'])]:size-5",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "secondary",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
