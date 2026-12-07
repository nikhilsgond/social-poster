import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Icon + one line + one action. Use instead of blank areas. */
export function EmptyState({ icon: Icon, title, description, action, className }: { icon: LucideIcon; title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("enter-fade flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-12 text-center", className)}>
      <span className="flex size-11 items-center justify-center rounded-full bg-panel-alt text-muted-foreground"><Icon className="size-5" aria-hidden="true" /></span>
      <div className="max-w-sm">
        <p className="text-sm font-bold">{title}</p>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}
