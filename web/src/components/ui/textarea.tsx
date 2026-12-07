import * as React from "react";
import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    data-slot="textarea"
    className={cn(
      "flex min-h-24 w-full rounded-md border border-input bg-panel-alt px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-subtle [overflow-wrap:anywhere] transition-[border-color,box-shadow] duration-micro outline-none resize-y",
      "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
      "aria-invalid:border-destructive aria-invalid:ring-destructive/25 disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export { Textarea };
