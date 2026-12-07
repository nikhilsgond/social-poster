import { PlatformIcon, platformDataMap } from "@/components/common/PlatformIcon";
import type { Platform } from "@/types/post";
import { cn } from "@/lib/utils";

/** Brand icon + platform name; the name truncates inside narrow cells. */
export function PlatformLabel({ platform, detail, className }: { platform: Platform; detail?: string; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 max-w-full items-center gap-2", className)}>
      <PlatformIcon platform={platform} />
      <span className="min-w-0 truncate">{platformDataMap[platform].name}{detail ? <span className="text-muted-foreground"> · {detail}</span> : null}</span>
    </span>
  );
}
