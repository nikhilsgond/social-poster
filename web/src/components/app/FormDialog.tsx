import * as React from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { cn } from "@/lib/utils";

interface FormDialogProps {
  open: boolean;
  onClose: () => void;
  /** Unsaved input: closing asks "Discard changes?" first. */
  dirty?: boolean;
  /** Optional live check, read at close time (covers typing then Esc in the same frame). */
  isDirty?: () => boolean;
  /** Work in flight: closing is blocked. */
  busy?: boolean;
  className?: string;
  children: React.ReactNode;
  "aria-describedby"?: string;
}

const RequestCloseContext = React.createContext<() => void>(() => {});
/** Call from Cancel buttons inside a FormDialog so they share the dirty check. */
export const useRequestClose = () => React.useContext(RequestCloseContext);

/**
 * Dialog for forms. Esc, backdrop click, the X and Cancel all go through
 * one close path: busy blocks it, dirty confirms it, clean closes at once.
 * Callers remount the form on open (key) so state resets after close.
 */
export function FormDialog({ open, onClose, dirty = false, isDirty, busy = false, className, children, ...rest }: FormDialogProps) {
  const [confirming, setConfirming] = React.useState(false);
  const hasChanges = React.useCallback(() => dirty || Boolean(isDirty?.()), [dirty, isDirty]);
  const requestClose = React.useCallback(() => {
    if (busy) return;
    if (hasChanges()) setConfirming(true);
    else onClose();
  }, [busy, hasChanges, onClose]);

  return (
    <RequestCloseContext.Provider value={requestClose}>
      <Dialog open={open} onOpenChange={(next) => { if (!next) requestClose(); }}>
        <DialogContent
          className={cn(className)}
          aria-describedby={rest["aria-describedby"]}
          showClose={!busy}
          // Focus the dialog itself, not the first field: no surprise keyboard on phones, and screen readers read the title first.
          onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}
          onInteractOutside={(event) => { const changed = hasChanges(); if (busy || changed) event.preventDefault(); if (!busy && changed) setConfirming(true); }}
        >
          {children}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Discard changes?"
        description="Your edits in this dialog will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        // Let the confirm layer finish closing first; closing both modal layers in one tick leaves body pointer-events locked.
        onConfirm={() => { setConfirming(false); window.setTimeout(onClose, 0); }}
      />
    </RequestCloseContext.Provider>
  );
}
