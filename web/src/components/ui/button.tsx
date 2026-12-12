import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

// MoodyBoards buttons. "word" is the everyday control: text that darkens on hover and is underlined when pressed.
// A 1px box for an action that needs an edge, and an ink fill for the one primary action on a screen.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xs text-sm font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:opacity-85",
        secondary: "border text-foreground hover:border-line-strong hover:text-ink aria-pressed:border-ink aria-pressed:text-ink",
        ghost: "text-muted-foreground hover:text-ink",
        word: "font-normal text-muted-foreground underline decoration-transparent decoration-1 underline-offset-[5px] hover:text-ink aria-pressed:text-ink aria-pressed:decoration-current",
        outline: "border bg-background hover:border-line-strong hover:text-ink",
        destructive: "border text-foreground hover:border-ink hover:text-ink",
        link: "text-ink underline-offset-4 hover:underline",
      },
      size: {
        default: "h-8 px-3",
        sm: "h-7 px-2.5",
        xs: "h-6 px-2 text-xs gap-1 [&_svg:not([class*='size-'])]:size-3",
        lg: "h-10 px-5 text-md",
        word: "h-7 px-0",
        icon: "size-8 text-muted-foreground hover:text-ink",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7 text-muted-foreground hover:text-ink",
        "icon-lg": "size-10 text-muted-foreground hover:text-ink",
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
