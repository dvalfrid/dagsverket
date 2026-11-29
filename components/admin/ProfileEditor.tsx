"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, X } from "lucide-react";
import { apiFetch, useLiveData } from "@/lib/useLiveData";
import { WIDGET_TYPES, WIDGET_SIZES, type WidgetConfig, type WidgetType } from "@/lib/widgets";
import { Button, Field, inputClass, cn } from "../ui";
import { DeleteButton } from "./parts";

interface Person {
  id: string;
  name: string;
  avatarEmoji: string;
}
interface Feed {
  id: string;
  name: string;
  color: string;
}
export interface AdminProfile {
  id: string;
  name: string;
  type: "admin" | "family" | "child";
  locale: string | null;
  theme: "dark" | "light";
  personId: string | null;
  widgets: WidgetConfig[];
}

function newWidget(type: WidgetType): WidgetConfig {
  return {
    id: `w-${type}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    size: "md",
    options: {},
  };
}

export function ProfileEditor({
  profile,
  people,
  onChanged,
}: {
  profile: AdminProfile;
  people: Person[];
  onChanged: () => void;
}) {
  const t = useTranslations("admin.profiles");
  const tc = useTranslations("common");
  const tWidget = useTranslations("widget");
  const { data: feeds } = useLiveData<Feed[]>("/api/calendar/feeds/list");
  const [widgets, setWidgets] = useState<WidgetConfig[]>(profile.widgets);
  const [dirty, setDirty] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const update = (next: WidgetConfig[]) => {
    setWidgets(next);
    setDirty(true);
  };

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = widgets.findIndex((w) => w.id === active.id);
    const to = widgets.findIndex((w) => w.id === over.id);
    update(arrayMove(widgets, from, to));
  }

  async function patch(body: Partial<AdminProfile> & { widgets?: WidgetConfig[] }) {
    await apiFetch(`/api/profiles/${profile.id}`, { method: "PATCH", json: body });
    onChanged();
  }

  return (
    <div className="card space-y-5 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold">{profile.name}</h2>
        <DeleteButton
          name={profile.name}
          onConfirm={() =>
            apiFetch(`/api/profiles/${profile.id}`, { method: "DELETE" }).then(onChanged)
          }
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("name")}>
          <input
            defaultValue={profile.name}
            onBlur={(e) =>
              e.target.value.trim() &&
              e.target.value !== profile.name &&
              patch({ name: e.target.value })
            }
            className={inputClass()}
          />
        </Field>
        <Field label={t("type")} hint={t("typeHint")}>
          <select
            value={profile.type}
            onChange={(e) => patch({ type: e.target.value as AdminProfile["type"] })}
            className={inputClass()}
          >
            <option value="family">{t("typeFamily")}</option>
            <option value="admin">{t("typeAdmin")}</option>
            <option value="child">{t("typeChild")}</option>
          </select>
        </Field>
        <Field label={t("person")} hint={t("personHint")}>
          <select
            value={profile.personId ?? ""}
            onChange={(e) => patch({ personId: e.target.value || null })}
            className={inputClass()}
          >
            <option value="">{t("noPerson")}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.avatarEmoji} {p.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("locale")}>
            <select
              value={profile.locale ?? ""}
              onChange={(e) =>
                patch({ locale: (e.target.value || null) as AdminProfile["locale"] })
              }
              className={inputClass()}
            >
              <option value="">{t("localeDefault")}</option>
              <option value="sv">Svenska</option>
              <option value="en">English</option>
            </select>
          </Field>
          <Field label={t("theme")}>
            <select
              value={profile.theme}
              onChange={(e) => patch({ theme: e.target.value as AdminProfile["theme"] })}
              className={inputClass()}
            >
              <option value="dark">{t("themeDark")}</option>
              <option value="light">{t("themeLight")}</option>
            </select>
          </Field>
        </div>
      </div>

      <div className="border-t border-border pt-4">
        <h3 className="font-semibold">{t("widgets")}</h3>
        <p className="mb-3 mt-1 max-w-prose text-sm text-text-subtle">{t("widgetsHint")}</p>

        {widgets.length === 0 ? (
          <p className="mb-3 rounded-xl border border-dashed border-border px-4 py-4 text-sm text-text-subtle">
            {t("noWidgets")}
          </p>
        ) : null}

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={widgets.map((w) => w.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {widgets.map((w, i) => (
                <WidgetRow
                  key={w.id}
                  widget={w}
                  label={tWidget(`${w.type}.title`)}
                  feeds={feeds ?? []}
                  onChange={(next) => update(widgets.map((x, xi) => (xi === i ? next : x)))}
                  onRemove={() => update(widgets.filter((_, xi) => xi !== i))}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-text-muted">{t("addWidget")}:</span>
          {WIDGET_TYPES.map((type) => (
            <button
              key={type}
              onClick={() => update([...widgets, newWidget(type)])}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-sm text-text-muted transition-colors hover:border-accent hover:text-accent"
            >
              <Plus size={14} />
              {tWidget(`${type}.title`)}
            </button>
          ))}
        </div>

        {dirty ? (
          <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/50 bg-surface px-4 py-3 shadow-lg">
            <p className="text-sm text-text-muted">{t("unsaved")}</p>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setWidgets(profile.widgets);
                  setDirty(false);
                }}
              >
                {tc("cancel")}
              </Button>
              <Button
                variant="primary"
                onClick={async () => {
                  await patch({ widgets });
                  setDirty(false);
                }}
              >
                {tc("save")}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Control({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
      {caption}
      {children}
    </label>
  );
}

function WidgetRow({
  widget,
  label,
  feeds,
  onChange,
  onRemove,
}: {
  widget: WidgetConfig;
  label: string;
  feeds: Feed[];
  onChange: (w: WidgetConfig) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("admin.profiles");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: widget.id,
  });
  const setOpt = (patch: Record<string, unknown>) =>
    onChange({ ...widget, options: { ...widget.options, ...patch } });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "rounded-xl border border-border bg-surface-2 px-3 py-3",
        isDragging && "opacity-60",
      )}
    >
      <div className="flex items-center gap-2">
        <button
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none rounded-lg p-1.5 text-text-subtle hover:bg-surface-hover active:cursor-grabbing"
          aria-label={t("drag")}
          title={t("drag")}
        >
          <GripVertical size={18} />
        </button>
        <span className="flex-1 font-medium">{label}</span>
        <button
          onClick={onRemove}
          className="rounded-lg p-1.5 text-text-subtle hover:bg-danger/10 hover:text-danger"
          aria-label={t("removeWidget", { name: label })}
          title={t("removeWidget", { name: label })}
        >
          <X size={18} />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-end gap-3 sm:pl-9">
        <Control caption={t("opt.size")}>
          <select
            value={widget.size}
            onChange={(e) => onChange({ ...widget, size: e.target.value as WidgetConfig["size"] })}
            className={inputClass("w-32 py-1.5")}
          >
            {WIDGET_SIZES.map((s) => (
              <option key={s} value={s}>
                {t(`sizes.${s}`)}
              </option>
            ))}
          </select>
        </Control>

        {widget.type === "chores" ? (
          <>
            <Control caption={t("opt.scope")}>
              <select
                value={widget.options.scope ?? "all"}
                onChange={(e) => setOpt({ scope: e.target.value as "all" | "person" })}
                className={inputClass("w-44 py-1.5")}
              >
                <option value="all">{t("scopeAll")}</option>
                <option value="person">{t("scopePerson")}</option>
              </select>
            </Control>
            <Control caption={t("opt.view")}>
              <select
                value={widget.options.view ?? "today"}
                onChange={(e) => setOpt({ view: e.target.value as "today" | "week" })}
                className={inputClass("w-36 py-1.5")}
              >
                <option value="today">{t("viewToday")}</option>
                <option value="week">{t("viewWeek")}</option>
              </select>
            </Control>
          </>
        ) : null}

        {widget.type === "meals" ? (
          <Control caption={t("opt.days")}>
            <input
              type="number"
              min={1}
              max={21}
              value={widget.options.days ?? 7}
              onChange={(e) => setOpt({ days: Number(e.target.value) })}
              className={inputClass("w-20 py-1.5")}
            />
          </Control>
        ) : null}

        {widget.type === "calendar" ? (
          <>
            <Control caption={t("opt.view")}>
              <select
                value={
                  widget.options.view === "week" || widget.options.view === "day"
                    ? widget.options.view
                    : "agenda"
                }
                onChange={(e) => setOpt({ view: e.target.value as "week" | "day" | "agenda" })}
                className={inputClass("w-52 py-1.5")}
              >
                <option value="agenda">{t("calViewAgenda")}</option>
                <option value="week">{t("calViewWeek")}</option>
                <option value="day">{t("calViewDay")}</option>
              </select>
            </Control>

            {widget.options.view === "week" || widget.options.view === "day" ? (
              <>
                <Control caption={t("opt.hourStart")}>
                  <input
                    type="number"
                    min={0}
                    max={22}
                    value={widget.options.hourStart ?? 8}
                    onChange={(e) => setOpt({ hourStart: Number(e.target.value) })}
                    className={inputClass("w-16 py-1.5")}
                  />
                </Control>
                <Control caption={t("opt.hourEnd")}>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={widget.options.hourEnd ?? 20}
                    onChange={(e) => setOpt({ hourEnd: Number(e.target.value) })}
                    className={inputClass("w-16 py-1.5")}
                  />
                </Control>
              </>
            ) : (
              <Control caption={t("opt.days")}>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={widget.options.days ?? 14}
                  onChange={(e) => setOpt({ days: Number(e.target.value) })}
                  className={inputClass("w-20 py-1.5")}
                />
              </Control>
            )}

            {feeds.length > 0 ? (
              <div className="flex w-full flex-col gap-1 text-xs font-medium text-text-muted">
                {t("opt.feeds")}
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {feeds.map((fd) => {
                    const sel = widget.options.feedIds ?? [];
                    const on = sel.length === 0 || sel.includes(fd.id);
                    return (
                      <label
                        key={fd.id}
                        className="flex min-h-8 items-center gap-1.5 text-sm font-normal text-text-muted"
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(e) => {
                            const base = sel.length === 0 ? feeds.map((x) => x.id) : sel;
                            let next = e.target.checked
                              ? [...new Set([...base, fd.id])]
                              : base.filter((x) => x !== fd.id);
                            if (next.length === feeds.length) next = [];
                            setOpt({ feedIds: next });
                          }}
                        />
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: fd.color }}
                        />
                        {fd.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {widget.type === "clock" ? (
          <>
            <label className="flex min-h-9 items-center gap-2 text-sm text-text-muted">
              <input
                type="checkbox"
                checked={widget.options.showDate ?? true}
                onChange={(e) => setOpt({ showDate: e.target.checked })}
              />
              {t("opt.showDate")}
            </label>
            <label className="flex min-h-9 items-center gap-2 text-sm text-text-muted">
              <input
                type="checkbox"
                checked={widget.options.showWeek ?? false}
                onChange={(e) => setOpt({ showWeek: e.target.checked })}
              />
              {t("opt.showWeek")}
            </label>
          </>
        ) : null}
      </div>

      <p className="mt-3 max-w-prose text-sm text-text-subtle sm:pl-9">
        {t(`help.${widget.type}`)}
      </p>
    </div>
  );
}
