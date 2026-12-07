import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface TagInputProps {
  value: string[];
  onChange: (value: string[]) => void;
  id?: string;
  placeholder?: string;
  max?: number;
  maxLength?: number;
  /** Characters that commit a tag besides Enter. Default: comma. Pass [] for free text (poll options). */
  separators?: string[];
  /** Normalise a tag before it is added (e.g. strip "#"). Return "" to reject. */
  normalize?: (tag: string) => string;
  disabled?: boolean;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

/**
 * Chips with remove buttons. Enter (or a separator) adds, Backspace on an
 * empty input removes the last chip, pasting a list splits it. Duplicates
 * (case-insensitive) and anything past `max` are ignored.
 */
export function TagInput({ value, onChange, id, placeholder, max, maxLength, separators = [","], normalize = (tag) => tag.trim(), disabled, className, ...aria }: TagInputProps) {
  const [draft, setDraft] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const full = max !== undefined && value.length >= max;

  const add = (raw: string[]) => {
    const next = [...value];
    for (const item of raw) {
      const tag = normalize(item).slice(0, maxLength);
      if (!tag || next.some((existing) => existing.toLowerCase() === tag.toLowerCase())) continue;
      if (max !== undefined && next.length >= max) break;
      next.push(tag);
    }
    if (next.length !== value.length) onChange(next);
  };

  const splitPattern = separators.length ? new RegExp(`[${separators.map((s) => s.replace(/[-\\\]^]/g, "\\$&")).join("")}\\n]`) : /\n/;

  return (
    <div
      className={cn(
        "flex min-h-10 w-full min-w-0 flex-wrap items-center gap-1.5 rounded-md border border-input bg-panel-alt px-2 py-1.5 transition-[border-color,box-shadow] duration-micro focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30",
        aria["aria-invalid"] && "border-destructive",
        disabled && "opacity-50",
        className,
      )}
      onClick={() => inputRef.current?.focus()}
    >
      {value.map((tag, index) => (
        <span key={tag} className="chip-in inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm border border-border bg-panel py-0.5 pl-2 pr-0.5 text-xs font-semibold">
          <span className="min-w-0 truncate">{tag}</span>
          <button
            type="button"
            disabled={disabled}
            aria-label={`Remove ${tag}`}
            className="relative flex size-5 items-center justify-center rounded-sm bg-transparent text-muted-foreground after:absolute after:-inset-2 hover:bg-accent hover:text-foreground"
            onClick={(event) => { event.stopPropagation(); onChange(value.filter((_, i) => i !== index)); inputRef.current?.focus(); }}
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        id={id}
        value={draft}
        disabled={disabled || full}
        maxLength={maxLength}
        placeholder={full ? `Maximum ${max}` : placeholder}
        className="h-7 min-w-24 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-subtle"
        aria-invalid={aria["aria-invalid"]}
        aria-describedby={aria["aria-describedby"]}
        onChange={(event) => {
          const text = event.target.value;
          if (separators.some((separator) => text.includes(separator))) {
            const parts = text.split(splitPattern);
            add(parts.slice(0, -1));
            setDraft(parts.at(-1) ?? "");
          } else setDraft(text);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); if (draft.trim()) { add([draft]); setDraft(""); } }
          else if (event.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onPaste={(event) => {
          const text = event.clipboardData.getData("text");
          if (!splitPattern.test(text)) return;
          event.preventDefault();
          add(text.split(splitPattern));
        }}
        onBlur={() => { if (draft.trim()) { add([draft]); setDraft(""); } }}
      />
    </div>
  );
}
