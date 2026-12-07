import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex max-w-full shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap rounded-sm border px-1.5 py-px text-2xs font-semibold leading-4 [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "border-border bg-panel-alt text-muted-foreground",
        outline: "border-border text-muted-foreground",
        draft: "border-[var(--status-draft-border)] bg-[var(--status-draft-bg)] text-[var(--status-draft-fg)]",
        scheduled: "border-[var(--status-scheduled-border)] bg-[var(--status-scheduled-bg)] text-[var(--status-scheduled-fg)]",
        publishing: "border-[var(--status-publishing-border)] bg-[var(--status-publishing-bg)] text-[var(--status-publishing-fg)]",
        published: "border-[var(--status-published-border)] bg-[var(--status-published-bg)] text-[var(--status-published-fg)]",
        failed: "border-[var(--status-failed-border)] bg-[var(--status-failed-bg)] text-[var(--status-failed-fg)]",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
