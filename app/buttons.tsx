"use client";

import { useFormStatus } from "react-dom";

/** Gönderilirken kendini kilitleyen, dönen göstergeli düğme. */
export function SubmitButton({
  children,
  className = "",
  pendingText,
  confirm,
  noSpinner,
  disabled,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingText?: string; confirm?: string; noSpinner?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className={`relative inline-flex items-center justify-center gap-2 transition active:scale-[0.97] disabled:opacity-50 ${className}`}
      {...rest}
    >
      {pending && !noSpinner && (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {pending && pendingText ? pendingText : children}
    </button>
  );
}
