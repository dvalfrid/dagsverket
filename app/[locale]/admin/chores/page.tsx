"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useLiveData, apiFetch } from "@/lib/useLiveData";
import { Field, inputClass, cn } from "@/components/ui";
import {
  PageTitle,
  ListCard,
  ListRow,
  EmptyRow,
  AddForm,
  Check,
  DeleteButton,
} from "@/components/admin/parts";

interface Person {
  id: string;
  name: string;
  avatarEmoji: string;
}
interface Chore {
  id: string;
  title: string;
  personId: string | null;
  recurrence: "daily" | "weekdays" | "weekly" | "custom";
  weekdaysMask: number;
  active: boolean;
}

// "custom" behaves exactly like "weekly" (chosen weekdays), so the form only
// offers three choices and shows a stored "custom" as "weekly".
const RECURRENCES = ["daily", "weekdays", "weekly"] as const;
type ShownRecurrence = (typeof RECURRENCES)[number];
const shown = (r: Chore["recurrence"]): ShownRecurrence => (r === "custom" ? "weekly" : r);

const DAY_BITS = [
  ["mon", 1],
  ["tue", 2],
  ["wed", 4],
  ["thu", 8],
  ["fri", 16],
  ["sat", 32],
  ["sun", 64],
] as const;

export default function ChoresAdmin() {
  const t = useTranslations("admin.chores");
  const ta = useTranslations("admin");
  const { data, mutate } = useLiveData<{ chores: Chore[] }>("/api/chores?all=1");
  const { data: people } = useLiveData<Person[]>("/api/people");

  const [title, setTitle] = useState("");
  const [personId, setPersonId] = useState("");
  const [recurrence, setRecurrence] = useState<ShownRecurrence>("daily");
  const [mask, setMask] = useState(0);
  const needsDays = recurrence === "weekly";

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || (needsDays && !mask)) return;
    await apiFetch("/api/chores", {
      json: { title, personId: personId || null, recurrence, weekdaysMask: mask },
    });
    setTitle("");
    setMask(0);
    mutate();
  }
  async function patch(id: string, body: Partial<Chore>) {
    await apiFetch(`/api/chores/${id}`, { method: "PATCH", json: body });
    mutate();
  }

  const personSelect = (value: string, onChange: (v: string) => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputClass()}>
      <option value="">{t("anyone")}</option>
      {(people ?? []).map((p) => (
        <option key={p.id} value={p.id}>
          {p.avatarEmoji} {p.name}
        </option>
      ))}
    </select>
  );
  const recurrenceSelect = (value: ShownRecurrence, onChange: (v: ShownRecurrence) => void) => (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as ShownRecurrence)}
      className={inputClass()}
    >
      {RECURRENCES.map((r) => (
        <option key={r} value={r}>
          {t(`recurrence${r[0].toUpperCase()}${r.slice(1)}`)}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <PageTitle intro={`${t("intro")} ${ta("autosave")}`}>{t("title")}</PageTitle>

      <ListCard>
        {data && data.chores.length === 0 ? <EmptyRow>{t("empty")}</EmptyRow> : null}
        {(data?.chores ?? []).map((c) => (
          <ListRow key={c.id} className={cn("items-end py-4", !c.active && "opacity-60")}>
            <Field label={t("choreTitle")} className="w-full">
              <input
                defaultValue={c.title}
                onBlur={(e) =>
                  e.target.value.trim() &&
                  e.target.value !== c.title &&
                  patch(c.id, { title: e.target.value })
                }
                className={inputClass("font-medium")}
              />
            </Field>
            <Field label={t("person")} className="flex-1 basis-40">
              {personSelect(c.personId ?? "", (v) => patch(c.id, { personId: v || null }))}
            </Field>
            <Field label={t("recurrence")} className="flex-1 basis-40">
              {recurrenceSelect(shown(c.recurrence), (recurrence) => patch(c.id, { recurrence }))}
            </Field>
            {shown(c.recurrence) === "weekly" ? (
              <DayPicker
                mask={c.weekdaysMask}
                onToggle={(bit) => patch(c.id, { weekdaysMask: c.weekdaysMask ^ bit })}
                hint={c.weekdaysMask ? undefined : t("pickDays")}
              />
            ) : null}
            <div className="flex w-full items-center justify-between gap-2">
              <Check
                checked={c.active}
                onChange={(active) => patch(c.id, { active })}
                label={t("active")}
                title={t("activeHint")}
              />
              <DeleteButton
                name={c.title}
                onConfirm={() =>
                  apiFetch(`/api/chores/${c.id}`, { method: "DELETE" }).then(() => mutate())
                }
              />
            </div>
          </ListRow>
        ))}
      </ListCard>

      <AddForm
        title={t("newTitle")}
        submitLabel={t("add")}
        disabled={!title.trim() || (needsDays && !mask)}
        onSubmit={add}
      >
        <Field label={t("choreTitle")} className="w-full">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("titlePlaceholder")}
            className={inputClass()}
          />
        </Field>
        <Field label={t("person")} className="flex-1 basis-40">
          {personSelect(personId, setPersonId)}
        </Field>
        <Field label={t("recurrence")} className="flex-1 basis-40">
          {recurrenceSelect(recurrence, setRecurrence)}
        </Field>
        {needsDays ? (
          <DayPicker
            mask={mask}
            onToggle={(bit) => setMask(mask ^ bit)}
            hint={mask ? undefined : t("pickDays")}
          />
        ) : null}
      </AddForm>
    </>
  );
}

/** Mon–Sun toggles; each is a full short name so nobody has to guess "T" or "S". */
function DayPicker({
  mask,
  onToggle,
  hint,
}: {
  mask: number;
  onToggle: (bit: number) => void;
  hint?: string;
}) {
  const t = useTranslations("admin.chores");
  const tw = useTranslations("weekday");
  return (
    <fieldset className="flex w-full flex-col gap-1.5 text-sm">
      <legend className="mb-1.5 font-medium text-text-muted">{t("days")}</legend>
      <div className="flex flex-wrap gap-1.5">
        {DAY_BITS.map(([day, bit]) => {
          const on = (mask & bit) !== 0;
          return (
            <button
              type="button"
              key={bit}
              onClick={() => onToggle(bit)}
              aria-pressed={on}
              aria-label={tw(day)}
              className={cn(
                "h-9 min-w-12 rounded-lg border px-2 text-sm transition-colors",
                on
                  ? "border-accent bg-accent-soft font-medium text-accent"
                  : "border-border text-text-subtle hover:bg-surface-hover",
              )}
            >
              {tw(`${day}Short`)}
            </button>
          );
        })}
      </div>
      {hint ? <span className="text-xs text-warning">{hint}</span> : null}
    </fieldset>
  );
}
