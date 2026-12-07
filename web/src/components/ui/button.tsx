import * as React from "react";
import { Slot as SlotPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  // press = small squash (scale .96); hit area >= 40px desktop, 44px on touch.
  "relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold select-none transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-micro ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[.96] disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/85",
        secondary: "border border-border bg-panel text-foreground hover:bg-accent hover:border-border-strong",
        outline: "border border-border bg-transparent text-foreground hover:bg-accent",
        ghost: "bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
        destructive: "border border-destructive/50 bg-destructive-surface text-destructive hover:bg-destructive hover:text-primary-foreground",
        link: "h-auto bg-transparent px-0 text-foreground hover:bg-transparent underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 pointer-coarse:h-11",
        sm: "h-8 px-3 text-xs pointer-coarse:h-11",
        lg: "h-11 px-5 text-base",
        icon: "size-10 pointer-coarse:size-11",
        "icon-sm": "size-8 after:absolute after:-inset-1 after:content-[''] pointer-coarse:size-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner over the label, keeps the button width, and disables it. */
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const Comp = asChild ? SlotPrimitive.Slot : "button";
    return (
      <Comp
        ref={ref}
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {asChild ? children : loading ? (
          <>
            <span className="invisible inline-flex items-center gap-2">{children}</span>
            <Loader2 className="absolute animate-spin" aria-hidden="true" />
          </>
        ) : children}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
