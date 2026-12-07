import * as React from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FormFieldProps {
  label: React.ReactNode;
  /** Shown under the field; replaces the hint while present. */
  error?: string | null;
  hint?: React.ReactNode;
  required?: boolean;
  className?: string;
  /** Receives the id to put on the control so the label and error are wired up. */
  children: (control: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => React.ReactNode;
}

/** Label + control + inline error for forms that are not built on react-hook-form. */
export function FormField({ label, error, hint, required, className, children }: FormFieldProps) {
  const id = React.useId();
  const messageId = `${id}-message`;
  return (
    <div className={cn("grid min-w-0 content-start gap-1.5", className)}>
      <Label htmlFor={id} className={error ? "text-destructive" : undefined}>
        {label}{required && <span aria-hidden="true" className="text-subtle">*</span>}
      </Label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? messageId : undefined })}
      {error ? <p id={messageId} role="alert" className="field-error text-xs font-medium text-destructive">{error}</p>
        : hint ? <p id={messageId} className="text-xs text-subtle">{hint}</p> : null}
    </div>
  );
}
