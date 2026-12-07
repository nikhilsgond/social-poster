import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(({ className, type, ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    data-slot="input"
    className={cn(
      "flex h-10 w-full min-w-0 rounded-md border border-input bg-panel-alt px-3 text-sm text-foreground placeholder:text-subtle transition-[border-color,box-shadow] duration-micro outline-none pointer-coarse:h-11",
      "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
      "aria-invalid:border-destructive aria-invalid:ring-destructive/25 disabled:cursor-not-allowed disabled:opacity-50",
      "file:mr-3 file:h-full file:border-0 file:bg-transparent file:text-sm file:font-semibold file:text-foreground",
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";

export { Input };
