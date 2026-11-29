"use client";

import { useTranslations } from "next-intl";
import {
  CalendarDays,
  Clock,
  Home,
  ListChecks,
  ShoppingCart,
  Smile,
  UserRound,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { SIZE_SPAN, type WidgetConfig, type WidgetType } from "@/lib/widgets";
import type { ProfileType } from "@/lib/profileChecks";
import { cn } from "../ui";

export const WIDGET_ICON: Record<WidgetType, LucideIcon> = {
  clock: Clock,
  calendar: CalendarDays,
  chores: ListChecks,
  shopping: ShoppingCart,
  meals: UtensilsCrossed,
};

const TYPE_ICON: Record<ProfileType, LucideIcon> = {
  family: Home,
  child: Smile,
  admin: UserRound,
};

/**
 * A miniature of the dashboard as an iPad on its side shows it: the same
 * 6-column grid and the same spans as `DashboardGrid` at the `lg` breakpoint.
 */
export function LayoutPreview({
  widgets,
  theme,
  selectedId,
  onSelect,
  compact,
  className,
}: {
  widgets: WidgetConfig[];
  theme: "dark" | "light";
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  compact?: boolean;
  className?: string;
}) {
  const t = useTranslations("admin.profiles");
  const tWidget = useTranslations("widget");
  return (
    <div
      data-theme={theme}
      role={onSelect ? undefined : "img"}
      aria-label={onSelect ? undefined : t("previewLabel")}
      className={cn(
        "aspect-[4/3] w-full rounded-xl border border-border bg-bg text-text",
        compact ? "p-1" : "p-2",
        className,
      )}
    >
      {widgets.length === 0 ? (
        <div className="flex h-full items-center justify-center text-center text-xs text-text-subtle">
          {t("previewEmpty")}
        </div>
      ) : (
        <div
          className={cn("grid h-full grid-cols-6", compact ? "gap-0.5" : "gap-1.5")}
          style={{ gridAutoRows: "1fr" }}
        >
          {widgets.map((w) => {
            const Icon = WIDGET_ICON[w.type];
            const span = SIZE_SPAN[w.size];
            const style = { gridColumn: `span ${span.col}`, gridRow: `span ${span.row}` };
            const body = (
              <>
                <Icon size={compact ? 12 : 16} className="shrink-0" />
                {compact ? null : (
                  <span className="truncate text-xs font-medium">{tWidget(`${w.type}.title`)}</span>
                )}
              </>
            );
            const tileClass = cn(
              "flex min-h-0 min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-md border px-1 text-text-muted",
              selectedId === w.id
                ? "border-accent bg-accent-soft text-accent"
                : "border-border bg-surface",
            );
            return onSelect ? (
              <button
                key={w.id}
                type="button"
                style={style}
                onClick={() => onSelect(w.id)}
                className={cn(tileClass, "transition-colors hover:border-accent")}
                aria-label={t("previewTile", { name: tWidget(`${w.type}.title`) })}
              >
                {body}
              </button>
            ) : (
              <div key={w.id} style={style} className={tileClass}>
                {body}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** "Who is this screen for?" as big, explained choices instead of a dropdown. */
export function TypeChoice({
  value,
  onChange,
  name,
}: {
  value: ProfileType;
  onChange: (type: ProfileType) => void;
  name: string;
}) {
  const t = useTranslations("admin.profiles");
  // "admin" only differs from "family" in its starting tiles, so it is not
  // offered for new choices; a profile that already has it still shows it.
  const options: ProfileType[] =
    value === "admin" ? ["family", "child", "admin"] : ["family", "child"];
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-1.5 text-sm font-medium text-text-muted">{t("whoFor")}</legend>
      {options.map((type) => {
        const Icon = TYPE_ICON[type];
        const on = value === type;
        return (
          <label
            key={type}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors",
              on ? "border-accent bg-accent-soft" : "border-border hover:border-text-subtle",
            )}
          >
            <input
              type="radio"
              name={name}
              checked={on}
              onChange={() => onChange(type)}
              className="sr-only"
            />
            <Icon
              size={20}
              className={cn("mt-0.5 shrink-0", on ? "text-accent" : "text-text-subtle")}
            />
            <span>
              <span className="block text-sm font-medium">{t(`types.${type}.title`)}</span>
              <span className="mt-0.5 block text-xs text-text-subtle">
                {t(`types.${type}.description`)}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** Two-button switch, e.g. dark / light. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex rounded-xl border border-border p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 rounded-[0.6rem] px-3 py-1.5 text-sm transition-colors",
            value === o.value
              ? "bg-accent text-accent-fg"
              : "text-text-muted hover:bg-surface-hover",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
