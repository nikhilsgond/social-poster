import { CheckCircle2, CircleDashed, Loader2, XCircle } from "lucide-react";
import type { Platform } from "@/types/post";
import type { DestinationProcessResult } from "@/lib/createPostWorkflow";
import { PlatformIcon } from "@/components/common/PlatformIcon";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export interface ProcessResultRow {
  key: string;
  platform?: Platform;
  title: string;
  result?: DestinationProcessResult;
}

const STATE = {
  queued: { icon: CircleDashed, label: "Waiting", className: "text-subtle" },
  processing: { icon: Loader2, label: "Working", className: "animate-spin text-foreground" },
  success: { icon: CheckCircle2, label: "Done", className: "text-success" },
  failed: { icon: XCircle, label: "Failed", className: "text-destructive" },
} as const;

/** Per-destination progress for create, JSON and strategy runs. */
export function ProcessResults({ rows, processing }: { rows: ProcessResultRow[]; processing: boolean }) {
  const finished = rows.filter((row) => row.result?.state === "success" || row.result?.state === "failed").length;
  const succeeded = rows.filter((row) => row.result?.state === "success").length;
  const failed = rows.filter((row) => row.result?.state === "failed").length;
  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-md font-bold">{processing ? "Scheduling…" : failed ? "Finished with problems" : "All scheduled"}</h3>
          <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">Successful: <strong className="text-foreground">{succeeded}</strong>{" · "}Failed: <strong className={cn(failed ? "text-destructive" : "text-foreground")}>{failed}</strong></p>
        </div>
        <Progress value={rows.length ? (finished / rows.length) * 100 : 0} aria-label="Progress" />
      </div>
      <ul className="create-results grid gap-2">
        {rows.map((row) => {
          const state = row.result?.state ?? "queued";
          const { icon: Icon, label, className } = STATE[state];
          return (
            <li key={row.key} className={cn(`create-result ${state}`, "flex min-w-0 items-start gap-3 rounded-lg border border-border bg-panel-alt p-3", state === "failed" && "border-[var(--status-failed-border)] flash-error", state === "success" && "success-pulse")}>
              {row.platform && <PlatformIcon platform={row.platform} className="mt-0.5" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{row.title}</p>
                <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.result?.message || "Waiting"}</p>
                {row.result?.error && <p className="mt-1 text-xs text-destructive [overflow-wrap:anywhere]">{row.result.error}</p>}
              </div>
              <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold">
                <Icon className={cn("size-4", className)} aria-hidden="true" />{label}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
