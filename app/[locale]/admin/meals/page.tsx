"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLiveData, apiFetch } from "@/lib/useLiveData";
import { todayKey, weekStart, weekDays, addDays, isoWeek } from "@/lib/dates";
import { weekdayMessageKey } from "@/lib/format";
import { Button, inputClass, cn } from "@/components/ui";
import { PageTitle } from "@/components/admin/parts";

interface Meal {
  id: string;
  date: string;
  slot: string;
  title: string;
  notes: string | null;
}

export default function MealsAdmin() {
  const t = useTranslations("admin.meals");
  const tc = useTranslations("common");
  const tw = useTranslations("weekday");
  const today = todayKey();
  const thisWeek = weekStart(today);
  const [from, setFrom] = useState(thisWeek);
  const days = weekDays(from);
  const to = days[6];

  const { data, mutate } = useLiveData<{ meals: Meal[] }>(`/api/meals?from=${from}&to=${to}`);
  const byDate = new Map(
    (data?.meals ?? []).filter((m) => m.slot === "dinner").map((m) => [m.date, m]),
  );

  async function save(date: string, title: string, notes: string) {
    const existing = byDate.get(date);
    if (!title.trim()) {
      if (existing) await apiFetch(`/api/meals/${existing.id}`, { method: "DELETE" });
    } else {
      await apiFetch("/api/meals", { json: { date, slot: "dinner", title, notes: notes || null } });
    }
    mutate();
  }

  const arrow = "rounded-xl border border-border p-2.5 hover:bg-surface-hover";

  return (
    <>
      <PageTitle intro={t("intro")}>{t("title")}</PageTitle>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          onClick={() => setFrom(addDays(from, -7))}
          className={arrow}
          aria-label={t("prevWeek")}
          title={t("prevWeek")}
        >
          <ChevronLeft size={18} />
        </button>
        <span className="min-w-24 text-center font-medium">{tc("week", { n: isoWeek(from) })}</span>
        <button
          onClick={() => setFrom(addDays(from, 7))}
          className={arrow}
          aria-label={t("nextWeek")}
          title={t("nextWeek")}
        >
          <ChevronRight size={18} />
        </button>
        {from !== thisWeek ? (
          <Button variant="ghost" onClick={() => setFrom(thisWeek)}>
            {t("thisWeek")}
          </Button>
        ) : null}
      </div>

      <div className="space-y-2">
        {days.map((date) => {
          const meal = byDate.get(date);
          return (
            <DayRow
              key={`${date}:${meal?.id ?? "new"}`}
              date={date}
              isToday={date === today}
              label={`${tw(weekdayMessageKey(date))} ${Number(date.slice(8))}/${Number(date.slice(5, 7))}`}
              meal={meal}
              onSave={save}
            />
          );
        })}
      </div>
    </>
  );
}

function DayRow({
  date,
  isToday,
  label,
  meal,
  onSave,
}: {
  date: string;
  isToday: boolean;
  label: string;
  meal?: Meal;
  onSave: (date: string, title: string, notes: string) => void;
}) {
  const t = useTranslations("admin.meals");
  const [title, setTitle] = useState(meal?.title ?? "");
  const [notes, setNotes] = useState(meal?.notes ?? "");

  return (
    <div
      className={cn(
        "card flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:p-4",
        isToday && "border-accent/50",
      )}
    >
      <span
        className={cn(
          "shrink-0 text-sm font-medium sm:w-32 sm:pt-2",
          isToday ? "text-accent" : "text-text-muted",
        )}
      >
        {label}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <input
          value={title}
          placeholder={t("meal")}
          aria-label={`${t("meal")} – ${label}`}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() =>
            (title !== (meal?.title ?? "") || notes !== (meal?.notes ?? "")) &&
            onSave(date, title, notes)
          }
          className={inputClass()}
        />
        {title.trim() || notes ? (
          <textarea
            value={notes}
            rows={notes ? Math.min(6, notes.split("\n").length + 1) : 2}
            placeholder={t("notes")}
            aria-label={t("notes")}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() =>
              title.trim() && notes !== (meal?.notes ?? "") && onSave(date, title, notes)
            }
            className={inputClass("resize-y text-sm")}
          />
        ) : null}
      </div>
    </div>
  );
}
