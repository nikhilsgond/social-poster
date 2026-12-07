import * as React from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface TruncatedTextProps extends React.HTMLAttributes<HTMLSpanElement> {
  text: string;
  /** 1 = single-line ellipsis; 2-3 = line clamp. */
  lines?: 1 | 2 | 3;
}

/**
 * Text that shortens to fit its container and shows the full value in a
 * tooltip on hover or keyboard focus, but only when it is actually cut off.
 * The parent flex item needs min-w-0 for single-line truncation to work.
 */
export function TruncatedText({ text, lines = 1, className, ...props }: TruncatedTextProps) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = React.useState(false);

  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setClipped(element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, lines]);

  const span = (
    <span
      ref={ref}
      tabIndex={clipped ? 0 : undefined}
      className={cn(
        "min-w-0 [overflow-wrap:anywhere]",
        lines === 1 ? "block truncate" : lines === 2 ? "line-clamp-2" : "line-clamp-3",
        clipped && "cursor-default rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    >
      {text}
    </span>
  );
  if (!clipped) return span;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{span}</TooltipTrigger>
      <TooltipContent className="max-w-sm whitespace-pre-wrap">{text}</TooltipContent>
    </Tooltip>
  );
}
