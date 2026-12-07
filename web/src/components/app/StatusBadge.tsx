import { CheckCircle2, CircleDashed, Clock, Loader2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getStatusLabel, type PostStatus } from "@/types/post";

const ICONS = { draft: CircleDashed, scheduled: Clock, publishing: Loader2, published: CheckCircle2, failed: XCircle } as const;

/** Post status: icon + label + tint, so it never relies on color alone. */
export function StatusBadge({ status, className }: { status: PostStatus | undefined; className?: string }) {
  const key = status && status in ICONS ? status : "scheduled";
  const Icon = ICONS[key];
  return (
    <Badge variant={key} className={className} data-status={key}>
      <Icon aria-hidden="true" className={key === "publishing" ? "animate-spin" : undefined} />
      {getStatusLabel(status)}
    </Badge>
  );
}
