// src/components/common/Toast.tsx
// Thin adapter so existing showToast(title, message, type) calls go through Sonner.
import React from "react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";

type ToastType = "success" | "error" | "info" | "warning";

export interface ToastAction { label: string; onClick: () => void }

export function showToast(title: string, message: string, type: ToastType = "info", duration?: number, action?: ToastAction) {
  const options = { description: message || undefined, duration, action };
  if (type === "success") toast.success(title, options);
  else if (type === "error") toast.error(title, { ...options, duration: duration ?? 8000 });
  else if (type === "warning") toast.warning(title, options);
  else toast(title, options);
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>
    {children}
    <Toaster />
  </>
);

export const useToast = () => ({ showToast });
