import * as React from "react";
import { CalendarDays } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDate, isoToLocalDate, localeIsDayFirst, parseDateInput, toIsoDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

interface DatePickerProps {
  /** YYYY-MM-DD or "". */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  min?: string;
  max?: string;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-label"?: string;
}

const DAY_FIRST = typeof Intl !== "undefined" ? localeIsDayFirst() : true;

/**
 * Typed or picked date. Typing accepts many formats (2026-12-07, 7/12, 7 Dec,
 * tomorrow, +3) and normalises on blur/Enter; the calendar button picks.
 */
export function DatePicker({ value, onChange, id, placeholder = "e.g. 7 Dec 2026", disabled, min, max, className, ...aria }: DatePickerProps) {
  const [text, setText] = React.useState(value ? formatDate(value) : "");
  const [open, setOpen] = React.useState(false);
  const [invalid, setInvalid] = React.useState(false);
  React.useEffect(() => { setText(value ? formatDate(value) : ""); setInvalid(false); }, [value]);

  const commit = () => {
    if (!text.trim()) { setInvalid(false); if (value) onChange(""); return; }
    const parsed = parseDateInput(text, { dayFirst: DAY_FIRST });
    if (!parsed) { setInvalid(true); return; }
    setInvalid(false);
    if (parsed !== value) onChange(parsed);
    else setText(formatDate(parsed));
  };

  const selected = value ? isoToLocalDate(value) ?? undefined : undefined;
  const minDate = min ? isoToLocalDate(min) : null;
  const maxDate = max ? isoToLocalDate(max) : null;
  const disabledDays = [...(minDate ? [{ before: minDate }] : []), ...(maxDate ? [{ after: maxDate }] : [])];

  return (
    <div className={cn("relative flex min-w-0", className)}>
      <Input
        id={id}
        value={text}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        className="pr-11"
        onChange={(event) => { setText(event.target.value); setInvalid(false); }}
        onBlur={commit}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commit(); } }}
        aria-invalid={aria["aria-invalid"] || invalid || undefined}
        aria-describedby={aria["aria-describedby"]}
        aria-label={aria["aria-label"]}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" disabled={disabled} aria-label="Pick a date" className="icon-btn absolute right-1 top-1/2 -translate-y-1/2">
            <CalendarDays className="size-4" aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-2" align="end">
          <Calendar
            mode="single"
            selected={selected}
            defaultMonth={selected}
            disabled={disabledDays}
            onSelect={(date) => { if (date) { onChange(toIsoDate(date)); setOpen(false); } }}
          />
        </PopoverContent>
      </Popover>
      {invalid && <span className="sr-only" role="alert">Date not recognised</span>}
    </div>
  );
}
