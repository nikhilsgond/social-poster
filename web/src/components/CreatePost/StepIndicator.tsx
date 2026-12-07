import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Numbered progress for multi-step dialogs. Labels collapse to numbers on phones. */
export function StepIndicator({ steps, current }: { steps: string[]; current: number }) {
  return (
    <>
    <ol aria-label="Progress" className="mb-5 flex items-center gap-2 max-sm:mb-2">
      {steps.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={label} aria-current={active ? "step" : undefined} className={cn("flex min-w-0 items-center gap-2 text-xs font-semibold text-muted-foreground", active && "shrink-0", index < steps.length - 1 && "flex-1 after:h-px after:min-w-3 after:flex-1 after:bg-border", active && "text-foreground")}>
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border border-border text-2xs tabular-nums transition-[background-color,color,border-color] duration-standard ease-out", active && "border-primary bg-primary text-primary-foreground", done && "border-border-strong text-foreground")}>
              {done ? <Check className="size-3" strokeWidth={3} aria-hidden="true" /> : index + 1}
            </span>
            <span className={cn("whitespace-nowrap", active ? "max-sm:sr-only" : "max-md:sr-only")}>{label}</span>
          </li>
        );
      })}
    </ol>
    <p className="mb-4 text-xs font-semibold sm:hidden" aria-hidden="true">Step {current + 1} of {steps.length} · {steps[current]}</p>
    </>
  );
}
