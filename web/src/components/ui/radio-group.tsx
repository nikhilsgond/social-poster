import * as React from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

const RadioGroup = React.forwardRef<
  React.ElementRef<typeof RadioGroupPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root>
>(({ className, ...props }, ref) => <RadioGroupPrimitive.Root ref={ref} className={cn("grid gap-2", className)} {...props} />);
RadioGroup.displayName = "RadioGroup";

/** A selectable card: the whole tile is the radio. */
const RadioCard = React.forwardRef<
  React.ElementRef<typeof RadioGroupPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item>
>(({ className, children, ...props }, ref) => (
  <RadioGroupPrimitive.Item
    ref={ref}
    className={cn(
      "flex min-h-10 min-w-0 items-center gap-2 rounded-md border border-border bg-panel-alt px-3 text-left text-sm font-semibold text-muted-foreground outline-none transition-[background-color,border-color,color,transform] duration-micro ease-out active:scale-[.97] pointer-coarse:min-h-11",
      "hover:border-border-strong hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-foreground data-[state=checked]:text-foreground disabled:opacity-50",
      className,
    )}
    {...props}
  >
    <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-border-strong" aria-hidden="true">
      <RadioGroupPrimitive.Indicator className="check-pop size-2 rounded-full bg-foreground" />
    </span>
    <span className="min-w-0 truncate">{children}</span>
  </RadioGroupPrimitive.Item>
));
RadioCard.displayName = "RadioCard";

export { RadioGroup, RadioCard };
