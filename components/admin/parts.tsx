"use client";

import type { FormEvent, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { Button, cn } from "../ui";

/** Page heading with a plain-language explanation of what the page is for. */
export function PageTitle({ children, intro }: { children: ReactNode; intro?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold">{children}</h1>
      {intro ? <p className="mt-1.5 max-w-prose text-sm text-text-muted">{intro}</p> : null}
    </div>
  );
}

/** A titled block on a page, with an optional explanation and a right-aligned action. */
export function Section({
  title,
  hint,
  action,
  className,
  children,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("mb-8", className)}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {hint ? <p className="mb-3 max-w-prose text-sm text-text-subtle">{hint}</p> : null}
      {children}
    </section>
  );
}

export function ListCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("card divide-y divide-border p-0", className)}>{children}</div>;
}

/** One list entry. Wraps onto several lines when the screen is narrow. */
export function ListRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3", className)}>
      {children}
    </div>
  );
}

/** What an empty list says instead of nothing: what goes here and how to add it. */
export function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="px-4 py-5 text-sm text-text-subtle">{children}</p>;
}

/** The "add a new …" card under a list. */
export function AddForm({
  title,
  submitLabel,
  disabled,
  onSubmit,
  children,
}: {
  title: string;
  submitLabel: string;
  disabled?: boolean;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="card mt-4 p-4 sm:p-5">
      <h2 className="mb-3 text-base font-semibold">{title}</h2>
      <div className="flex flex-wrap items-end gap-3">
        {children}
        <Button type="submit" variant="primary" disabled={disabled} className="max-sm:w-full">
          <Plus size={16} />
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** A labelled checkbox, large enough to hit on a touch screen. */
export function Check({
  checked,
  onChange,
  label,
  title,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  title?: string;
}) {
  return (
    <label
      title={title}
      className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-2 text-sm text-text-muted"
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[var(--accent)]"
      />
      {label}
    </label>
  );
}

/** Color picker shown as a swatch. */
export function ColorInput({
  value,
  onChange,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <input
      type="color"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      title={label}
      className={cn(
        "h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-border bg-transparent",
        className,
      )}
    />
  );
}

/** Delete with a confirmation that names what is deleted. */
export function DeleteButton({ name, onConfirm }: { name?: string; onConfirm: () => void }) {
  const t = useTranslations("admin");
  const label = name ? t("deleteNamed", { name }) : t("delete");
  return (
    <button
      type="button"
      onClick={() => {
        if (confirm(name ? t("confirmDeleteNamed", { name }) : t("confirmDelete"))) onConfirm();
      }}
      className="shrink-0 rounded-lg p-2 text-text-subtle transition-colors hover:bg-danger/10 hover:text-danger"
      aria-label={label}
      title={label}
    >
      <Trash2 size={18} />
    </button>
  );
}
