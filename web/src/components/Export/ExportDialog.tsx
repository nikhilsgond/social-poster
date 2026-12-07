import * as React from "react";
import { Download } from "lucide-react";
import type { ExportRangeType } from "@/lib/exportPosts";
import { FormDialog, useRequestClose } from "@/components/app/FormDialog";
import { FormField } from "@/components/app/FormField";
import { DatePicker } from "@/components/app/DatePicker";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioCard, RadioGroup } from "@/components/ui/radio-group";

export type ExportType = "csv" | "json" | "print";
export interface ExportRequest { type: ExportType; range: ExportRangeType; from: string; to: string }

const TYPES: [ExportType, string][] = [["csv", "CSV"], ["json", "JSON"], ["print", "Print / PDF"]];
const RANGES: [ExportRangeType, string][] = [[7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"], ["custom", "Custom"]];

export function ExportDialog({ open, platformLabel, onClose, onExport }: { open: boolean; platformLabel: string; onClose: () => void; onExport: (request: ExportRequest) => void }) {
  return (
    <FormDialog open={open} onClose={onClose}>
      <ExportForm platformLabel={platformLabel} onExport={onExport} />
    </FormDialog>
  );
}

function ExportForm({ platformLabel, onExport }: { platformLabel: string; onExport: (request: ExportRequest) => void }) {
  const requestClose = useRequestClose();
  const [type, setType] = React.useState<ExportType>("csv");
  const [range, setRange] = React.useState<ExportRangeType>(30);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [submitted, setSubmitted] = React.useState(false);
  const fromError = range === "custom" && submitted && !from ? "Choose a start date." : null;
  const toError = range === "custom" && submitted ? (!to ? "Choose an end date." : from && from > to ? "End date is before the start date." : null) : null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (range === "custom" && (!from || !to || from > to)) return;
    onExport({ type, range, from, to });
  };

  return (
    <form onSubmit={submit} className="contents" noValidate>
      <DialogHeader>
        <DialogTitle>Export posts</DialogTitle>
        <DialogDescription>Uses the platform filter from the Posts view: <strong className="text-foreground">{platformLabel}</strong>.</DialogDescription>
      </DialogHeader>
      <DialogBody className="grid gap-5">
        <div className="grid gap-2">
          <Label id="export-format">Format</Label>
          <RadioGroup aria-labelledby="export-format" value={type} onValueChange={(value) => setType(value as ExportType)} className="grid-cols-3">
            {TYPES.map(([value, label]) => <RadioCard key={value} value={value}>{label}</RadioCard>)}
          </RadioGroup>
        </div>
        <div className="grid gap-2">
          <Label id="export-range">Date range</Label>
          <RadioGroup aria-labelledby="export-range" value={String(range)} onValueChange={(value) => setRange(value === "custom" ? "custom" : Number(value) as ExportRangeType)} className="grid-cols-2 sm:grid-cols-4">
            {RANGES.map(([value, label]) => <RadioCard key={value} value={String(value)}>{label}</RadioCard>)}
          </RadioGroup>
          {range === "custom" && (
            <div className="enter-fade grid gap-3 pt-1 sm:grid-cols-2">
              <FormField label="From" error={fromError}>{(control) => <DatePicker {...control} value={from} onChange={setFrom} max={to || undefined} />}</FormField>
              <FormField label="To" error={toError}>{(control) => <DatePicker {...control} value={to} onChange={setTo} min={from || undefined} />}</FormField>
            </div>
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={requestClose}>Cancel</Button>
        <Button type="submit"><Download aria-hidden="true" />Export</Button>
      </DialogFooter>
    </form>
  );
}
