import { Toaster as Sonner, type ToasterProps } from "sonner";

/** App-wide toaster. Bottom-right on desktop, bottom-center on phones (clear of primary actions). */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="bottom-right"
      closeButton
      visibleToasts={4}
      gap={8}
      offset={16}
      mobileOffset={{ bottom: 16, left: 16, right: 16 }}
      toastOptions={{
        duration: 4000,
        classNames: {
          toast: "app-toast",
          title: "text-sm font-bold",
          description: "text-xs !text-muted-foreground",
          actionButton: "!bg-primary !text-primary-foreground !font-semibold",
        },
      }}
      style={{
        "--normal-bg": "var(--panel)",
        "--normal-text": "var(--text)",
        "--normal-border": "var(--border)",
        "--success-bg": "var(--panel)",
        "--success-text": "var(--text)",
        "--success-border": "var(--status-published-border)",
        "--error-bg": "var(--panel)",
        "--error-text": "var(--text)",
        "--error-border": "var(--status-failed-border)",
        "--warning-bg": "var(--panel)",
        "--warning-text": "var(--text)",
        "--warning-border": "var(--status-publishing-border)",
        "--border-radius": "var(--radius-lg)",
        zIndex: "var(--z-toast)",
      } as React.CSSProperties}
      {...props}
    />
  );
}

export { Toaster };
